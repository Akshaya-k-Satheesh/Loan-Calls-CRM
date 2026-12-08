from decimal import Decimal, InvalidOperation

from django.db.models import Count, Q
from django_filters import rest_framework as filters
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.core.audit import log_activity
from apps.core.permissions import IsAdminOrReadOnly, IsAdminOrStaff, is_admin
from apps.leads.views import scoped_leads

from . import services
from .models import Bank, LoanApplication, LoanScheme
from .serializers import (
    BankSerializer, LoanApplicationSerializer, LoanApplicationUpdateSerializer, LoanSchemeSerializer,
    StatusHistorySerializer, TransitionSerializer,
)


class BankViewSet(viewsets.ModelViewSet):
    serializer_class = BankSerializer
    permission_classes = [IsAdminOrReadOnly]
    search_fields = ["name", "code", "branch", "contact_person"]
    filterset_fields = ["is_active"]
    ordering_fields = ["name", "created_at"]

    def get_queryset(self):
        return Bank.objects.annotate(
            scheme_count=Count("schemes", distinct=True),
            active_applications=Count(
                "applications", filter=~Q(applications__status__in=LoanApplication.TERMINAL_STATUSES), distinct=True
            ),
        ).order_by("name")

    def perform_create(self, serializer):
        bank = serializer.save()
        log_activity(self.request.user, "bank_created", bank, f"Added bank {bank.name}")

    def perform_update(self, serializer):
        bank = serializer.save()
        log_activity(self.request.user, "bank_updated", bank, f"Updated bank {bank.name}")

    def perform_destroy(self, instance):
        if instance.schemes.exists() or instance.applications.exists():
            raise ValidationError({"detail": "This bank has schemes or applications. Deactivate it instead."})
        log_activity(self.request.user, "bank_deleted", instance, f"Deleted bank {instance.name}")
        instance.delete()


class SchemeFilter(filters.FilterSet):
    min_amount = filters.NumberFilter(field_name="max_amount", lookup_expr="gte", label="Covers amount ≥")

    class Meta:
        model = LoanScheme
        fields = ["bank", "loan_type", "is_active"]


class LoanSchemeViewSet(viewsets.ModelViewSet):
    serializer_class = LoanSchemeSerializer
    permission_classes = [IsAdminOrReadOnly]
    filterset_class = SchemeFilter
    search_fields = ["name", "bank__name", "description"]
    ordering_fields = ["name", "interest_rate_min", "max_amount", "created_at"]

    def get_queryset(self):
        return LoanScheme.objects.select_related("bank").annotate(application_count=Count("applications")).order_by("bank__name", "name")

    def perform_create(self, serializer):
        s = serializer.save()
        log_activity(self.request.user, "scheme_created", s, f"Added scheme {s}")

    def perform_update(self, serializer):
        s = serializer.save()
        log_activity(self.request.user, "scheme_updated", s, f"Updated scheme {s}")

    def perform_destroy(self, instance):
        if instance.applications.exists():
            raise ValidationError({"detail": "This scheme has applications. Deactivate it instead."})
        log_activity(self.request.user, "scheme_deleted", instance, f"Deleted scheme {instance}")
        instance.delete()

    @extend_schema(parameters=[OpenApiParameter("lead", int, required=True), OpenApiParameter("amount", float)])
    @action(detail=False, methods=["get"])
    def eligible(self, request):
        """Schemes matched against a lead's profile, with reasons for any mismatch."""
        lead_id = request.query_params.get("lead")
        lead = scoped_leads(request.user).filter(pk=lead_id).first() if lead_id else None
        if not lead:
            raise ValidationError({"lead": "A valid lead you have access to is required."})
        try:
            amount = Decimal(request.query_params.get("amount") or lead.required_amount or 0) or None
        except InvalidOperation:
            amount = None
        out = []
        for s in self.get_queryset().filter(is_active=True, bank__is_active=True):
            issues = s.eligibility_issues(lead, amount)
            data = LoanSchemeSerializer(s).data
            data.update(eligible=not issues, issues=issues, loan_type_match=s.loan_type == lead.loan_type)
            out.append(data)
        out.sort(key=lambda x: (not x["eligible"], not x["loan_type_match"], Decimal(x["interest_rate_min"])))
        return Response(out)


class ApplicationFilter(filters.FilterSet):
    status = filters.MultipleChoiceFilter(choices=LoanApplication.Status.choices)
    created_from = filters.DateFilter(field_name="created_at", lookup_expr="date__gte")
    created_to = filters.DateFilter(field_name="created_at", lookup_expr="date__lte")
    stage = filters.ChoiceFilter(choices=[("active", "Active"), ("processing", "Processing"), ("closed", "Closed")],
                                 method="filter_stage")

    class Meta:
        model = LoanApplication
        fields = ["lead", "scheme", "bank", "employee"]

    def filter_stage(self, qs, name, value):
        if value == "active":
            return qs.exclude(status__in=LoanApplication.TERMINAL_STATUSES)
        if value == "processing":
            return qs.filter(status__in=LoanApplication.PROCESSING_STATUSES)
        if value == "closed":
            return qs.filter(status__in=LoanApplication.TERMINAL_STATUSES)
        return qs


class LoanApplicationViewSet(viewsets.ModelViewSet):
    """
    Loan application lifecycle. Staff create/advance applications for their assigned customers;
    approval, rejection, disbursement and closure are admin-only (enforced in the service layer).
    """

    permission_classes = [IsAdminOrStaff]
    filterset_class = ApplicationFilter
    search_fields = ["application_no", "lead__name", "lead__phone", "bank_reference"]
    ordering_fields = ["created_at", "updated_at", "requested_amount", "status"]
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return LoanApplication.objects.none()
        qs = LoanApplication.objects.select_related("lead", "scheme", "bank", "employee__user")
        if is_admin(self.request.user):
            return qs
        return qs.filter(lead__assigned_to=self.request.user.employee)

    def get_serializer_class(self):
        if self.action == "partial_update":
            return LoanApplicationUpdateSerializer
        return LoanApplicationSerializer

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["detail"] = self.action == "retrieve"
        return ctx

    def create(self, request, *args, **kwargs):
        ser = LoanApplicationSerializer(data=request.data, context=self.get_serializer_context())
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        lead = d["lead"]
        if not scoped_leads(request.user).filter(pk=lead.pk).exists():
            raise PermissionDenied("You can only create applications for your assigned customers.")
        employee = lead.assigned_to if is_admin(request.user) else request.user.employee
        if employee is None:
            raise ValidationError({"lead": "Assign this lead to an employee before creating an application."})
        app = services.create_application(
            lead=lead, scheme=d["scheme"], requested_amount=d["requested_amount"], tenure_months=d["tenure_months"],
            purpose=d.get("purpose", ""), remarks=d.get("remarks", ""), actor=request.user, employee=employee,
        )
        return Response(LoanApplicationSerializer(app, context=self.get_serializer_context()).data, status=status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        app = self.get_object()
        ser = LoanApplicationUpdateSerializer(app, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        log_activity(request.user, "application_updated", app, f"Updated {app.application_no}")
        return Response(LoanApplicationSerializer(app, context={"request": request, "detail": True}).data)

    @extend_schema(request=TransitionSerializer)
    @action(detail=True, methods=["post"])
    def transition(self, request, pk=None):
        app = self.get_object()
        ser = TransitionSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        app = services.transition(app.id, actor=request.user, **ser.validated_data)
        return Response(LoanApplicationSerializer(app, context={"request": request, "detail": True}).data)

    @action(detail=True, methods=["get"])
    def history(self, request, pk=None):
        app = self.get_object()
        return Response(StatusHistorySerializer(app.history.select_related("changed_by"), many=True).data)

    @action(detail=False, methods=["get"])
    def counts(self, request):
        qs = self.filter_queryset(self.get_queryset())
        return Response(dict(qs.order_by().values_list("status").annotate(c=Count("id"))))
