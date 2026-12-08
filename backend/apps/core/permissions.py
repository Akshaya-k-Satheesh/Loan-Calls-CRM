from rest_framework.permissions import SAFE_METHODS, BasePermission


def is_admin(user):
    return bool(user and user.is_authenticated and user.role == "ADMIN")


def is_staff_member(user):
    return bool(user and user.is_authenticated and user.role == "STAFF")


class IsAdmin(BasePermission):
    message = "Only administrators can perform this action."

    def has_permission(self, request, view):
        return is_admin(request.user)


class IsAdminOrReadOnly(BasePermission):
    message = "Only administrators can modify this resource."

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        return request.method in SAFE_METHODS or is_admin(request.user)


class IsAdminOrStaff(BasePermission):
    """Authenticated CRM user with an active employee profile (or admin)."""

    message = "Your account does not have CRM access."

    def has_permission(self, request, view):
        user = request.user
        if is_admin(user):
            return True
        return is_staff_member(user) and hasattr(user, "employee") and user.employee.is_active
