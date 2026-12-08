from django.db.models import Count
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.core.audit import log_activity
from apps.core.permissions import IsAdmin, IsAdminOrStaff, is_admin
from apps.leads.views import scoped_leads

from .filters import CallLogFilter, FollowUpFilter
from .models import CallLog, FollowUp
from .serializers import CallLogSerializer, CompleteFollowUpSerializer, FollowUpSerializer, InvalidateCallSerializer
from .services import log_call


class CallLogViewSet(mixins.CreateModelMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """
    Call history. Records are permanent: there is no update/delete, only admin voiding.
    Staff see their own calls (and history of leads currently assigned to them).
    """

    serializer_class = CallLogSerializer
    permission_classes = [IsAdminOrStaff]
    filterset_class = CallLogFilter
    search_fields = ["lead__name", "lead__phone", "remarks"]
    ordering_fields = ["called_at", "duration_seconds", "status"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return CallLog.objects.none()
        qs = CallLog.objects.select_related("lead", "employee__user")
        user = self.request.user
        if is_admin(user):
            return qs
        emp = user.employee
        lead_id = self.request.query_params.get("lead")
        if lead_id and scoped_leads(user).filter(pk=lead_id).exists():
            return qs  # full history for a lead the staff member currently owns (filter applies lead=)
        return qs.filter(employee=emp)

    def create(self, request, *args, **kwargs):
        if is_admin(request.user) or not hasattr(request.user, "employee"):
            raise PermissionDenied("Only call-centre staff log calls.")
        ser = self.get_serializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        call, created = log_call(
            employee=request.user.employee, lead_id=d["lead"].id, status=d["status"], remarks=d.get("remarks", ""),
            duration_seconds=d.get("duration_seconds", 0), called_at=d.get("called_at"),
            next_follow_up_at=d.get("next_follow_up_at"), client_ref=d.get("client_ref"),
            followup_id=d.get("followup_id"), actor=request.user,
        )
        data = CallLogSerializer(call).data
        data["duplicate"] = not created
        return Response(data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    @extend_schema(request=InvalidateCallSerializer)
    @action(detail=True, methods=["post"], permission_classes=[IsAdmin])
    def invalidate(self, request, pk=None):
        call = self.get_object()
        ser = InvalidateCallSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        call.is_valid = False
        call.invalid_reason = ser.validated_data["reason"]
        call.save(update_fields=["is_valid", "invalid_reason", "updated_at"])
        log_activity(request.user, "call_invalidated", call, f"Voided call #{call.id}: {call.invalid_reason}")
        return Response(CallLogSerializer(call).data)

    @action(detail=False, methods=["get"])
    def summary(self, request):
        qs = self.filter_queryset(self.get_queryset()).valid()
        return Response({
            "total": qs.count(),
            "by_status": dict(qs.order_by().values_list("status").annotate(c=Count("id"))),
        })


class FollowUpViewSet(viewsets.ModelViewSet):
    serializer_class = FollowUpSerializer
    permission_classes = [IsAdminOrStaff]
    filterset_class = FollowUpFilter
    search_fields = ["lead__name", "lead__phone", "notes"]
    ordering_fields = ["scheduled_at", "completed_at", "created_at"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return FollowUp.objects.none()
        qs = FollowUp.objects.select_related("lead", "employee__user", "application")
        if is_admin(self.request.user):
            return qs
        return qs.filter(employee=self.request.user.employee, lead__assigned_to=self.request.user.employee)

    def perform_create(self, serializer):
        lead = serializer.validated_data["lead"]
        user = self.request.user
        if is_admin(user):
            if not lead.assigned_to:
                raise ValidationError({"lead": "Assign this lead to an employee before scheduling follow-ups."})
            employee = lead.assigned_to
        else:
            employee = user.employee
            if lead.assigned_to_id != employee.id:
                raise PermissionDenied("You can only schedule follow-ups for your assigned leads.")
        fu = serializer.save(employee=employee, created_by=user)
        log_activity(user, "followup_created", fu, f"Scheduled {fu.get_type_display()} with {lead.name} for {timezone.localtime(fu.scheduled_at):%d %b %H:%M}")

    def perform_update(self, serializer):
        if "lead" in serializer.validated_data and serializer.validated_data["lead"] != serializer.instance.lead:
            raise ValidationError({"lead": "A follow-up cannot be moved to another lead."})
        if serializer.instance.status != FollowUp.Status.PENDING:
            raise ValidationError({"detail": "Only pending follow-ups can be edited."})
        serializer.save()

    @extend_schema(request=CompleteFollowUpSerializer)
    @action(detail=True, methods=["post"])
    def complete(self, request, pk=None):
        fu = self.get_object()
        if fu.status != FollowUp.Status.PENDING:
            raise ValidationError({"detail": "This follow-up is already closed."})
        ser = CompleteFollowUpSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        fu.status = FollowUp.Status.COMPLETED
        fu.completed_at = timezone.now()
        fu.outcome = ser.validated_data.get("outcome", "")
        fu.save(update_fields=["status", "completed_at", "outcome", "updated_at"])
        log_activity(request.user, "followup_completed", fu, f"Completed follow-up with {fu.lead.name}")
        return Response(FollowUpSerializer(fu).data)

    @extend_schema(request=CompleteFollowUpSerializer)
    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        fu = self.get_object()
        if fu.status != FollowUp.Status.PENDING:
            raise ValidationError({"detail": "This follow-up is already closed."})
        fu.status = FollowUp.Status.CANCELLED
        fu.outcome = request.data.get("outcome", "")
        fu.completed_at = timezone.now()
        fu.save(update_fields=["status", "outcome", "completed_at", "updated_at"])
        log_activity(request.user, "followup_cancelled", fu, f"Cancelled follow-up with {fu.lead.name}")
        return Response(FollowUpSerializer(fu).data)

    @action(detail=False, methods=["get"])
    def counts(self, request):
        qs = self.get_queryset()
        if request.query_params.get("employee") and is_admin(request.user):
            qs = qs.filter(employee_id=request.query_params["employee"])
        now = timezone.now()
        today = timezone.localdate()
        pending = qs.filter(status=FollowUp.Status.PENDING)
        return Response({
            "today": pending.filter(scheduled_at__date=today).count(),
            "upcoming": pending.filter(scheduled_at__date__gt=today).count(),
            "overdue": pending.filter(scheduled_at__lt=now).exclude(scheduled_at__date=today).count(),
            "completed": qs.filter(status=FollowUp.Status.COMPLETED).count(),
        })
