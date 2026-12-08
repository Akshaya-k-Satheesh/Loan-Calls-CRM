import re

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q

from apps.core.models import TimeStampedModel


def normalize_phone(value):
    """Canonical phone for duplicate detection: digits only, keeping a leading '+'."""
    value = (value or "").strip()
    plus = value.startswith("+")
    digits = re.sub(r"\D", "", value)
    return f"+{digits}" if plus else digits


class EmploymentType(models.TextChoices):
    SALARIED = "SALARIED", "Salaried"
    SELF_EMPLOYED = "SELF_EMPLOYED", "Self-employed"
    BUSINESS = "BUSINESS", "Business Owner"
    PROFESSIONAL = "PROFESSIONAL", "Professional"
    RETIRED = "RETIRED", "Retired"
    OTHER = "OTHER", "Other"


class LoanType(models.TextChoices):
    PERSONAL = "PERSONAL", "Personal Loan"
    HOME = "HOME", "Home Loan"
    VEHICLE = "VEHICLE", "Vehicle Loan"
    BUSINESS = "BUSINESS", "Business Loan"
    EDUCATION = "EDUCATION", "Education Loan"
    GOLD = "GOLD", "Gold Loan"
    LAP = "LAP", "Loan Against Property"


class Lead(TimeStampedModel):
    class Status(models.TextChoices):
        NEW = "NEW", "New"
        CONTACTED = "CONTACTED", "Contacted"
        INTERESTED = "INTERESTED", "Interested"
        NOT_INTERESTED = "NOT_INTERESTED", "Not Interested"
        FOLLOW_UP = "FOLLOW_UP", "Follow-up"
        NOT_ELIGIBLE = "NOT_ELIGIBLE", "Not Eligible"
        INVALID = "INVALID", "Invalid Number"
        DOCUMENTS_PENDING = "DOCUMENTS_PENDING", "Documents Pending"
        APPLICATION = "APPLICATION", "Application in Progress"
        CONVERTED = "CONVERTED", "Converted"
        LOST = "LOST", "Lost"

    class AssignmentStatus(models.TextChoices):
        UNASSIGNED = "UNASSIGNED", "Unassigned"
        ASSIGNED = "ASSIGNED", "Assigned"

    class Source(models.TextChoices):
        WEBSITE = "WEBSITE", "Website"
        REFERRAL = "REFERRAL", "Referral"
        SOCIAL = "SOCIAL", "Social Media"
        WALK_IN = "WALK_IN", "Walk-in"
        CAMPAIGN = "CAMPAIGN", "Campaign"
        PARTNER = "PARTNER", "Partner"
        IMPORT = "IMPORT", "Bulk Import"
        OTHER = "OTHER", "Other"

    # statuses a call outcome must never overwrite (lead is already in the loan pipeline)
    PIPELINE_STATUSES = {Status.DOCUMENTS_PENDING, Status.APPLICATION, Status.CONVERTED}

    name = models.CharField(max_length=150)
    phone = models.CharField(max_length=20, unique=True)
    alt_phone = models.CharField(max_length=20, blank=True)
    email = models.EmailField(blank=True)
    address = models.TextField(blank=True)
    city = models.CharField(max_length=80, blank=True)
    employment_type = models.CharField(max_length=20, choices=EmploymentType.choices, default=EmploymentType.SALARIED)
    employer_name = models.CharField(max_length=150, blank=True)
    monthly_income = models.DecimalField(max_digits=12, decimal_places=2, default=0, validators=[MinValueValidator(0)])
    required_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0, validators=[MinValueValidator(0)])
    loan_type = models.CharField(max_length=20, choices=LoanType.choices, default=LoanType.PERSONAL, db_index=True)
    source = models.CharField(max_length=20, choices=Source.choices, default=Source.OTHER, db_index=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.NEW, db_index=True)
    notes = models.TextField(blank=True)

    assignment_status = models.CharField(
        max_length=12, choices=AssignmentStatus.choices, default=AssignmentStatus.UNASSIGNED, db_index=True
    )
    assigned_to = models.ForeignKey(
        "employees.Employee", null=True, blank=True, on_delete=models.PROTECT, related_name="leads"
    )
    assigned_at = models.DateTimeField(null=True, blank=True)

    # denormalised for fast list views; maintained by the call logging service
    last_called_at = models.DateTimeField(null=True, blank=True)
    last_call_status = models.CharField(max_length=20, blank=True)
    call_count = models.PositiveIntegerField(default=0)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["assigned_to", "status"]),
            models.Index(fields=["assignment_status", "created_at"]),
        ]
        constraints = [
            models.CheckConstraint(
                name="lead_assignment_consistent",
                condition=(Q(assignment_status="ASSIGNED", assigned_to__isnull=False)
                           | Q(assignment_status="UNASSIGNED", assigned_to__isnull=True)),
            )
        ]

    def __str__(self):
        return f"{self.name} ({self.phone})"

    def save(self, *args, **kwargs):
        self.phone = normalize_phone(self.phone)
        self.email = (self.email or "").strip().lower()
        self.assignment_status = self.AssignmentStatus.ASSIGNED if self.assigned_to_id else self.AssignmentStatus.UNASSIGNED
        super().save(*args, **kwargs)


class LeadAssignment(models.Model):
    """Immutable history of every (re)assignment of a lead."""

    class Method(models.TextChoices):
        MANUAL = "MANUAL", "Manual"
        BULK = "BULK", "Bulk"
        AUTO = "AUTO", "Auto-distribution"
        REASSIGN = "REASSIGN", "Reassignment"
        UNASSIGN = "UNASSIGN", "Unassigned"
        IMPORT = "IMPORT", "Import"

    lead = models.ForeignKey(Lead, on_delete=models.CASCADE, related_name="assignments")
    employee = models.ForeignKey(
        "employees.Employee", null=True, blank=True, on_delete=models.PROTECT, related_name="assignment_records"
    )
    previous_employee = models.ForeignKey(
        "employees.Employee", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    assigned_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    method = models.CharField(max_length=10, choices=Method.choices)
    note = models.CharField(max_length=255, blank=True)
    batch_id = models.UUIDField(null=True, blank=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"{self.lead_id} -> {self.employee_id} ({self.method})"
