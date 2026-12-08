from django.urls import path

from .views import CallReportView, EmployeeReportView, MyPerformanceView, SummaryReportView

urlpatterns = [
    path("summary/", SummaryReportView.as_view(), name="report-summary"),
    path("employees/", EmployeeReportView.as_view(), name="report-employees"),
    path("calls/", CallReportView.as_view(), name="report-calls"),
    path("my-performance/", MyPerformanceView.as_view(), name="report-my-performance"),
]
