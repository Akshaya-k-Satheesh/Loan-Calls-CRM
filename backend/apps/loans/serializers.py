from rest_framework import serializers

from .models import Bank, DocumentType, LoanApplication, LoanScheme, LoanStatusHistory


class BankSerializer(serializers.ModelSerializer):
    scheme_count = serializers.IntegerField(read_only=True, default=0)
    active_applications = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Bank
        fields = [
            "id", "name", "code", "branch", "contact_person", "contact_phone", "contact_email", "address", "is_active",
            "scheme_count", "active_applications", "created_at",
        ]

    def validate_code(self, value):
        return value.strip().upper()


class LoanSchemeSerializer(serializers.ModelSerializer):
    bank_name = serializers.CharField(source="bank.name", read_only=True)
    loan_type_display = serializers.CharField(source="get_loan_type_display", read_only=True)
    required_documents = serializers.ListField(
        child=serializers.ChoiceField(choices=DocumentType.choices), required=False
    )
    eligible_employment_types = serializers.ListField(child=serializers.CharField(), required=False)
    application_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = LoanScheme
        fields = [
            "id", "bank", "bank_name", "name", "loan_type", "loan_type_display", "description", "interest_rate_min",
            "interest_rate_max", "min_amount", "max_amount", "min_tenure_months", "max_tenure_months",
            "min_monthly_income", "eligible_employment_types", "required_documents", "processing_fee_pct",
            "eligibility_notes", "is_active", "application_count", "created_at",
        ]

    def validate(self, attrs):
        get = lambda k: attrs.get(k, getattr(self.instance, k, None))  # noqa: E731
        if get("min_amount") is not None and get("max_amount") is not None and get("min_amount") > get("max_amount"):
            raise serializers.ValidationError({"max_amount": "Maximum amount must be ≥ minimum amount."})
        if get("interest_rate_min") is not None and get("interest_rate_max") is not None and get("interest_rate_min") > get("interest_rate_max"):
            raise serializers.ValidationError({"interest_rate_max": "Maximum rate must be ≥ minimum rate."})
        if get("min_tenure_months") and get("max_tenure_months") and get("min_tenure_months") > get("max_tenure_months"):
            raise serializers.ValidationError({"max_tenure_months": "Maximum tenure must be ≥ minimum tenure."})
        if "required_documents" in attrs:
            attrs["required_documents"] = sorted(set(attrs["required_documents"]))
        return attrs


class StatusHistorySerializer(serializers.ModelSerializer):
    changed_by_name = serializers.CharField(source="changed_by.full_name", read_only=True, default="System")
    from_status_display = serializers.SerializerMethodField()
    to_status_display = serializers.SerializerMethodField()

    class Meta:
        model = LoanStatusHistory
        fields = ["id", "from_status", "from_status_display", "to_status", "to_status_display", "changed_by",
                  "changed_by_name", "remarks", "created_at"]

    def get_from_status_display(self, obj) -> str | None:
        return LoanApplication.Status(obj.from_status).label if obj.from_status else None

    def get_to_status_display(self, obj) -> str:
        return LoanApplication.Status(obj.to_status).label


class LoanApplicationSerializer(serializers.ModelSerializer):
    lead_name = serializers.CharField(source="lead.name", read_only=True)
    lead_phone = serializers.CharField(source="lead.phone", read_only=True)
    scheme_name = serializers.CharField(source="scheme.name", read_only=True)
    bank_name = serializers.CharField(source="bank.name", read_only=True)
    employee_name = serializers.CharField(source="employee.name", read_only=True, default=None)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    loan_type = serializers.CharField(source="scheme.loan_type", read_only=True)
    allowed_transitions = serializers.SerializerMethodField()
    missing_documents = serializers.SerializerMethodField()
    required_documents = serializers.ListField(source="scheme.required_documents", read_only=True)

    class Meta:
        model = LoanApplication
        fields = [
            "id", "application_no", "lead", "lead_name", "lead_phone", "scheme", "scheme_name", "bank", "bank_name",
            "loan_type", "employee", "employee_name", "requested_amount", "tenure_months", "purpose", "status",
            "status_display", "bank_reference", "approved_amount", "interest_rate", "disbursed_amount",
            "rejection_reason", "remarks", "submitted_at", "decided_at", "disbursed_at", "closed_at",
            "allowed_transitions", "required_documents", "missing_documents", "created_at", "updated_at",
        ]
        read_only_fields = [
            "application_no", "bank", "employee", "status", "approved_amount", "interest_rate", "disbursed_amount",
            "rejection_reason", "submitted_at", "decided_at", "disbursed_at", "closed_at", "created_at", "updated_at",
        ]

    def get_allowed_transitions(self, obj) -> list[dict]:
        request = self.context.get("request")
        user = request.user if request else None
        return [{"value": s, "label": LoanApplication.Status(s).label} for s in obj.allowed_transitions(user)]

    def get_missing_documents(self, obj) -> list[str] | None:
        return obj.missing_documents() if self.context.get("detail") else None


class LoanApplicationUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = LoanApplication
        fields = ["requested_amount", "tenure_months", "purpose", "remarks", "bank_reference"]

    def validate(self, attrs):
        app = self.instance
        if app.status not in (LoanApplication.Status.DRAFT, LoanApplication.Status.DOCUMENTS_PENDING,
                              LoanApplication.Status.READY_FOR_SUBMISSION) and (
            "requested_amount" in attrs or "tenure_months" in attrs
        ):
            raise serializers.ValidationError({"requested_amount": "Amount and tenure are locked once submitted to the bank."})
        issues = app.scheme.eligibility_issues(
            app.lead, attrs.get("requested_amount", app.requested_amount), attrs.get("tenure_months", app.tenure_months)
        )
        if issues and ("requested_amount" in attrs or "tenure_months" in attrs):
            raise serializers.ValidationError({"requested_amount": issues})
        return attrs


class TransitionSerializer(serializers.Serializer):
    to_status = serializers.ChoiceField(choices=LoanApplication.Status.choices)
    remarks = serializers.CharField(required=False, allow_blank=True)
    approved_amount = serializers.DecimalField(max_digits=14, decimal_places=2, required=False, min_value=1)
    interest_rate = serializers.DecimalField(max_digits=5, decimal_places=2, required=False, min_value=0)
    disbursed_amount = serializers.DecimalField(max_digits=14, decimal_places=2, required=False, min_value=1)
    bank_reference = serializers.CharField(required=False, allow_blank=True, max_length=60)
    rejection_reason = serializers.CharField(required=False, allow_blank=True)
