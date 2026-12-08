from django.contrib.auth import get_user_model, password_validation
from django.db import transaction
from rest_framework import serializers

from .models import DailyTarget, Employee

User = get_user_model()


class EmployeeSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(source="user.full_name")
    email = serializers.EmailField(source="user.email")
    phone = serializers.CharField(source="user.phone", required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, required=False, min_length=8)
    last_login = serializers.DateTimeField(source="user.last_login", read_only=True)
    employee_code = serializers.CharField(required=False)
    # annotated read-only stats
    assigned_leads = serializers.IntegerField(read_only=True, default=0)
    calls_today = serializers.IntegerField(read_only=True, default=0)
    interested_today = serializers.IntegerField(read_only=True, default=0)
    target_today = serializers.SerializerMethodField()

    class Meta:
        model = Employee
        fields = [
            "id", "user_id", "employee_code", "full_name", "email", "phone", "password", "designation", "department",
            "daily_target", "joined_on", "is_active", "last_login", "assigned_leads", "calls_today",
            "interested_today", "target_today", "created_at",
        ]
        read_only_fields = ["user_id", "is_active", "created_at"]

    def get_target_today(self, obj) -> int:
        return obj.target_for()

    def validate_email(self, value):
        value = value.lower().strip()
        qs = User.objects.filter(email=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.user_id)
        if qs.exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return value

    def validate_employee_code(self, value):
        qs = Employee.objects.filter(employee_code=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Employee code already in use.")
        return value

    def validate(self, attrs):
        if not self.instance and not attrs.get("password"):
            raise serializers.ValidationError({"password": "Password is required for new employees."})
        if attrs.get("password"):
            password_validation.validate_password(attrs["password"])
        return attrs

    @transaction.atomic
    def create(self, validated):
        user_data = validated.pop("user")
        password = validated.pop("password")
        user = User.objects.create_user(
            email=user_data["email"], password=password, full_name=user_data["full_name"],
            phone=user_data.get("phone", ""), role=User.Role.STAFF, must_change_password=True,
        )
        validated.setdefault("employee_code", Employee.next_code())
        return Employee.objects.create(user=user, **validated)

    @transaction.atomic
    def update(self, instance, validated):
        user_data = validated.pop("user", {})
        password = validated.pop("password", None)
        user = instance.user
        for k, v in user_data.items():
            setattr(user, k, v)
        if password:
            user.set_password(password)
        user.save()
        return super().update(instance, validated)


class EmployeeMiniSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(source="user.full_name", read_only=True)

    class Meta:
        model = Employee
        fields = ["id", "employee_code", "full_name", "is_active", "daily_target"]


class DailyTargetSerializer(serializers.ModelSerializer):
    set_by_name = serializers.CharField(source="set_by.full_name", read_only=True, default=None)

    class Meta:
        model = DailyTarget
        fields = ["id", "employee", "date", "target_calls", "note", "set_by", "set_by_name", "created_at"]
        read_only_fields = ["employee", "set_by", "created_at"]


class ResetPasswordSerializer(serializers.Serializer):
    new_password = serializers.CharField(min_length=8)

    def validate_new_password(self, value):
        password_validation.validate_password(value)
        return value


class BulkTargetSerializer(serializers.Serializer):
    employee_ids = serializers.ListField(child=serializers.IntegerField(), allow_empty=True, required=False)
    date = serializers.DateField(required=False)
    target_calls = serializers.IntegerField(min_value=0, max_value=1000)
    set_default = serializers.BooleanField(default=False, help_text="Update the default daily target instead of a single day")
