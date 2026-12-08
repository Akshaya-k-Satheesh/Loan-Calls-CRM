"""Performance metrics computed from the call/lead/loan tables (never hard-coded)."""
from datetime import timedelta

from django.db.models import Avg, Count, Q
from django.utils import timezone

from apps.calls.models import CallLog, FollowUp
from apps.leads.models import Lead
from apps.loans.models import LoanApplication

from .models import DailyTarget, Employee


def employee_day_stats(employee, date=None):
    date = date or timezone.localdate()
    calls = CallLog.objects.valid().filter(employee=employee, called_at__date=date)
    by_status = dict(calls.values_list("status").annotate(c=Count("id")))
    completed = sum(by_status.values())
    target = employee.target_for(date)
    now = timezone.now()
    followups = FollowUp.objects.filter(employee=employee, status=FollowUp.Status.PENDING)
    return {
        "date": date,
        "target": target,
        "completed_calls": completed,
        "remaining_calls": max(target - completed, 0),
        "progress_pct": round(min(completed / target * 100, 100), 1) if target else 0,
        "interested": by_status.get(CallLog.Status.INTERESTED, 0),
        "not_interested": by_status.get(CallLog.Status.NOT_INTERESTED, 0),
        "by_status": by_status,
        "followups_due_today": followups.filter(scheduled_at__date=date).count(),
        "followups_overdue": followups.filter(scheduled_at__lt=now).exclude(scheduled_at__date=date).count(),
        "assigned_leads": Lead.objects.filter(assigned_to=employee).count(),
        "active_applications": LoanApplication.objects.filter(employee=employee)
        .exclude(status__in=LoanApplication.TERMINAL_STATUSES)
        .count(),
    }


def employee_performance(employee, date_from, date_to):
    """Day-by-day calls vs target plus period totals for one employee."""
    calls = CallLog.objects.valid().filter(employee=employee, called_at__date__range=(date_from, date_to))
    per_day = dict(calls.values_list("called_at__date").annotate(c=Count("id")))
    interested_per_day = dict(
        calls.filter(status=CallLog.Status.INTERESTED).values_list("called_at__date").annotate(c=Count("id"))
    )
    overrides = dict(
        DailyTarget.objects.filter(employee=employee, date__range=(date_from, date_to)).values_list("date", "target_calls")
    )
    days = []
    d = date_from
    while d <= date_to:
        target = overrides.get(d, employee.daily_target)
        done = per_day.get(d, 0)
        days.append({
            "date": d, "target": target, "calls": done, "interested": interested_per_day.get(d, 0),
            "achievement_pct": round(done / target * 100, 1) if target else 0,
        })
        d += timedelta(days=1)
    totals = calls.aggregate(
        total=Count("id"),
        interested=Count("id", filter=Q(status=CallLog.Status.INTERESTED)),
        not_interested=Count("id", filter=Q(status=CallLog.Status.NOT_INTERESTED)),
        avg_duration=Avg("duration_seconds"),
    )
    total_target = sum(x["target"] for x in days)
    apps = LoanApplication.objects.filter(employee=employee, created_at__date__range=(date_from, date_to))
    return {
        "employee": {"id": employee.id, "name": employee.name, "code": employee.employee_code},
        "date_from": date_from,
        "date_to": date_to,
        "days": days,
        "totals": {
            "calls": totals["total"],
            "target": total_target,
            "achievement_pct": round(totals["total"] / total_target * 100, 1) if total_target else 0,
            "interested": totals["interested"],
            "not_interested": totals["not_interested"],
            "conversion_pct": round(totals["interested"] / totals["total"] * 100, 1) if totals["total"] else 0,
            "applications": apps.count(),
            "approved": apps.filter(status__in=[LoanApplication.Status.APPROVED, LoanApplication.Status.DISBURSED, LoanApplication.Status.CLOSED]).count(),
            "avg_duration_seconds": round(totals["avg_duration"] or 0),
            "disbursed": apps.filter(status__in=[LoanApplication.Status.DISBURSED, LoanApplication.Status.CLOSED]).count(),
        },
        "by_status": dict(calls.values_list("status").annotate(c=Count("id"))),
    }
