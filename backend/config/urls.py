from django.conf import settings
from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularRedocView, SpectacularSwaggerView
from rest_framework.routers import DefaultRouter

from apps.calls.views import CallLogViewSet, FollowUpViewSet
from apps.core.views import ActivityLogViewSet
from apps.documents.views import DocumentViewSet
from apps.employees.views import EmployeeViewSet
from apps.leads.views import AssignmentViewSet, LeadViewSet
from apps.loans.views import BankViewSet, LoanApplicationViewSet, LoanSchemeViewSet

router = DefaultRouter()
router.register("employees", EmployeeViewSet, basename="employee")
router.register("leads", LeadViewSet, basename="lead")
router.register("assignments", AssignmentViewSet, basename="assignment")
router.register("calls", CallLogViewSet, basename="call")
router.register("followups", FollowUpViewSet, basename="followup")
router.register("documents", DocumentViewSet, basename="document")
router.register("banks", BankViewSet, basename="bank")
router.register("loan-schemes", LoanSchemeViewSet, basename="loan-scheme")
router.register("loan-applications", LoanApplicationViewSet, basename="loan-application")
router.register("activity", ActivityLogViewSet, basename="activity")


def health(_request):
    return JsonResponse({"status": "ok"})


api_v1 = [
    path("auth/", include("apps.accounts.urls")),
    path("dashboard/", include("apps.dashboard.urls")),
    path("reports/", include("apps.reports.urls")),
    path("", include(router.urls)),
]

urlpatterns = [
    path("", health),
    path("health/", health),
    path("django-admin/", admin.site.urls),
    path("api/v1/", include(api_v1)),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger"),
    path("api/redoc/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
]

if settings.DEBUG:
    from django.conf.urls.static import static

    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
