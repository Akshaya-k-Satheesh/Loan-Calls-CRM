from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.core.audit import log_activity
from apps.leads.models import Lead

from .models import LoanApplication, LoanStatusHistory

S = LoanApplication.Status

# lead lifecycle follows its most recent application
LEAD_STATUS_FOR_APP = {
    S.DRAFT: Lead.Status.APPLICATION,
    S.DOCUMENTS_PENDING: Lead.Status.DOCUMENTS_PENDING,
    S.READY_FOR_SUBMISSION: Lead.Status.APPLICATION,
    S.SUBMITTED: Lead.Status.APPLICATION,
    S.UNDER_REVIEW: Lead.Status.APPLICATION,
    S.APPROVED: Lead.Status.APPLICATION,
    S.REJECTED: Lead.Status.INTERESTED,
    S.DISBURSED: Lead.Status.CONVERTED,
}


def _sync_lead(app):
    new = LEAD_STATUS_FOR_APP.get(app.status)
    if new and app.lead.status != new:
        Lead.objects.filter(pk=app.lead_id).update(status=new, updated_at=timezone.now())


@transaction.atomic
def create_application(*, lead, scheme, requested_amount, tenure_months, purpose="", remarks="", actor, employee):
    issues = scheme.eligibility_issues(lead, requested_amount, tenure_months)
    if issues:
        raise ValidationError({"scheme": issues})
    if LoanApplication.objects.filter(lead=lead, scheme=scheme).exclude(status__in=LoanApplication.TERMINAL_STATUSES).exists():
        raise ValidationError({"scheme": "This customer already has an active application for this scheme."})
    app = LoanApplication.objects.create(
        lead=lead, scheme=scheme, requested_amount=requested_amount, tenure_months=tenure_months, purpose=purpose,
        remarks=remarks, employee=employee, created_by=actor, status=S.DRAFT,
    )
    LoanStatusHistory.objects.create(application=app, from_status="", to_status=S.DRAFT, changed_by=actor, remarks="Application created")
    _sync_lead(app)
    log_activity(actor, "application_created", app, f"Created application {app.application_no} for {lead.name} ({scheme})")
    return app


@transaction.atomic
def transition(app_id, *, to_status, actor, remarks="", approved_amount=None, interest_rate=None,
               disbursed_amount=None, bank_reference=None, rejection_reason=None, system=False):
    app = LoanApplication.objects.select_for_update().select_related("scheme", "lead").get(pk=app_id)
    frm = app.status
    if to_status == frm:
        raise ValidationError({"to_status": f"Application is already {app.get_status_display()}."})
    if to_status not in LoanApplication.TRANSITIONS.get(frm, []):
        raise ValidationError({"to_status": f"Cannot move from {app.get_status_display()} to {S(to_status).label}."})
    if not system and to_status in LoanApplication.ADMIN_ONLY_TARGETS and getattr(actor, "role", None) != "ADMIN":
        raise PermissionDenied("Only administrators can approve, reject, disburse or close loans.")

    now = timezone.now()
    if to_status == S.READY_FOR_SUBMISSION:
        missing = app.missing_documents()
        if missing:
            labels = ", ".join(m.replace("_", " ").title() for m in missing)
            raise ValidationError({"to_status": f"Required documents not yet verified: {labels}."})
    if to_status == S.SUBMITTED:
        app.submitted_at = now
        if bank_reference:
            app.bank_reference = bank_reference
    if to_status == S.UNDER_REVIEW and bank_reference:
        app.bank_reference = bank_reference
    if to_status == S.APPROVED:
        amount = approved_amount or app.requested_amount
        if amount > app.scheme.max_amount:
            raise ValidationError({"approved_amount": f"Exceeds scheme limit of {app.scheme.max_amount:,.0f}."})
        if interest_rate is None:
            raise ValidationError({"interest_rate": "Interest rate is required to approve."})
        if not (app.scheme.interest_rate_min <= interest_rate <= app.scheme.interest_rate_max):
            raise ValidationError({"interest_rate": f"Rate must be within {app.scheme.interest_rate_min}%–{app.scheme.interest_rate_max}%."})
        app.approved_amount = amount
        app.interest_rate = interest_rate
        app.decided_at = now
    if to_status == S.REJECTED:
        reason = rejection_reason or remarks
        if not reason:
            raise ValidationError({"rejection_reason": "A rejection reason is required."})
        app.rejection_reason = reason
        app.decided_at = now
    if to_status == S.DISBURSED:
        amount = disbursed_amount or app.approved_amount
        if not amount or amount > app.approved_amount:
            raise ValidationError({"disbursed_amount": "Disbursed amount must be positive and not exceed the approved amount."})
        app.disbursed_amount = amount
        app.disbursed_at = now
    if to_status == S.CLOSED:
        app.closed_at = now

    app.status = to_status
    app.save()
    LoanStatusHistory.objects.create(application=app, from_status=frm, to_status=to_status, changed_by=actor, remarks=remarks)
    _sync_lead(app)
    log_activity(actor, "application_status", app,
                 f"{app.application_no}: {S(frm).label} → {S(to_status).label}", from_status=frm, to_status=to_status)
    return app


def auto_advance_after_verification(lead, actor):
    """When all required docs are verified, move waiting applications to Ready for Submission."""
    moved = []
    for app in LoanApplication.objects.filter(lead=lead, status=S.DOCUMENTS_PENDING).select_related("scheme"):
        if not app.missing_documents():
            transition(app.id, to_status=S.READY_FOR_SUBMISSION, actor=actor, system=True,
                       remarks="Automatically advanced: all required documents verified.")
            moved.append(app.application_no)
    return moved
