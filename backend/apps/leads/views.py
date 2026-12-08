from django.db.models import Count, Q
from django.http import HttpResponse
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response

from apps.core.audit import log_activity
from apps.core.permissions import IsAdmin, IsAdminOrStaff, is_admin

from . import services
from .filters import AssignmentFilter, LeadFilter
from .importers import build_template, export_leads, parse_and_import
from .models import Lead, LeadAssignment
from .serializers import (
    AssignmentSerializer, AssignRequestSerializer, AutoDistributeSerializer, ImportSerializer, LeadSerializer,
    StaffLeadSerializer, UnassignRequestSerializer,
)

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def scoped_leads(user):
    """Admins see every lead; staff only see leads currently assigned to them."""
    qs = Lead.objects.select_related("assigned_to__user")
    if is_admin(user):
        return qs
    return qs.filter(assigned_to__user=user)


class LeadViewSet(viewsets.ModelViewSet):
    """Leads / customers. Staff: read + limited update of their own assigned leads. Admin: full CRUD."""

    permission_classes = [IsAdminOrStaff]
    filterset_class = LeadFilter
    search_fields = ["name", "phone", "email", "city", "employer_name"]
    ordering_fields = ["created_at", "name", "required_amount", "monthly_income", "last_called_at", "assigned_at", "status"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Lead.objects.none()
        return scoped_leads(self.request.user).annotate(
            pending_followups=Count("followups", filter=Q(followups__status="PENDING"), distinct=True)
        ).order_by("-created_at", "-id")

    def get_serializer_class(self):
        if self.request.user.is_authenticated and not is_admin(self.request.user):
            return StaffLeadSerializer
        return LeadSerializer

    def get_permissions(self):
        if self.action in ("create", "destroy", "import_leads", "export", "template", "bulk_delete"):
            return [IsAdmin()]
        return super().get_permissions()

    def perform_create(self, serializer):
        lead = serializer.save(created_by=self.request.user)
        log_activity(self.request.user, "lead_created", lead, f"Created lead {lead.name}")
        assign_to = self.request.data.get("assign_to")
        if assign_to:
            services.assign_leads([lead.id], int(assign_to), self.request.user, note="Assigned on creation")

    def perform_update(self, serializer):
        lead = serializer.save()
        log_activity(self.request.user, "lead_updated", lead, f"Updated lead {lead.name}",
                     fields=sorted(serializer.validated_data.keys()))

    def perform_destroy(self, instance):
        if instance.calls.exists() or instance.applications.exists():
            raise ValidationError({"detail": "This lead has call or loan history and cannot be deleted. Mark it as Lost instead."})
        log_activity(self.request.user, "lead_deleted", instance, f"Deleted lead {instance.name} ({instance.phone})")
        instance.delete()

    @action(detail=True, methods=["get"])
    def assignments(self, request, pk=None):
        lead = self.get_object()
        qs = lead.assignments.select_related("employee__user", "previous_employee__user", "assigned_by", "lead")
        return Response(AssignmentSerializer(qs, many=True).data)

    @extend_schema(request=ImportSerializer)
    @action(detail=False, methods=["post"], url_path="import", parser_classes=[MultiPartParser, FormParser])
    def import_leads(self, request):
        ser = ImportSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        try:
            result = parse_and_import(ser.validated_data["file"], request.user, dry_run=ser.validated_data["dry_run"])
        except ValueError as exc:
            raise ValidationError({"file": str(exc)})
        except Exception:  # corrupt workbook etc.
            raise ValidationError({"file": "Could not read the file. Make sure it is a valid CSV or XLSX."})
        ids = result.pop("created_ids")
        result["assignment"] = None
        if ids and not result["dry_run"]:
            log_activity(request.user, "leads_imported", ("Lead", ""), f"Imported {len(ids)} lead(s) from {ser.validated_data['file'].name}",
                         duplicates=len(result["duplicates"]), errors=len(result["errors"]))
            if ser.validated_data.get("assign_to"):
                result["assignment"] = services.assign_leads(ids, ser.validated_data["assign_to"], request.user, note="Assigned on import")
            elif ser.validated_data["auto_distribute"]:
                result["assignment"] = services.auto_distribute(request.user, lead_ids=ids, note="Auto-distributed on import")
        return Response(result, status=status.HTTP_201_CREATED if ids else status.HTTP_200_OK)

    @action(detail=False, methods=["get"])
    def template(self, request):
        resp = HttpResponse(build_template(), content_type=XLSX)
        resp["Content-Disposition"] = 'attachment; filename="lead_import_template.xlsx"'
        return resp

    @action(detail=False, methods=["get"])
    def export(self, request):
        qs = self.filter_queryset(self.get_queryset())
        resp = HttpResponse(export_leads(qs), content_type=XLSX)
        resp["Content-Disposition"] = f'attachment; filename="leads_{timezone.localdate():%Y%m%d}.xlsx"'
        return resp

    @extend_schema(request=UnassignRequestSerializer)
    @action(detail=False, methods=["post"], url_path="bulk-delete")
    def bulk_delete(self, request):
        ids = request.data.get("lead_ids") or []
        qs = Lead.objects.filter(id__in=ids)
        protected = qs.filter(Q(calls__isnull=False) | Q(applications__isnull=False)).distinct().count()
        deletable = qs.exclude(Q(calls__isnull=False) | Q(applications__isnull=False))
        n = deletable.count()
        deletable.delete()
        log_activity(request.user, "leads_bulk_deleted", ("Lead", ""), f"Deleted {n} lead(s)")
        return Response({"deleted": n, "skipped_with_history": protected})

    @action(detail=False, methods=["get"])
    def stats(self, request):
        qs = self.filter_queryset(self.get_queryset())
        return Response({
            "total": qs.count(),
            "by_status": dict(qs.order_by().values_list("status").annotate(c=Count("id"))),
            "unassigned": qs.filter(assigned_to__isnull=True).count(),
        })


class AssignmentViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Lead distribution: manual, bulk, automatic and reassignment, with immutable history."""

    queryset = LeadAssignment.objects.select_related("lead", "employee__user", "previous_employee__user", "assigned_by")
    serializer_class = AssignmentSerializer
    permission_classes = [IsAdmin]
    filterset_class = AssignmentFilter
    search_fields = ["lead__name", "lead__phone", "note"]

    @extend_schema(request=AssignRequestSerializer)
    @action(detail=False, methods=["post"])
    def assign(self, request):
        ser = AssignRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        method = LeadAssignment.Method.BULK if len(d["lead_ids"]) > 1 else LeadAssignment.Method.MANUAL
        return Response(services.assign_leads(d["lead_ids"], d["employee_id"], request.user, d.get("note", ""), method))

    @extend_schema(request=UnassignRequestSerializer)
    @action(detail=False, methods=["post"])
    def unassign(self, request):
        ser = UnassignRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        return Response(services.unassign_leads(ser.validated_data["lead_ids"], request.user, ser.validated_data.get("note", "")))

    @extend_schema(request=AutoDistributeSerializer)
    @action(detail=False, methods=["post"], url_path="auto-distribute")
    def auto_distribute(self, request):
        ser = AutoDistributeSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        return Response(services.auto_distribute(request.user, **ser.validated_data))

    @action(detail=False, methods=["get"])
    def summary(self, request):
        return Response({
            "unassigned": Lead.objects.filter(assigned_to__isnull=True).count(),
            "unassigned_open": Lead.objects.filter(assigned_to__isnull=True).exclude(status__in=services.OPEN_LEAD_STATUSES_EXCLUDED).count(),
            "assigned": Lead.objects.filter(assigned_to__isnull=False).count(),
            "employees": services.allocation_summary(),
        })
