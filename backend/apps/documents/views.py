import mimetypes

from django.db import transaction
from django.db.models import Count
from django.http import FileResponse, Http404
from django.utils import timezone
from django_filters import rest_framework as filters
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response

from apps.core.audit import log_activity
from apps.core.permissions import IsAdmin, IsAdminOrStaff, is_admin
from apps.leads.views import scoped_leads
from apps.loans.services import auto_advance_after_verification

from .models import CustomerDocument
from .serializers import DocumentSerializer, VerifySerializer
from .validators import validate_and_prepare


class DocumentFilter(filters.FilterSet):
    date_from = filters.DateFilter(field_name="created_at", lookup_expr="date__gte")
    date_to = filters.DateFilter(field_name="created_at", lookup_expr="date__lte")
    employee = filters.NumberFilter(field_name="lead__assigned_to")

    class Meta:
        model = CustomerDocument
        fields = ["lead", "application", "doc_type", "status"]


class DocumentViewSet(mixins.CreateModelMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                      mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """Customer KYC/loan documents. Files are only served through the authenticated download endpoint."""

    serializer_class = DocumentSerializer
    permission_classes = [IsAdminOrStaff]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    filterset_class = DocumentFilter
    search_fields = ["lead__name", "lead__phone", "original_name", "title"]
    ordering_fields = ["created_at", "status", "doc_type"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return CustomerDocument.objects.none()
        qs = CustomerDocument.objects.select_related(
            "lead__assigned_to__user", "uploaded_by", "verified_by", "application"
        )
        if is_admin(self.request.user):
            return qs
        return qs.filter(lead__assigned_to=self.request.user.employee)

    def perform_create(self, serializer):
        lead = serializer.validated_data["lead"]
        if not scoped_leads(self.request.user).filter(pk=lead.pk).exists():
            raise PermissionDenied("You can only upload documents for your assigned customers.")
        upload = serializer.validated_data.pop("file")
        prepared, content_type = validate_and_prepare(upload)
        doc = serializer.save(
            file=prepared, original_name=upload.name[:255], content_type=content_type, size=prepared.size,
            uploaded_by=self.request.user,
        )
        log_activity(self.request.user, "document_uploaded", doc, f"Uploaded {doc.get_doc_type_display()} for {lead.name}")

    def perform_destroy(self, instance):
        if instance.status == CustomerDocument.Status.APPROVED and not is_admin(self.request.user):
            raise PermissionDenied("Verified documents can only be removed by an administrator.")
        log_activity(self.request.user, "document_deleted", instance, f"Deleted {instance.get_doc_type_display()} of {instance.lead.name}")
        instance.file.delete(save=False)
        instance.delete()

    @action(detail=True, methods=["get"])
    def download(self, request, pk=None):
        doc = self.get_object()
        try:
            fh = doc.file.open("rb")
        except FileNotFoundError:
            raise Http404("File is missing from storage.")
        inline = request.query_params.get("inline") in ("1", "true")
        ctype = doc.content_type or mimetypes.guess_type(doc.original_name)[0] or "application/octet-stream"
        return FileResponse(fh, as_attachment=not inline, filename=doc.original_name, content_type=ctype)

    @extend_schema(request=VerifySerializer)
    @action(detail=True, methods=["post"], permission_classes=[IsAdmin])
    def verify(self, request, pk=None):
        doc = self.get_object()
        ser = VerifySerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        with transaction.atomic():
            doc.status = ser.validated_data["decision"]
            doc.remarks = ser.validated_data.get("remarks", "")
            doc.verified_by = request.user
            doc.verified_at = timezone.now()
            doc.save(update_fields=["status", "remarks", "verified_by", "verified_at", "updated_at"])
            log_activity(request.user, f"document_{doc.status.lower()}", doc,
                         f"{doc.get_status_display()} {doc.get_doc_type_display()} of {doc.lead.name}")
            advanced = auto_advance_after_verification(doc.lead, request.user) if doc.status == "APPROVED" else []
        data = DocumentSerializer(doc).data
        data["advanced_applications"] = advanced
        return Response(data)

    @action(detail=False, methods=["get"])
    def counts(self, request):
        qs = self.filter_queryset(self.get_queryset())
        return Response(dict(qs.order_by().values_list("status").annotate(c=Count("id"))))

    @action(detail=False, methods=["get"])
    def checklist(self, request):
        """Per-lead checklist: every document type with its latest upload status."""
        from apps.loans.models import DocumentType

        lead_id = request.query_params.get("lead")
        if not lead_id or not scoped_leads(request.user).filter(pk=lead_id).exists():
            raise ValidationError({"lead": "A valid lead you have access to is required."})
        latest = {}
        for d in self.get_queryset().filter(lead_id=lead_id).order_by("created_at"):
            latest[d.doc_type] = d
        return Response([
            {"doc_type": v, "label": label, "status": latest[v].status if v in latest else "MISSING",
             "document_id": latest[v].id if v in latest else None}
            for v, label in DocumentType.choices
        ])
