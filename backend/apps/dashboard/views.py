from datetime import timedelta

from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncDate, TruncMonth
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.calls.models import CallLog, FollowUp
from apps.core.models import ActivityLog
from apps.core.permissions import IsAdmin, IsAdminOrStaff, is_admin
from apps.core.serializers import ActivityLogSerializer
from apps.calls.serializers import CallLogSerializer, FollowUpSerializer
from apps.documents.models import CustomerDocument
from apps.employees.models import Employee
from apps.employees.services import employee_day_stats
from apps.leads.models import Lead
from apps.loans.models import LoanApplication

S = LoanApplication.Status


def daily_call_series(calls_qs, days=14):
    today = timezone.localdate()
    start = today - timedelta(days=days - 1)
    rows = (
        calls_qs.filter(called_at__date__gte=start)
        .annotate(d=TruncDate("called_at"))
        .values("d")
        .annotate(
            total=Count("id"),
            interested=Count("id", filter=Q(status=CallLog.Status.INTERESTED)),
            not_interested=Count("id", filter=Q(status=CallLog.Status.NOT_INTERESTED)),
            unreached=Count("id", filter=Q(status__in=["NO_ANSWER", "BUSY", "SWITCHED_OFF"])),
        )
    )
    by_day = {r["d"]: r for r in rows}
    out = []
    for i in range(days):
        d = start + timedelta(days=i)
        r = by_day.get(d, {})
        out.append({
            "date": d, "total": r.get("total", 0), "interested": r.get("interested", 0),
            "not_interested": r.get("not_interested", 0), "unreached": r.get("unreached", 0),
        })
    return out


class AdminDashboardView(APIView):
    permission_classes = [IsAdmin]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        now = timezone.now()
        today = timezone.localdate()
        calls = CallLog.objects.valid()
        leads = Lead.objects.all()
        apps = LoanApplication.objects.all()

        lead_counts = leads.aggregate(
            total=Count("id"),
            assigned=Count("id", filter=Q(assigned_to__isnull=False)),
            unassigned=Count("id", filter=Q(assigned_to__isnull=True)),
            interested=Count("id", filter=Q(status=Lead.Status.INTERESTED)),
            new_today=Count("id", filter=Q(created_at__date=today)),
            contacted=Count("id", filter=Q(call_count__gt=0)),
            pipeline=Count("id", filter=Q(status__in=[Lead.Status.DOCUMENTS_PENDING, Lead.Status.APPLICATION, Lead.Status.CONVERTED])),
            converted=Count("id", filter=Q(status=Lead.Status.CONVERTED)),
        )
        ever_interested = calls.filter(status=CallLog.Status.INTERESTED).values("lead").distinct().count()
        today_calls = calls.filter(called_at__date=today).aggregate(
            total=Count("id"), interested=Count("id", filter=Q(status=CallLog.Status.INTERESTED))
        )
        active_emps = Employee.objects.filter(is_active=True)
        target_today = sum(e.target_for(today) for e in active_emps)
        pending_fu = FollowUp.objects.filter(status=FollowUp.Status.PENDING)
        app_counts = apps.aggregate(
            processing=Count("id", filter=Q(status__in=LoanApplication.PROCESSING_STATUSES)),
            approved=Count("id", filter=Q(approved_amount__isnull=False)),
            approved_awaiting=Count("id", filter=Q(status=S.APPROVED)),
            disbursed=Count("id", filter=Q(disbursed_at__isnull=False)),
            disbursed_amount=Sum("disbursed_amount"),
            rejected=Count("id", filter=Q(status=S.REJECTED)),
            total=Count("id"),
            leads_with_apps=Count("lead", distinct=True),
        )

        kpis = {
            "total_leads": lead_counts["total"],
            "new_leads_today": lead_counts["new_today"],
            "assigned_leads": lead_counts["assigned"],
            "unassigned_leads": lead_counts["unassigned"],
            "total_employees": active_emps.count(),
            "calls_today": today_calls["total"],
            "calls_target_today": target_today,
            "interested_today": today_calls["interested"],
            "interested_customers": lead_counts["interested"],
            "followups_pending": pending_fu.count(),
            "followups_overdue": pending_fu.filter(scheduled_at__lt=now).exclude(scheduled_at__date=today).count(),
            "followups_today": pending_fu.filter(scheduled_at__date=today).count(),
            "documents_pending": CustomerDocument.objects.filter(status=CustomerDocument.Status.PENDING).count(),
            "loans_processing": app_counts["processing"],
            "approved_loans": app_counts["approved"],
            "approved_awaiting_disbursal": app_counts["approved_awaiting"],
            "disbursed_loans": app_counts["disbursed"],
            "disbursed_amount": app_counts["disbursed_amount"] or 0,
        }

        emp_rows = (
            active_emps.select_related("user")
            .annotate(
                n_calls=Count("calls", filter=Q(calls__called_at__date=today, calls__is_valid=True)),
                n_interested=Count("calls", filter=Q(calls__called_at__date=today, calls__is_valid=True, calls__status="INTERESTED")),
            )
            .order_by("-n_calls")
        )
        employee_performance = [
            {"employee_id": e.id, "name": e.name, "code": e.employee_code, "calls": e.n_calls,
             "interested": e.n_interested, "target": e.target_for(today)}
            for e in emp_rows
        ]

        funnel = [
            {"stage": "Leads", "value": lead_counts["total"]},
            {"stage": "Contacted", "value": lead_counts["contacted"]},
            {"stage": "Interested", "value": ever_interested},
            {"stage": "Applied", "value": app_counts["leads_with_apps"]},
            {"stage": "Approved", "value": app_counts["approved"]},
            {"stage": "Disbursed", "value": app_counts["disbursed"]},
        ]

        status_counts = dict(apps.values_list("status").annotate(c=Count("id")))
        app_status = [{"status": s.value, "label": s.label, "count": status_counts.get(s.value, 0)} for s in S]

        start_month = (today.replace(day=1) - timedelta(days=330)).replace(day=1)
        monthly = dict(
            (r["m"].date() if hasattr(r["m"], "date") else r["m"], r)
            for r in apps.filter(disbursed_at__date__gte=start_month)
            .annotate(m=TruncMonth("disbursed_at"))
            .values("m")
            .annotate(amount=Sum("disbursed_amount"), count=Count("id"))
        )
        monthly_disbursement = []
        m = start_month
        for _ in range(12):
            r = monthly.get(m, {})
            monthly_disbursement.append({"month": m.strftime("%b %Y"), "amount": r.get("amount") or 0, "count": r.get("count", 0)})
            m = (m + timedelta(days=32)).replace(day=1)

        return Response({
            "kpis": kpis,
            "daily_calls": daily_call_series(calls, 14),
            "employee_performance": employee_performance,
            "lead_conversion": funnel,
            "lead_status": [
                {"status": s.value, "label": s.label, "count": c}
                for s in Lead.Status
                if (c := leads.filter(status=s.value).count())
            ],
            "application_status": app_status,
            "monthly_disbursement": monthly_disbursement,
            "recent_activity": ActivityLogSerializer(ActivityLog.objects.select_related("actor")[:12], many=True).data,
        })


class StaffDashboardView(APIView):
    permission_classes = [IsAdminOrStaff]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        if is_admin(request.user):
            raise PermissionDenied("The staff dashboard is for call-centre staff.")
        emp = request.user.employee
        now = timezone.now()
        stats = employee_day_stats(emp)
        upcoming = (
            FollowUp.objects.filter(employee=emp, status=FollowUp.Status.PENDING, lead__assigned_to=emp)
            .select_related("lead", "employee__user", "application")
            .order_by("scheduled_at")[:8]
        )
        recent_calls = CallLog.objects.filter(employee=emp).select_related("lead", "employee__user")[:8]
        to_call = (
            Lead.objects.filter(assigned_to=emp, status__in=[Lead.Status.NEW, Lead.Status.CONTACTED, Lead.Status.FOLLOW_UP, Lead.Status.INTERESTED])
            .filter(Q(last_called_at__isnull=True) | Q(last_called_at__date__lt=timezone.localdate()))
            .order_by("last_called_at", "assigned_at")
            .values("id", "name", "phone", "status", "loan_type", "required_amount", "last_called_at")[:8]
        )
        apps = LoanApplication.objects.filter(lead__assigned_to=emp)
        return Response({
            "today": stats,
            "daily_calls": daily_call_series(CallLog.objects.valid().filter(employee=emp), 7),
            "upcoming_followups": FollowUpSerializer(upcoming, many=True, context={"request": request}).data,
            "recent_calls": CallLogSerializer(recent_calls, many=True).data,
            "next_to_call": list(to_call),
            "applications_by_status": dict(apps.values_list("status").annotate(c=Count("id"))),
            "documents_pending": CustomerDocument.objects.filter(lead__assigned_to=emp, status="PENDING").count(),
            "documents_rejected": CustomerDocument.objects.filter(lead__assigned_to=emp, status="REJECTED").count(),
            "server_time": now,
        })
