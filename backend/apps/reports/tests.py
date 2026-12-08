from django.test import TestCase

from apps.calls.services import log_call
from apps.core.testing import client_for, make_admin, make_lead, make_staff


class ReportTests(TestCase):
    def setUp(self):
        self.admin = make_admin()
        self.emp = make_staff()
        lead = make_lead(assigned_to=self.emp)
        log_call(employee=self.emp, lead_id=lead.id, status="INTERESTED", actor=self.emp.user)
        self.a = client_for(self.admin)

    def test_summary_periods(self):
        for p in ("daily", "weekly", "monthly"):
            r = self.a.get(f"/api/v1/reports/summary/?period={p}")
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.data["totals"]["calls"], 1)

    def test_employee_report_and_csv(self):
        r = self.a.get("/api/v1/reports/employees/")
        self.assertEqual(r.data["rows"][0]["calls"], 1)
        csv = self.a.get("/api/v1/reports/employees/?export=csv")
        self.assertEqual(csv["Content-Type"], "text/csv")
        self.assertIn(b"Achievement %", csv.content)

    def test_my_performance(self):
        r = client_for(self.emp.user).get("/api/v1/reports/my-performance/")
        self.assertEqual(r.data["totals"]["calls"], 1)
