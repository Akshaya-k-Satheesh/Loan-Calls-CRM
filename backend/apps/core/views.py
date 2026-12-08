from django_filters import rest_framework as filters
from rest_framework import viewsets

from .models import ActivityLog
from .permissions import IsAdmin
from .serializers import ActivityLogSerializer


class ActivityLogFilter(filters.FilterSet):
    date_from = filters.DateFilter(field_name="created_at", lookup_expr="date__gte")
    date_to = filters.DateFilter(field_name="created_at", lookup_expr="date__lte")

    class Meta:
        model = ActivityLog
        fields = ["action", "entity_type", "entity_id", "actor"]


class ActivityLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = ActivityLog.objects.select_related("actor")
    serializer_class = ActivityLogSerializer
    permission_classes = [IsAdmin]
    filterset_class = ActivityLogFilter
    search_fields = ["description", "action"]
