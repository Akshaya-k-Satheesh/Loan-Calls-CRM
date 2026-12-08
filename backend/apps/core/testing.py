"""Shared fixtures for API tests."""
from decimal import Decimal

from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.employees.models import Employee
from apps.leads.models import Lead
from apps.loans.models import Bank, LoanScheme

PASSWORD = "S3cure!Pass"


def make_admin(email="admin@test.com"):
    return User.objects.create_superuser(email=email, password=PASSWORD, full_name="Test Admin")


def make_staff(email="staff@test.com", code=None, name="Test Staff"):
    user = User.objects.create_user(email=email, password=PASSWORD, full_name=name)
    return Employee.objects.create(user=user, employee_code=code or Employee.next_code())


_phone = [9000000000]


def make_lead(assigned_to=None, **kw):
    _phone[0] += 1
    defaults = dict(name="Customer", phone=f"+91{_phone[0]}", monthly_income=Decimal("60000"),
                    required_amount=Decimal("300000"), loan_type="PERSONAL", employment_type="SALARIED")
    defaults.update(kw)
    lead = Lead(**defaults)
    lead.assigned_to = assigned_to
    lead.save()
    return lead


def make_scheme(required_documents=("NATIONAL_ID",), **kw):
    bank, _ = Bank.objects.get_or_create(name="Test Bank", defaults={"code": "TB"})
    defaults = dict(bank=bank, name=f"Scheme {LoanScheme.objects.count() + 1}", loan_type="PERSONAL",
                    interest_rate_min=Decimal("10"), interest_rate_max=Decimal("15"), min_amount=Decimal("50000"),
                    max_amount=Decimal("1000000"), min_tenure_months=12, max_tenure_months=60,
                    min_monthly_income=Decimal("20000"), required_documents=list(required_documents))
    defaults.update(kw)
    return LoanScheme.objects.create(**defaults)


def client_for(user):
    c = APIClient()
    c.force_authenticate(user)
    return c
