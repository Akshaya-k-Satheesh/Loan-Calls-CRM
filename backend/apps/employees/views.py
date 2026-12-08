from datetime import timedelta

from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from django.utils.dateparse import parse_date
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.core.audit import log_activity
from apps.core.permissions import IsAdmin

from .models import DailyTarget, Employee
from .serializers import BulkTargetSerializer, DailyTargetSerializer, EmployeeSerializer, ResetPasswordSerializer
from .services import employee_day_stats, employee_performance


def date_range_params(request, default_days=30):
    today = timezone.localdate()
    date_to = parse_date(request.query_params.get("date_to") or "") or today
    date_from = parse_date(request.query_params.get("date_from") or "") or (date_to - timedelta(days=default_days - 1))
    if date_from > date_to:
        date_from, date_to = date_to, date_from
    if (date_to - date_from).days > 366:
        date_from = date_to - timedelta(days=366)
    return date_from, date_to


class EmployeeViewSet(viewsets.ModelViewSet):
    """Employee CRUD, activation, targets and performance. Admin only."""

    serializer_class = EmployeeSerializer
    permission_classes = [IsAdmin]
    search_fields = ["employee_code", "user__full_name", "user__email", "user__phone"]
    filterset_fields = ["is_active", "department"]
    ordering_fields = ["employee_code", "user__full_name", "calls_today", "assigned_leads", "created_at"]

    def get_queryset(self):
        today = timezone.localdate()
        return (
            Employee.objects.select_related("user")
            .annotate(
                assigned_leads=Count("leads", distinct=True),
                calls_today=Count("calls", filter=Q(calls__called_at__date=today, calls__is_valid=True), distinct=True),
                interested_today=Count(
                    "calls",
                    filter=Q(calls__called_at__date=today, calls__is_valid=True, calls__status="INTERESTED"),
                    distinct=True,
                ),
            )
            .order_by("employee_code")
        )

    def perform_create(self, serializer):
        emp = serializer.save()
        log_activity(self.request.user, "employee_created", emp, f"Created employee {emp.name} ({emp.employee_code})")

    def perform_update(self, serializer):
        emp = serializer.save()
        log_activity(self.request.user, "employee_updated", emp, f"Updated employee {emp.name}")

    def destroy(self, request, *args, **kwargs):
        emp = self.get_object()
        if emp.calls.exists() or emp.applications.exists():
            # preserve history: deactivate instead of deleting
            return Response(
                {"message": "This employee has call or loan history. Deactivate the account instead.", "code": "has_history", "errors": {}},
                status=status.HTTP_409_CONFLICT,
            )
        with transaction.atomic():
            from apps.leads.services import unassign_leads

            unassign_leads(list(emp.leads.values_list("id", flat=True)), request.user, note="Employee deleted")
            log_activity(request.user, "employee_deleted", emp, f"Deleted employee {emp.name}")
            emp.user.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    def _set_active(self, request, active):
        emp = self.get_object()
        emp.is_active = active
        emp.save(update_fields=["is_active", "updated_at"])
        emp.user.is_active = active
        emp.user.save(update_fields=["is_active"])
        verb = "activated" if active else "deactivated"
        log_activity(request.user, f"employee_{verb}", emp, f"{verb.capitalize()} {emp.name}")
        return Response(self.get_serializer(self.get_queryset().get(pk=emp.pk)).data)

    @extend_schema(request=None)
    @action(detail=True, methods=["post"])
    def activate(self, request, pk=None):
        return self._set_active(request, True)

    @extend_schema(request=None)
    @action(detail=True, methods=["post"])
    def deactivate(self, request, pk=None):
        return self._set_active(request, False)

    @extend_schema(request=ResetPasswordSerializer)
    @action(detail=True, methods=["post"], url_path="reset-password")
    def reset_password(self, request, pk=None):
        emp = self.get_object()
        ser = ResetPasswordSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        emp.user.set_password(ser.validated_data["new_password"])
        emp.user.must_change_password = True
        emp.user.save(update_fields=["password", "must_change_password"])
        log_activity(request.user, "password_reset", emp, f"Reset password for {emp.name}")
        return Response({"message": "Password reset. The employee must change it at next login."})

    @extend_schema(parameters=[OpenApiParameter("date_from", str), OpenApiParameter("date_to", str)])
    @action(detail=True, methods=["get"])
    def performance(self, request, pk=None):
        emp = self.get_object()
        date_from, date_to = date_range_params(request, default_days=14)
        data = employee_performance(emp, date_from, date_to)
        data["today"] = employee_day_stats(emp)
        return Response(data)

    @action(detail=True, methods=["get", "post"], serializer_class=DailyTargetSerializer)
    def targets(self, request, pk=None):
        emp = self.get_object()
        if request.method == "GET":
            return Response(DailyTargetSerializer(emp.targets.select_related("set_by")[:60], many=True).data)
        ser = DailyTargetSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        obj, _ = DailyTarget.objects.update_or_create(
            employee=emp, date=ser.validated_data["date"],
            defaults={"target_calls": ser.validated_data["target_calls"], "note": ser.validated_data.get("note", ""), "set_by": request.user},
        )
        log_activity(request.user, "target_set", emp, f"Set {emp.name}'s target for {obj.date} to {obj.target_calls}")
        return Response(DailyTargetSerializer(obj).data, status=status.HTTP_201_CREATED)

    @extend_schema(request=BulkTargetSerializer)
    @action(detail=False, methods=["post"], url_path="bulk-target")
    def bulk_target(self, request):
        ser = BulkTargetSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        emps = Employee.objects.filter(is_active=True)
        if d.get("employee_ids"):
            emps = emps.filter(id__in=d["employee_ids"])
        with transaction.atomic():
            if d["set_default"]:
                count = emps.update(daily_target=d["target_calls"])
            else:
                date = d.get("date") or timezone.localdate()
                count = 0
                for emp in emps:
                    DailyTarget.objects.update_or_create(
                        employee=emp, date=date, defaults={"target_calls": d["target_calls"], "set_by": request.user}
                    )
                    count += 1
        log_activity(request.user, "bulk_target", ("Employee", ""), f"Set target {d['target_calls']} for {count} employees", **{k: str(v) for k, v in d.items()})
        return Response({"updated": count})
