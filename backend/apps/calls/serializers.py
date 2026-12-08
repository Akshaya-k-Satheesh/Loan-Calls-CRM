from datetime import timedelta

from django.utils import timezone
from rest_framework import serializers

from .models import CallLog, FollowUp


class CallLogSerializer(serializers.ModelSerializer):
    lead_name = serializers.CharField(source="lead.name", read_only=True)
    lead_phone = serializers.CharField(source="lead.phone", read_only=True)
    employee_name = serializers.CharField(source="employee.name", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    followup_id = serializers.IntegerField(write_only=True, required=False, help_text="Pending follow-up this call fulfils")

    class Meta:
        model = CallLog
        fields = [
            "id", "lead", "lead_name", "lead_phone", "employee", "employee_name", "called_at", "status", "status_display",
            "remarks", "duration_seconds", "next_follow_up_at", "client_ref", "is_valid", "invalid_reason",
            "followup_id", "created_at",
        ]
        read_only_fields = ["employee", "is_valid", "invalid_reason", "created_at"]
        extra_kwargs = {"called_at": {"required": False}, "client_ref": {"validators": []}}


class InvalidateCallSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255)


class FollowUpSerializer(serializers.ModelSerializer):
    lead_name = serializers.CharField(source="lead.name", read_only=True)
    lead_phone = serializers.CharField(source="lead.phone", read_only=True)
    employee_name = serializers.CharField(source="employee.name", read_only=True)
    type_display = serializers.CharField(source="get_type_display", read_only=True)
    is_overdue = serializers.SerializerMethodField()
    application_no = serializers.CharField(source="application.application_no", read_only=True, default=None)

    class Meta:
        model = FollowUp
        fields = [
            "id", "lead", "lead_name", "lead_phone", "employee", "employee_name", "application", "application_no",
            "call", "type", "type_display", "scheduled_at", "notes", "status", "completed_at", "outcome", "is_overdue",
            "created_at",
        ]
        read_only_fields = ["employee", "call", "status", "completed_at", "created_at"]

    def get_is_overdue(self, obj) -> bool:
        return obj.status == FollowUp.Status.PENDING and obj.scheduled_at < timezone.now()

    def validate_scheduled_at(self, value):
        if not self.instance and value < timezone.now() - timedelta(minutes=5):
            raise serializers.ValidationError("Follow-up must be scheduled in the future.")
        return value

    def validate(self, attrs):
        app = attrs.get("application")
        lead = attrs.get("lead") or getattr(self.instance, "lead", None)
        if app and lead and app.lead_id != lead.id:
            raise serializers.ValidationError({"application": "Application does not belong to this lead."})
        return attrs


class CompleteFollowUpSerializer(serializers.Serializer):
    outcome = serializers.CharField(required=False, allow_blank=True)
