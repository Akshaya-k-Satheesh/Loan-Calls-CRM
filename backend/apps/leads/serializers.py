from rest_framework import serializers

from .models import Lead, LeadAssignment, normalize_phone


class LeadSerializer(serializers.ModelSerializer):
    assigned_to_name = serializers.CharField(source="assigned_to.name", read_only=True, default=None)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    loan_type_display = serializers.CharField(source="get_loan_type_display", read_only=True)
    employment_type_display = serializers.CharField(source="get_employment_type_display", read_only=True)
    source_display = serializers.CharField(source="get_source_display", read_only=True)
    pending_followups = serializers.IntegerField(read_only=True, default=None)

    class Meta:
        model = Lead
        fields = [
            "id", "name", "phone", "alt_phone", "email", "address", "city", "employment_type", "employment_type_display",
            "employer_name", "monthly_income", "required_amount", "loan_type", "loan_type_display", "source",
            "source_display", "status", "status_display", "notes", "assignment_status", "assigned_to",
            "assigned_to_name", "assigned_at", "last_called_at", "last_call_status", "call_count",
            "pending_followups", "created_at", "updated_at",
        ]
        read_only_fields = [
            "assignment_status", "assigned_to", "assigned_at", "last_called_at", "last_call_status", "call_count",
            "created_at", "updated_at",
        ]
        extra_kwargs = {"phone": {"validators": []}}  # custom duplicate message in validate_phone

    def validate_phone(self, value):
        phone = normalize_phone(value)
        if not 7 <= len(phone.lstrip("+")) <= 15:
            raise serializers.ValidationError("Enter a valid phone number (7–15 digits).")
        qs = Lead.objects.filter(phone=phone)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        dup = qs.select_related("assigned_to__user").first()
        if dup:
            owner = f", assigned to {dup.assigned_to.name}" if dup.assigned_to else ""
            raise serializers.ValidationError(f"Duplicate: this phone already belongs to lead #{dup.id} ({dup.name}{owner}).")
        return phone

    def validate_name(self, value):
        value = value.strip()
        if len(value) < 2:
            raise serializers.ValidationError("Name is too short.")
        return value


class StaffLeadSerializer(LeadSerializer):
    """Staff may update contact details and qualification info, not source or ownership."""

    class Meta(LeadSerializer.Meta):
        read_only_fields = LeadSerializer.Meta.read_only_fields + ["source", "phone", "name"]


class AssignmentSerializer(serializers.ModelSerializer):
    lead_name = serializers.CharField(source="lead.name", read_only=True)
    lead_phone = serializers.CharField(source="lead.phone", read_only=True)
    employee_name = serializers.CharField(source="employee.name", read_only=True, default=None)
    previous_employee_name = serializers.CharField(source="previous_employee.name", read_only=True, default=None)
    assigned_by_name = serializers.CharField(source="assigned_by.full_name", read_only=True, default=None)
    method_display = serializers.CharField(source="get_method_display", read_only=True)

    class Meta:
        model = LeadAssignment
        fields = [
            "id", "lead", "lead_name", "lead_phone", "employee", "employee_name", "previous_employee",
            "previous_employee_name", "assigned_by", "assigned_by_name", "method", "method_display", "note",
            "batch_id", "created_at",
        ]


class AssignRequestSerializer(serializers.Serializer):
    lead_ids = serializers.ListField(child=serializers.IntegerField(), min_length=1, max_length=5000)
    employee_id = serializers.IntegerField()
    note = serializers.CharField(required=False, allow_blank=True, max_length=255)


class UnassignRequestSerializer(serializers.Serializer):
    lead_ids = serializers.ListField(child=serializers.IntegerField(), min_length=1, max_length=5000)
    note = serializers.CharField(required=False, allow_blank=True, max_length=255)


class AutoDistributeSerializer(serializers.Serializer):
    lead_ids = serializers.ListField(child=serializers.IntegerField(), required=False, max_length=5000)
    employee_ids = serializers.ListField(child=serializers.IntegerField(), required=False)
    limit = serializers.IntegerField(required=False, min_value=1, max_value=5000,
                                     help_text="Max unassigned leads to distribute (oldest first)")
    per_employee = serializers.IntegerField(required=False, min_value=1, max_value=1000)
    strategy = serializers.ChoiceField(choices=["balanced", "equal"], default="balanced")
    note = serializers.CharField(required=False, allow_blank=True, max_length=255)


class ImportSerializer(serializers.Serializer):
    file = serializers.FileField()
    dry_run = serializers.BooleanField(default=False)
    auto_distribute = serializers.BooleanField(default=False)
    assign_to = serializers.IntegerField(required=False)
