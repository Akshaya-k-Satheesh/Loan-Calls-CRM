import csv
from datetime import timedelta

from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncDay, TruncMonth, TruncWeek
from django.http import HttpResponse
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.calls.models import CallLog, FollowUp
from apps.core.permissions import IsAdmin, IsAdminOrStaff, is_admin
from apps.documents.models import CustomerDocument
from apps.employees.models import DailyTarget, Employee
from apps.employees.services import employee_performance
from apps.employees.views import date_range_params
from apps.leads.models import Lead
from apps.loans.models import LoanApplication

TRUNC = {"daily": TruncDay, "weekly": TruncWeek, "monthly": TruncMonth}
PARAMS = [
    OpenApiParameter("date_from", str), OpenApiParameter("date_to", str),
    OpenApiParameter("export", str, description="Set to 'csv' to download"),
]


def csv_response(filename, headers, rows):
    resp = HttpResponse(content_type="text/csv")
    resp["Content-Disposition"] = f'attachment; filename="{filename}"'
    w = csv.writer(resp)
    w.writerow(headers)
    for r in rows:
        w.writerow(r)
    return resp


def _key(dt):
    if dt is None:
        return None
    return timezone.localtime(dt).date() if hasattr(dt, "hour") else dt


class SummaryReportView(APIView):
    """Calls, leads and loans bucketed by day / week / month."""

    permission_classes = [IsAdmin]

    @extend_schema(responses=OpenApiTypes.OBJECT, parameters=PARAMS + [OpenApiParameter("period", str, enum=["daily", "weekly", "monthly"])])
    def get(self, request):
        period = request.query_params.get("period", "daily")
        if period not in TRUNC:
            period = "daily"
        default_days = {"daily": 14, "weekly": 84, "monthly": 365}[period]
        date_from, date_to = date_range_params(request, default_days)
        trunc = TRUNC[period]
        employee = request.query_params.get("employee")

        calls = CallLog.objects.valid().filter(called_at__date__range=(date_from, date_to))
        apps = LoanApplication.objects.all()
        leads = Lead.objects.filter(created_at__date__range=(date_from, date_to))
        if employee:
            calls = calls.filter(employee_id=employee)
            apps = apps.filter(employee_id=employee)

        buckets = {}

        def merge(qs, field, **aggs):
            for r in qs.annotate(p=trunc(field)).values("p").annotate(**aggs):
                buckets.setdefault(_key(r.pop("p")), {}).update(r)

        merge(calls, "called_at", calls=Count("id"),
              interested=Count("id", filter=Q(status="INTERESTED")),
              not_interested=Count("id", filter=Q(status="NOT_INTERESTED")),
              unreached=Count("id", filter=Q(status__in=["NO_ANSWER", "BUSY", "SWITCHED_OFF"])),
              talk_time=Sum("duration_seconds"))
        merge(leads, "created_at", new_leads=Count("id"))
        merge(apps.filter(created_at__date__range=(date_from, date_to)), "created_at", applications=Count("id"))
        merge(apps.filter(decided_at__date__range=(date_from, date_to), approved_amount__isnull=False), "decided_at", approved=Count("id"))
        merge(apps.filter(disbursed_at__date__range=(date_from, date_to)), "disbursed_at", disbursed=Count("id"),
              disbursed_amount=Sum("disbursed_amount"))

        cols = ["calls", "interested", "not_interested", "unreached", "talk_time", "new_leads", "applications",
                "approved", "disbursed", "disbursed_amount"]
        rows = []
        for k in sorted(buckets):
            r = {c: buckets[k].get(c) or 0 for c in cols}
            r["period"] = k
            r["conversion_pct"] = round(r["interested"] / r["calls"] * 100, 1) if r["calls"] else 0
            rows.append(r)
        totals = {c: sum(r[c] for r in rows) for c in cols}
        totals["conversion_pct"] = round(totals["interested"] / totals["calls"] * 100, 1) if totals["calls"] else 0

        if request.query_params.get("export") == "csv":
            return csv_response(
                f"{period}_report_{date_from}_{date_to}.csv",
                ["Period", "Calls", "Interested", "Not Interested", "Unreached", "Talk Time (min)", "New Leads",
                 "Applications", "Approved", "Disbursed", "Disbursed Amount", "Conversion %"],
                [[r["period"], r["calls"], r["interested"], r["not_interested"], r["unreached"],
                  round(r["talk_time"] / 60), r["new_leads"], r["applications"], r["approved"], r["disbursed"],
                  r["disbursed_amount"], r["conversion_pct"]] for r in rows],
            )
        return Response({"period": period, "date_from": date_from, "date_to": date_to, "rows": rows, "totals": totals})


class EmployeeReportView(APIView):
    """Employee-wise performance for a date range."""

    permission_classes = [IsAdmin]

    @extend_schema(parameters=PARAMS, responses=OpenApiTypes.OBJECT)
    def get(self, request):
        date_from, date_to = date_range_params(request, 7)
        rng = (date_from, date_to)
        emps = (
            Employee.objects.select_related("user")
            .annotate(
                n_calls=Count("calls", filter=Q(calls__called_at__date__range=rng, calls__is_valid=True), distinct=True),
                n_interested=Count("calls", filter=Q(calls__called_at__date__range=rng, calls__is_valid=True, calls__status="INTERESTED"), distinct=True),
                n_not_interested=Count("calls", filter=Q(calls__called_at__date__range=rng, calls__is_valid=True, calls__status="NOT_INTERESTED"), distinct=True),
                talk_time=Sum("calls__duration_seconds", filter=Q(calls__called_at__date__range=rng, calls__is_valid=True)),
            )
            .order_by("employee_code")
        )
        fu = dict(FollowUp.objects.filter(status="COMPLETED", completed_at__date__range=rng).values_list("employee").annotate(c=Count("id")))
        docs = dict(CustomerDocument.objects.filter(created_at__date__range=rng, uploaded_by__employee__isnull=False)
                    .values_list("uploaded_by__employee").annotate(c=Count("id")))
        app_qs = LoanApplication.objects
        apps = dict(app_qs.filter(created_at__date__range=rng).values_list("employee").annotate(c=Count("id")))
        approved = dict(app_qs.filter(decided_at__date__range=rng, approved_amount__isnull=False).values_list("employee").annotate(c=Count("id")))
        disb = {r["employee"]: r for r in app_qs.filter(disbursed_at__date__range=rng).values("employee").annotate(c=Count("id"), amt=Sum("disbursed_amount"))}
        overrides = {}
        for t in DailyTarget.objects.filter(date__range=rng):
            overrides[(t.employee_id, t.date)] = t.target_calls
        days = (date_to - date_from).days + 1

        rows = []
        for e in emps:
            target = sum(overrides.get((e.id, date_from + timedelta(days=i)), e.daily_target) for i in range(days))
            if not e.is_active and not e.n_calls:
                continue
            rows.append({
                "employee_id": e.id, "code": e.employee_code, "name": e.name, "is_active": e.is_active,
                "calls": e.n_calls, "target": target,
                "achievement_pct": round(e.n_calls / target * 100, 1) if target else 0,
                "interested": e.n_interested, "not_interested": e.n_not_interested,
                "conversion_pct": round(e.n_interested / e.n_calls * 100, 1) if e.n_calls else 0,
                "talk_time_min": round((e.talk_time or 0) / 60),
                "followups_completed": fu.get(e.id, 0), "documents_uploaded": docs.get(e.id, 0),
                "applications": apps.get(e.id, 0), "approved": approved.get(e.id, 0),
                "disbursed": disb.get(e.id, {}).get("c", 0), "disbursed_amount": disb.get(e.id, {}).get("amt") or 0,
            })
        if request.query_params.get("export") == "csv":
            headers = ["Code", "Employee", "Calls", "Target", "Achievement %", "Interested", "Not Interested",
                       "Conversion %", "Talk Time (min)", "Follow-ups Done", "Docs Uploaded", "Applications",
                       "Approved", "Disbursed", "Disbursed Amount"]
            return csv_response(
                f"employee_report_{date_from}_{date_to}.csv", headers,
                [[r["code"], r["name"], r["calls"], r["target"], r["achievement_pct"], r["interested"],
                  r["not_interested"], r["conversion_pct"], r["talk_time_min"], r["followups_completed"],
                  r["documents_uploaded"], r["applications"], r["approved"], r["disbursed"], r["disbursed_amount"]]
                 for r in rows],
            )
        return Response({"date_from": date_from, "date_to": date_to, "rows": rows})


class CallReportView(APIView):
    """Detailed call log export for a date range (CSV) or status breakdown (JSON)."""

    permission_classes = [IsAdmin]

    @extend_schema(responses=OpenApiTypes.OBJECT, parameters=PARAMS + [OpenApiParameter("employee", int)])
    def get(self, request):
        date_from, date_to = date_range_params(request, 7)
        qs = CallLog.objects.filter(called_at__date__range=(date_from, date_to)).select_related("lead", "employee__user")
        if request.query_params.get("employee"):
            qs = qs.filter(employee_id=request.query_params["employee"])
        if request.query_params.get("export") == "csv":
            return csv_response(
                f"calls_{date_from}_{date_to}.csv",
                ["Date/Time", "Employee", "Customer", "Phone", "Status", "Duration (s)", "Remarks", "Next Follow-up", "Valid"],
                [[timezone.localtime(c.called_at).strftime("%Y-%m-%d %H:%M"), c.employee.name, c.lead.name, c.lead.phone,
                  c.get_status_display(), c.duration_seconds, c.remarks,
                  timezone.localtime(c.next_follow_up_at).strftime("%Y-%m-%d %H:%M") if c.next_follow_up_at else "",
                  "Yes" if c.is_valid else "No"] for c in qs.iterator()],
            )
        valid = qs.filter(is_valid=True)
        return Response({
            "date_from": date_from, "date_to": date_to, "total": valid.count(),
            "by_status": [{"status": s.value, "label": s.label, "count": valid.filter(status=s.value).count()} for s in CallLog.Status],
        })


class MyPerformanceView(APIView):
    """Personal performance for the logged-in staff member (admins may pass ?employee=)."""

    permission_classes = [IsAdminOrStaff]

    @extend_schema(responses=OpenApiTypes.OBJECT, parameters=PARAMS + [OpenApiParameter("employee", int)])
    def get(self, request):
        if is_admin(request.user):
            emp = Employee.objects.filter(pk=request.query_params.get("employee")).first()
            if not emp:
                return Response({"message": "Pass ?employee=<id>", "code": "invalid", "errors": {}}, status=400)
        else:
            emp = request.user.employee
        date_from, date_to = date_range_params(request, 14)
        return Response(employee_performance(emp, date_from, date_to))
