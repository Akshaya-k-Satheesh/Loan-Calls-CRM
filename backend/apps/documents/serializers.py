from rest_framework import serializers

from .models import CustomerDocument


class DocumentSerializer(serializers.ModelSerializer):
    lead_name = serializers.CharField(source="lead.name", read_only=True)
    lead_phone = serializers.CharField(source="lead.phone", read_only=True)
    assigned_to_name = serializers.CharField(source="lead.assigned_to.name", read_only=True, default=None)
    doc_type_display = serializers.CharField(source="get_doc_type_display", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    uploaded_by_name = serializers.CharField(source="uploaded_by.full_name", read_only=True, default=None)
    verified_by_name = serializers.CharField(source="verified_by.full_name", read_only=True, default=None)
    application_no = serializers.CharField(source="application.application_no", read_only=True, default=None)
    file = serializers.FileField(write_only=True)
    is_image = serializers.SerializerMethodField()

    class Meta:
        model = CustomerDocument
        fields = [
            "id", "lead", "lead_name", "lead_phone", "assigned_to_name", "application", "application_no", "doc_type",
            "doc_type_display", "title", "file", "original_name", "content_type", "size", "is_image", "status",
            "status_display", "remarks", "uploaded_by", "uploaded_by_name", "verified_by", "verified_by_name",
            "verified_at", "created_at",
        ]
        read_only_fields = ["original_name", "content_type", "size", "status", "remarks", "uploaded_by",
                            "verified_by", "verified_at", "created_at"]

    def get_is_image(self, obj) -> bool:
        return obj.content_type.startswith("image/")

    def validate(self, attrs):
        app = attrs.get("application")
        if app and app.lead_id != attrs["lead"].id:
            raise serializers.ValidationError({"application": "Application does not belong to this customer."})
        return attrs


class VerifySerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["APPROVED", "REJECTED"])
    remarks = serializers.CharField(required=False, allow_blank=True)

    def validate(self, attrs):
        if attrs["decision"] == "REJECTED" and not attrs.get("remarks", "").strip():
            raise serializers.ValidationError({"remarks": "Please give a reason for rejecting the document."})
        return attrs
