from django.db.models import Q
from django.utils import timezone
from django_filters import rest_framework as filters

from .models import CallLog, FollowUp


class CallLogFilter(filters.FilterSet):
    status = filters.MultipleChoiceFilter(choices=CallLog.Status.choices)
    date = filters.DateFilter(field_name="called_at", lookup_expr="date")
    date_from = filters.DateFilter(field_name="called_at", lookup_expr="date__gte")
    date_to = filters.DateFilter(field_name="called_at", lookup_expr="date__lte")

    class Meta:
        model = CallLog
        fields = ["lead", "employee", "is_valid"]


class FollowUpFilter(filters.FilterSet):
    bucket = filters.ChoiceFilter(
        choices=[("today", "Today"), ("upcoming", "Upcoming"), ("overdue", "Overdue"), ("completed", "Completed"),
                 ("pending", "All pending"), ("cancelled", "Cancelled")],
        method="filter_bucket",
    )
    date_from = filters.DateFilter(field_name="scheduled_at", lookup_expr="date__gte")
    date_to = filters.DateFilter(field_name="scheduled_at", lookup_expr="date__lte")

    class Meta:
        model = FollowUp
        fields = ["lead", "employee", "status", "type", "application"]

    def filter_bucket(self, qs, name, value):
        now = timezone.now()
        today = timezone.localdate()
        pending = qs.filter(status=FollowUp.Status.PENDING)
        if value == "today":
            return pending.filter(scheduled_at__date=today)
        if value == "upcoming":
            return pending.filter(scheduled_at__date__gt=today)
        if value == "overdue":
            return pending.filter(scheduled_at__lt=now).exclude(scheduled_at__date=today)
        if value == "pending":
            return pending
        if value == "completed":
            return qs.filter(status=FollowUp.Status.COMPLETED).order_by("-completed_at")
        if value == "cancelled":
            return qs.filter(status=FollowUp.Status.CANCELLED)
        return qs
