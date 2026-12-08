from django.urls import path

from .views import AdminDashboardView, StaffDashboardView

urlpatterns = [
    path("admin/", AdminDashboardView.as_view(), name="dashboard-admin"),
    path("staff/", StaffDashboardView.as_view(), name="dashboard-staff"),
]
