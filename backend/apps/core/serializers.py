from rest_framework import serializers

from .models import ActivityLog


class ActivityLogSerializer(serializers.ModelSerializer):
    actor_name = serializers.CharField(source="actor.full_name", default=None, read_only=True)

    class Meta:
        model = ActivityLog
        fields = ["id", "actor", "actor_name", "action", "entity_type", "entity_id", "description", "metadata", "created_at"]
