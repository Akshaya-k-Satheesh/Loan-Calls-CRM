from decimal import Decimal

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import F, Q

from apps.core.models import TimeStampedModel
from apps.leads.models import EmploymentType, LoanType


class DocumentType(models.TextChoices):
    NATIONAL_ID = "NATIONAL_ID", "National ID"
    TAX_ID = "TAX_ID", "Tax ID"
    SALARY_SLIP = "SALARY_SLIP", "Salary Slip"
    BANK_STATEMENT = "BANK_STATEMENT", "Bank Statement"
    EMPLOYMENT_CERTIFICATE = "EMPLOYMENT_CERTIFICATE", "Employment Certificate"
    ADDRESS_PROOF = "ADDRESS_PROOF", "Address Proof"
    OTHER = "OTHER", "Other"


class Bank(TimeStampedModel):
    name = models.CharField(max_length=150, unique=True)
    code = models.CharField(max_length=20, unique=True)
    branch = models.CharField(max_length=150, blank=True)
    contact_person = models.CharField(max_length=150, blank=True)
    contact_phone = models.CharField(max_length=20, blank=True)
    contact_email = models.EmailField(blank=True)
    address = models.TextField(blank=True)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class LoanScheme(TimeStampedModel):
    bank = models.ForeignKey(Bank, on_delete=models.PROTECT, related_name="schemes")
    name = models.CharField(max_length=150)
    loan_type = models.CharField(max_length=20, choices=LoanType.choices, db_index=True)
    description = models.TextField(blank=True)
    interest_rate_min = models.DecimalField(max_digits=5, decimal_places=2, validators=[MinValueValidator(0), MaxValueValidator(60)])
    interest_rate_max = models.DecimalField(max_digits=5, decimal_places=2, validators=[MinValueValidator(0), MaxValueValidator(60)])
    min_amount = models.DecimalField(max_digits=14, decimal_places=2, validators=[MinValueValidator(0)])
    max_amount = models.DecimalField(max_digits=14, decimal_places=2, validators=[MinValueValidator(0)])
    min_tenure_months = models.PositiveIntegerField(default=12)
    max_tenure_months = models.PositiveIntegerField(default=60)
    min_monthly_income = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    eligible_employment_types = models.JSONField(default=list, blank=True, help_text="Empty = all employment types")
    required_documents = models.JSONField(default=list, blank=True)
    processing_fee_pct = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("1.00"))
    eligibility_notes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["bank__name", "name"]
        constraints = [
            models.UniqueConstraint(fields=["bank", "name"], name="uniq_scheme_name_per_bank"),
            models.CheckConstraint(name="scheme_amount_range", condition=Q(max_amount__gte=F("min_amount"))),
            models.CheckConstraint(name="scheme_rate_range", condition=Q(interest_rate_max__gte=F("interest_rate_min"))),
            models.CheckConstraint(name="scheme_tenure_range", condition=Q(max_tenure_months__gte=F("min_tenure_months"))),
        ]

    def __str__(self):
        return f"{self.bank.name} - {self.name}"

    def eligibility_issues(self, lead, amount=None, tenure=None):
        """Human-readable reasons a lead/request does not fit this scheme (empty list = eligible)."""
        issues = []
        if not self.is_active or not self.bank.is_active:
            issues.append("Scheme is not currently active.")
        if lead.monthly_income < self.min_monthly_income:
            issues.append(f"Minimum monthly income is {self.min_monthly_income:,.0f}.")
        if self.eligible_employment_types and lead.employment_type not in self.eligible_employment_types:
            labels = ", ".join(dict(EmploymentType.choices).get(t, t) for t in self.eligible_employment_types)
            issues.append(f"Available only for: {labels}.")
        if amount is not None and not (self.min_amount <= amount <= self.max_amount):
            issues.append(f"Loan amount must be between {self.min_amount:,.0f} and {self.max_amount:,.0f}.")
        if tenure is not None and not (self.min_tenure_months <= tenure <= self.max_tenure_months):
            issues.append(f"Tenure must be {self.min_tenure_months}–{self.max_tenure_months} months.")
        return issues


class LoanApplication(TimeStampedModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        DOCUMENTS_PENDING = "DOCUMENTS_PENDING", "Documents Pending"
        READY_FOR_SUBMISSION = "READY_FOR_SUBMISSION", "Ready for Submission"
        SUBMITTED = "SUBMITTED", "Submitted to Bank"
        UNDER_REVIEW = "UNDER_REVIEW", "Under Review"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"
        DISBURSED = "DISBURSED", "Disbursed"
        CLOSED = "CLOSED", "Closed"

    S = Status
    TRANSITIONS = {
        S.DRAFT: [S.DOCUMENTS_PENDING, S.READY_FOR_SUBMISSION, S.CLOSED],
        S.DOCUMENTS_PENDING: [S.READY_FOR_SUBMISSION, S.CLOSED],
        S.READY_FOR_SUBMISSION: [S.SUBMITTED, S.DOCUMENTS_PENDING, S.CLOSED],
        S.SUBMITTED: [S.UNDER_REVIEW, S.REJECTED],
        S.UNDER_REVIEW: [S.APPROVED, S.REJECTED, S.DOCUMENTS_PENDING],
        S.APPROVED: [S.DISBURSED, S.CLOSED],
        S.REJECTED: [S.CLOSED],
        S.DISBURSED: [S.CLOSED],
        S.CLOSED: [],
    }
    ADMIN_ONLY_TARGETS = {S.APPROVED, S.REJECTED, S.DISBURSED, S.CLOSED}
    TERMINAL_STATUSES = [S.REJECTED, S.CLOSED, S.DISBURSED]
    PROCESSING_STATUSES = [S.DOCUMENTS_PENDING, S.READY_FOR_SUBMISSION, S.SUBMITTED, S.UNDER_REVIEW]

    application_no = models.CharField(max_length=20, unique=True, blank=True)
    lead = models.ForeignKey("leads.Lead", on_delete=models.PROTECT, related_name="applications")
    scheme = models.ForeignKey(LoanScheme, on_delete=models.PROTECT, related_name="applications")
    bank = models.ForeignKey(Bank, on_delete=models.PROTECT, related_name="applications")
    employee = models.ForeignKey("employees.Employee", null=True, on_delete=models.PROTECT, related_name="applications")
    requested_amount = models.DecimalField(max_digits=14, decimal_places=2, validators=[MinValueValidator(1)])
    tenure_months = models.PositiveIntegerField()
    purpose = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.DRAFT, db_index=True)

    bank_reference = models.CharField(max_length=60, blank=True)
    approved_amount = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    interest_rate = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    disbursed_amount = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    rejection_reason = models.TextField(blank=True)
    remarks = models.TextField(blank=True)

    submitted_at = models.DateTimeField(null=True, blank=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    disbursed_at = models.DateTimeField(null=True, blank=True, db_index=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["status", "updated_at"]), models.Index(fields=["employee", "status"])]

    def __str__(self):
        return self.application_no or f"Application {self.pk}"

    def save(self, *args, **kwargs):
        self.bank_id = self.scheme.bank_id
        super().save(*args, **kwargs)
        if not self.application_no:
            self.application_no = f"LA{self.created_at:%y%m}{self.pk:05d}"
            super().save(update_fields=["application_no"])

    def allowed_transitions(self, user):
        nxt = self.TRANSITIONS.get(self.status, [])
        if getattr(user, "role", None) != "ADMIN":
            nxt = [s for s in nxt if s not in self.ADMIN_ONLY_TARGETS]
        return nxt

    def missing_documents(self):
        """Scheme-required document types without an approved upload for this lead."""
        approved = set(
            self.lead.documents.filter(status="APPROVED").values_list("doc_type", flat=True)
        )
        return [d for d in self.scheme.required_documents if d not in approved]


class LoanStatusHistory(models.Model):
    application = models.ForeignKey(LoanApplication, on_delete=models.CASCADE, related_name="history")
    from_status = models.CharField(max_length=24, blank=True)
    to_status = models.CharField(max_length=24)
    changed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    remarks = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["created_at", "id"]
        verbose_name_plural = "loan status history"

    def __str__(self):
        return f"{self.application} {self.from_status} -> {self.to_status}"
