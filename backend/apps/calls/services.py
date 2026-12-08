from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.core.audit import log_activity
from apps.leads.models import Lead

from .models import CallLog, FollowUp

DUPLICATE_WINDOW = timedelta(seconds=60)

# call outcome -> lead status (only applied while the lead is not already in the loan pipeline)
LEAD_STATUS_FOR_CALL = {
    CallLog.Status.INTERESTED: Lead.Status.INTERESTED,
    CallLog.Status.NOT_INTERESTED: Lead.Status.NOT_INTERESTED,
    CallLog.Status.CALL_BACK_LATER: Lead.Status.FOLLOW_UP,
    CallLog.Status.WRONG_NUMBER: Lead.Status.INVALID,
    CallLog.Status.NOT_ELIGIBLE: Lead.Status.NOT_ELIGIBLE,
}
UNREACHED = {CallLog.Status.NO_ANSWER, CallLog.Status.BUSY, CallLog.Status.SWITCHED_OFF}


def log_call(*, employee, lead_id, status, remarks="", duration_seconds=0, called_at=None,
             next_follow_up_at=None, client_ref=None, followup_id=None, actor=None):
    """
    Create a permanent call record. Returns (call, created).

    Duplicate protection (so double-clicks / retries never count twice):
      1. `client_ref` idempotency key: replaying the same key returns the original record.
      2. The same employee logging the same outcome on the same lead within 60 seconds is
         treated as a duplicate submission.
    """
    if client_ref:
        existing = CallLog.objects.filter(client_ref=client_ref).first()
        if existing:
            return existing, False

    now = timezone.now()
    called_at = called_at or now
    if called_at > now + timedelta(minutes=5):
        raise ValidationError({"called_at": "Call time cannot be in the future."})
    if status == CallLog.Status.CALL_BACK_LATER and not next_follow_up_at:
        raise ValidationError({"next_follow_up_at": "Schedule a callback time for 'Call Back Later'."})
    if next_follow_up_at and next_follow_up_at < now - timedelta(minutes=5):
        raise ValidationError({"next_follow_up_at": "Follow-up time must be in the future."})

    with transaction.atomic():
        lead = Lead.objects.select_for_update().get(pk=lead_id)
        if lead.assigned_to_id != employee.id:
            raise PermissionDenied("You can only log calls for leads assigned to you.")

        recent = CallLog.objects.filter(
            employee=employee, lead=lead, status=status, created_at__gte=now - DUPLICATE_WINDOW
        ).first()
        if recent:
            return recent, False

        call = CallLog.objects.create(
            lead=lead, employee=employee, called_at=called_at, status=status, remarks=remarks,
            duration_seconds=duration_seconds, next_follow_up_at=next_follow_up_at, client_ref=client_ref,
        )

        # keep denormalised lead fields + lifecycle status in sync
        lead.call_count += 1
        if not lead.last_called_at or called_at >= lead.last_called_at:
            lead.last_called_at = called_at
            lead.last_call_status = status
        if lead.status not in Lead.PIPELINE_STATUSES:
            if status in LEAD_STATUS_FOR_CALL:
                lead.status = LEAD_STATUS_FOR_CALL[status]
            elif status in UNREACHED and lead.status == Lead.Status.NEW:
                lead.status = Lead.Status.CONTACTED
        lead.save(update_fields=["call_count", "last_called_at", "last_call_status", "status", "updated_at"])

        if followup_id:
            fu = FollowUp.objects.filter(pk=followup_id, lead=lead, status=FollowUp.Status.PENDING).first()
            if fu:
                fu.status = FollowUp.Status.COMPLETED
                fu.completed_at = now
                fu.outcome = f"{call.get_status_display()}: {remarks}".strip(": ")
                fu.save(update_fields=["status", "completed_at", "outcome", "updated_at"])

        if next_follow_up_at:
            FollowUp.objects.create(
                lead=lead, employee=employee, call=call, type=FollowUp.Type.CALL, scheduled_at=next_follow_up_at,
                notes=remarks or f"Follow-up after call ({call.get_status_display()})", created_by=actor,
            )

    log_activity(actor, "call_logged", call, f"{employee.name} logged '{call.get_status_display()}' call with {lead.name}",
                 lead_id=lead.id)
    return call, True
