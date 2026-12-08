from datetime import timedelta

from django.test import TestCase
from django.utils import timezone

from apps.calls.services import log_call
from apps.core.testing import client_for, make_admin, make_lead, make_staff
from apps.employees.models import DailyTarget


class EmployeeTests(TestCase):
    def setUp(self):
        self.admin = make_admin()
        self.c = client_for(self.admin)

    def test_create_employee_creates_staff_user(self):
        r = self.c.post("/api/v1/employees/", {
            "full_name": "New Person", "email": "New@Test.com", "phone": "999", "password": "Str0ng!Pass1",
            "designation": "Telecaller", "daily_target": 120,
        }, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["email"], "new@test.com")
        self.assertEqual(r.data["employee_code"], "EMP001")
        self.assertEqual(r.data["target_today"], 120)

    def test_duplicate_email_rejected(self):
        make_staff("dup@test.com")
        r = self.c.post("/api/v1/employees/", {"full_name": "X", "email": "dup@test.com", "password": "Str0ng!Pass1"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("email", r.data["errors"])

    def test_deactivate_and_activate(self):
        emp = make_staff()
        self.assertEqual(self.c.post(f"/api/v1/employees/{emp.id}/deactivate/").status_code, 200)
        emp.refresh_from_db()
        self.assertFalse(emp.is_active)
        self.assertFalse(emp.user.is_active)
        self.c.post(f"/api/v1/employees/{emp.id}/activate/")
        emp.refresh_from_db()
        self.assertTrue(emp.is_active)

    def test_daily_target_override(self):
        emp = make_staff()
        today = timezone.localdate()
        r = self.c.post(f"/api/v1/employees/{emp.id}/targets/", {"date": str(today), "target_calls": 60}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(emp.target_for(today), 60)
        self.assertEqual(emp.target_for(today + timedelta(days=1)), 100)
        self.assertEqual(DailyTarget.objects.count(), 1)

    def test_cannot_delete_employee_with_history(self):
        emp = make_staff()
        lead = make_lead(assigned_to=emp)
        log_call(employee=emp, lead_id=lead.id, status="BUSY", actor=emp.user)
        self.assertEqual(self.c.delete(f"/api/v1/employees/{emp.id}/").status_code, 409)

    def test_performance_counts_only_valid_calls(self):
        emp = make_staff()
        lead = make_lead(assigned_to=emp)
        call, _ = log_call(employee=emp, lead_id=lead.id, status="INTERESTED", actor=emp.user)
        log_call(employee=emp, lead_id=lead.id, status="BUSY", actor=emp.user)
        call.is_valid = False
        call.save()
        r = self.c.get(f"/api/v1/employees/{emp.id}/performance/")
        self.assertEqual(r.data["today"]["completed_calls"], 1)
        self.assertEqual(r.data["today"]["remaining_calls"], 99)
