from django.test import TestCase

from apps.calls.services import log_call
from apps.core.testing import client_for, make_admin, make_lead, make_staff


class DashboardTests(TestCase):
    def test_admin_kpis_reflect_database(self):
        admin = make_admin()
        emp = make_staff()
        lead = make_lead(assigned_to=emp)
        make_lead()
        log_call(employee=emp, lead_id=lead.id, status="INTERESTED", actor=emp.user)
        k = client_for(admin).get("/api/v1/dashboard/admin/").data["kpis"]
        self.assertEqual((k["total_leads"], k["assigned_leads"], k["unassigned_leads"]), (2, 1, 1))
        self.assertEqual((k["calls_today"], k["interested_customers"], k["total_employees"]), (1, 1, 1))

    def test_staff_dashboard(self):
        emp = make_staff()
        lead = make_lead(assigned_to=emp)
        log_call(employee=emp, lead_id=lead.id, status="NOT_INTERESTED", actor=emp.user)
        t = client_for(emp.user).get("/api/v1/dashboard/staff/").data["today"]
        self.assertEqual((t["completed_calls"], t["remaining_calls"], t["not_interested"]), (1, 99, 1))

    def test_role_separation(self):
        admin = make_admin()
        emp = make_staff()
        self.assertEqual(client_for(emp.user).get("/api/v1/dashboard/admin/").status_code, 403)
        self.assertEqual(client_for(admin).get("/api/v1/dashboard/staff/").status_code, 403)
        self.assertEqual(client_for(emp.user).get("/api/v1/reports/summary/").status_code, 403)
