from django.contrib.auth import password_validation
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import User


class UserSerializer(serializers.ModelSerializer):
    employee_id = serializers.SerializerMethodField()
    employee_code = serializers.SerializerMethodField()
    daily_target = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id", "email", "full_name", "phone", "role", "is_active", "must_change_password",
            "last_login", "employee_id", "employee_code", "daily_target",
        ]
        read_only_fields = fields

    def _emp(self, obj):
        return getattr(obj, "employee", None)

    def get_employee_id(self, obj) -> int | None:
        emp = self._emp(obj)
        return emp.id if emp else None

    def get_employee_code(self, obj) -> str | None:
        emp = self._emp(obj)
        return emp.employee_code if emp else None

    def get_daily_target(self, obj) -> int | None:
        emp = self._emp(obj)
        return emp.target_for() if emp else None


class LoginSerializer(TokenObtainPairSerializer):
    default_error_messages = {"no_active_account": "Invalid email or password."}

    def validate(self, attrs):
        attrs[self.username_field] = attrs[self.username_field].strip().lower()
        data = super().validate(attrs)
        user = self.user
        if user.role == User.Role.STAFF:
            emp = getattr(user, "employee", None)
            if emp is None or not emp.is_active:
                raise serializers.ValidationError({"detail": "Your employee account is inactive. Contact your administrator."})
        data["user"] = UserSerializer(user).data
        return data

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["role"] = user.role
        token["name"] = user.full_name
        return token


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True)

    def validate_current_password(self, value):
        if not self.context["request"].user.check_password(value):
            raise serializers.ValidationError("Current password is incorrect.")
        return value

    def validate(self, attrs):
        if attrs["current_password"] == attrs["new_password"]:
            raise serializers.ValidationError({"new_password": "New password must differ from the current one."})
        password_validation.validate_password(attrs["new_password"], self.context["request"].user)
        return attrs


class ProfileUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["full_name", "phone"]


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()
