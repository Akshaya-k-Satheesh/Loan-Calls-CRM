from django.conf import settings
from django.core.validators import MaxValueValidator
from django.db import models

from apps.core.models import TimeStampedModel


class CallLogQuerySet(models.QuerySet):
    def valid(self):
        """Calls that count toward performance (admins can void duplicates or bogus entries)."""
        return self.filter(is_valid=True)


class CallLog(TimeStampedModel):
    """One row per call attempt. Never updated in place except to void it."""

    class Status(models.TextChoices):
        INTERESTED = "INTERESTED", "Interested"
        NOT_INTERESTED = "NOT_INTERESTED", "Not Interested"
        NO_ANSWER = "NO_ANSWER", "No Answer"
        BUSY = "BUSY", "Busy"
        CALL_BACK_LATER = "CALL_BACK_LATER", "Call Back Later"
        WRONG_NUMBER = "WRONG_NUMBER", "Wrong Number"
        SWITCHED_OFF = "SWITCHED_OFF", "Switched Off"
        NOT_ELIGIBLE = "NOT_ELIGIBLE", "Not Eligible"

    lead = models.ForeignKey("leads.Lead", on_delete=models.PROTECT, related_name="calls")
    employee = models.ForeignKey("employees.Employee", on_delete=models.PROTECT, related_name="calls")
    called_at = models.DateTimeField(db_index=True)
    status = models.CharField(max_length=20, choices=Status.choices, db_index=True)
    remarks = models.TextField(blank=True)
    duration_seconds = models.PositiveIntegerField(default=0, validators=[MaxValueValidator(4 * 3600)])
    next_follow_up_at = models.DateTimeField(null=True, blank=True)
    client_ref = models.UUIDField(null=True, blank=True, unique=True, help_text="Idempotency key sent by the client")
    is_valid = models.BooleanField(default=True, db_index=True)
    invalid_reason = models.CharField(max_length=255, blank=True)

    objects = CallLogQuerySet.as_manager()

    class Meta:
        ordering = ["-called_at", "-id"]
        indexes = [
            models.Index(fields=["employee", "called_at"]),
            models.Index(fields=["lead", "called_at"]),
        ]

    def __str__(self):
        return f"{self.lead} - {self.status} @ {self.called_at:%Y-%m-%d %H:%M}"


class FollowUp(TimeStampedModel):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        COMPLETED = "COMPLETED", "Completed"
        CANCELLED = "CANCELLED", "Cancelled"

    class Type(models.TextChoices):
        CALL = "CALL", "Call back"
        DOCUMENT_COLLECTION = "DOCUMENT_COLLECTION", "Document collection"
        MEETING = "MEETING", "Meeting"
        APPLICATION = "APPLICATION", "Loan application follow-up"
        OTHER = "OTHER", "Other"

    lead = models.ForeignKey("leads.Lead", on_delete=models.CASCADE, related_name="followups")
    employee = models.ForeignKey("employees.Employee", on_delete=models.PROTECT, related_name="followups")
    application = models.ForeignKey(
        "loans.LoanApplication", null=True, blank=True, on_delete=models.SET_NULL, related_name="followups"
    )
    call = models.ForeignKey(CallLog, null=True, blank=True, on_delete=models.SET_NULL, related_name="followups")
    type = models.CharField(max_length=20, choices=Type.choices, default=Type.CALL)
    scheduled_at = models.DateTimeField(db_index=True)
    notes = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    outcome = models.TextField(blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["scheduled_at"]
        indexes = [models.Index(fields=["employee", "status", "scheduled_at"])]

    def __str__(self):
        return f"{self.get_type_display()} for {self.lead} at {self.scheduled_at:%Y-%m-%d %H:%M}"
