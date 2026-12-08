from django.db.models import Q
from django_filters import rest_framework as filters

from .models import Lead, LeadAssignment


class LeadFilter(filters.FilterSet):
    status = filters.MultipleChoiceFilter(choices=Lead.Status.choices)
    assigned_to = filters.NumberFilter(field_name="assigned_to_id")
    unassigned = filters.BooleanFilter(field_name="assigned_to", lookup_expr="isnull")
    min_amount = filters.NumberFilter(field_name="required_amount", lookup_expr="gte")
    max_amount = filters.NumberFilter(field_name="required_amount", lookup_expr="lte")
    min_income = filters.NumberFilter(field_name="monthly_income", lookup_expr="gte")
    created_from = filters.DateFilter(field_name="created_at", lookup_expr="date__gte")
    created_to = filters.DateFilter(field_name="created_at", lookup_expr="date__lte")
    not_called_today = filters.BooleanFilter(method="filter_not_called_today")

    class Meta:
        model = Lead
        fields = ["loan_type", "source", "employment_type", "assignment_status", "city"]

    def filter_not_called_today(self, qs, name, value):
        from django.utils import timezone

        if value:
            today = timezone.localdate()
            return qs.filter(Q(last_called_at__isnull=True) | Q(last_called_at__date__lt=today))
        return qs


class AssignmentFilter(filters.FilterSet):
    date_from = filters.DateFilter(field_name="created_at", lookup_expr="date__gte")
    date_to = filters.DateFilter(field_name="created_at", lookup_expr="date__lte")

    class Meta:
        model = LeadAssignment
        fields = ["lead", "employee", "method", "batch_id"]
