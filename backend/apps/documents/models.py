import os
import uuid

from django.conf import settings
from django.db import models

from apps.core.models import TimeStampedModel
from apps.loans.models import DocumentType


def document_path(instance, filename):
    ext = os.path.splitext(filename)[1].lower()
    return f"documents/lead_{instance.lead_id}/{uuid.uuid4().hex}{ext}"


class CustomerDocument(TimeStampedModel):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending Verification"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    lead = models.ForeignKey("leads.Lead", on_delete=models.CASCADE, related_name="documents")
    application = models.ForeignKey(
        "loans.LoanApplication", null=True, blank=True, on_delete=models.SET_NULL, related_name="documents"
    )
    doc_type = models.CharField(max_length=30, choices=DocumentType.choices, db_index=True)
    title = models.CharField(max_length=150, blank=True)
    file = models.FileField(upload_to=document_path)
    original_name = models.CharField(max_length=255)
    content_type = models.CharField(max_length=100)
    size = models.PositiveIntegerField()
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)
    remarks = models.TextField(blank=True)
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    verified_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    verified_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["lead", "doc_type", "status"])]

    def __str__(self):
        return f"{self.get_doc_type_display()} - {self.lead}"
