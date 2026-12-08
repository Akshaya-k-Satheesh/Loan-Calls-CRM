import io

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, transaction
from django.test import TestCase
from openpyxl import Workbook

from apps.core.testing import client_for, make_admin, make_lead, make_staff
from apps.leads.models import Lead, LeadAssignment


class LeadModelTests(TestCase):
    def test_phone_normalised_and_assignment_status_derived(self):
        emp = make_staff()
        lead = make_lead(phone="+91 98765-43210")
        self.assertEqual(lead.phone, "+919876543210")
        self.assertEqual(lead.assignment_status, "UNASSIGNED")
        lead.assigned_to = emp
        lead.save()
        self.assertEqual(lead.assignment_status, "ASSIGNED")

    def test_db_constraint_rejects_inconsistent_assignment(self):
        lead = make_lead()
        with self.assertRaises(IntegrityError), transaction.atomic():
            Lead.objects.filter(pk=lead.pk).update(assignment_status="ASSIGNED")


class LeadApiTests(TestCase):
    def setUp(self):
        self.admin = make_admin()
        self.a = client_for(self.admin)
        self.emp1 = make_staff("s1@test.com", "EMP001")
        self.emp2 = make_staff("s2@test.com", "EMP002")

    def test_create_and_duplicate_phone(self):
        payload = {"name": "Ravi", "phone": "98765 43210", "loan_type": "PERSONAL", "required_amount": 100000}
        self.assertEqual(self.a.post("/api/v1/leads/", payload, format="json").status_code, 201)
        r = self.a.post("/api/v1/leads/", {**payload, "phone": "9876543210"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("Duplicate", r.data["message"])

    def test_staff_only_sees_assigned_leads(self):
        mine = make_lead(assigned_to=self.emp1)
        other = make_lead(assigned_to=self.emp2)
        make_lead()
        s = client_for(self.emp1.user)
        r = s.get("/api/v1/leads/")
        self.assertEqual([x["id"] for x in r.data["results"]], [mine.id])
        self.assertEqual(s.get(f"/api/v1/leads/{other.id}/").status_code, 404)

    def test_staff_cannot_create_or_delete_or_change_ownership(self):
        lead = make_lead(assigned_to=self.emp1)
        s = client_for(self.emp1.user)
        self.assertEqual(s.post("/api/v1/leads/", {"name": "X", "phone": "1234567"}, format="json").status_code, 403)
        self.assertEqual(s.delete(f"/api/v1/leads/{lead.id}/").status_code, 403)
        s.patch(f"/api/v1/leads/{lead.id}/", {"assigned_to": self.emp2.id, "city": "Kochi"}, format="json")
        lead.refresh_from_db()
        self.assertEqual(lead.assigned_to, self.emp1)
        self.assertEqual(lead.city, "Kochi")

    def test_search_and_filter(self):
        make_lead(name="Alpha Person", assigned_to=self.emp1)
        make_lead(name="Beta Person")
        self.assertEqual(self.a.get("/api/v1/leads/?search=alpha").data["count"], 1)
        self.assertEqual(self.a.get("/api/v1/leads/?unassigned=true").data["count"], 1)
        self.assertEqual(self.a.get(f"/api/v1/leads/?assigned_to={self.emp1.id}").data["count"], 1)

    def _xlsx(self, rows):
        wb = Workbook()
        ws = wb.active
        for r in rows:
            ws.append(r)
        buf = io.BytesIO()
        wb.save(buf)
        return SimpleUploadedFile("leads.xlsx", buf.getvalue())

    def test_bulk_import_reports_duplicates_and_errors(self):
        make_lead(phone="9000011111")
        f = self._xlsx([
            ["Name", "Phone", "Email", "Monthly Income", "Required Loan Amount", "Loan Type", "Employment Type"],
            ["Good One", "9111111111", "a@b.com", 50000, 200000, "Personal Loan", "Salaried"],
            ["Dup In DB", "9000011111", "", 1, 1, "", ""],
            ["Dup In File", "9111111111", "", 1, 1, "", ""],
            ["", "9222222222", "", 1, 1, "", ""],
            ["Bad Email", "9333333333", "not-an-email", 1, 1, "", ""],
        ])
        r = self.a.post("/api/v1/leads/import/", {"file": f, "auto_distribute": "true"}, format="multipart")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["created"], 1)
        self.assertEqual(len(r.data["duplicates"]), 2)
        self.assertEqual(len(r.data["errors"]), 2)
        self.assertEqual(r.data["assignment"]["assigned"], 1)

    def test_import_csv_dry_run_creates_nothing(self):
        f = SimpleUploadedFile("l.csv", b"name,phone\nA Person,9444444444\n")
        r = self.a.post("/api/v1/leads/import/", {"file": f, "dry_run": "true"}, format="multipart")
        self.assertEqual(r.data["valid"], 1)
        self.assertEqual(Lead.objects.count(), 0)

    def test_import_rejects_missing_columns(self):
        f = SimpleUploadedFile("l.csv", b"foo,bar\n1,2\n")
        r = self.a.post("/api/v1/leads/import/", {"file": f}, format="multipart")
        self.assertEqual(r.status_code, 400)
        self.assertIn("Missing required column", r.data["message"])

    def test_export_returns_xlsx(self):
        make_lead()
        r = self.a.get("/api/v1/leads/export/")
        self.assertEqual(r.status_code, 200)
        self.assertIn("spreadsheetml", r["Content-Type"])


class AssignmentTests(TestCase):
    def setUp(self):
        self.admin = make_admin()
        self.a = client_for(self.admin)
        self.e1 = make_staff("s1@test.com", "EMP001")
        self.e2 = make_staff("s2@test.com", "EMP002")
        self.e3 = make_staff("s3@test.com", "EMP003")

    def test_manual_assign_and_reassign_preserves_history(self):
        lead = make_lead()
        r = self.a.post("/api/v1/assignments/assign/", {"lead_ids": [lead.id], "employee_id": self.e1.id}, format="json")
        self.assertEqual(r.data["assigned"], 1)
        self.a.post("/api/v1/assignments/assign/", {"lead_ids": [lead.id], "employee_id": self.e2.id, "note": "rebalance"}, format="json")
        lead.refresh_from_db()
        self.assertEqual(lead.assigned_to, self.e2)
        hist = list(LeadAssignment.objects.filter(lead=lead).order_by("id"))
        self.assertEqual([h.method for h in hist], ["MANUAL", "REASSIGN"])
        self.assertEqual(hist[1].previous_employee, self.e1)
        r = self.a.get(f"/api/v1/leads/{lead.id}/assignments/")
        self.assertEqual(len(r.data), 2)

    def test_assigning_to_inactive_employee_fails_atomically(self):
        leads = [make_lead() for _ in range(3)]
        self.e3.is_active = False
        self.e3.save()
        r = self.a.post("/api/v1/assignments/assign/", {"lead_ids": [l.id for l in leads], "employee_id": self.e3.id}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(Lead.objects.filter(assigned_to__isnull=False).count(), 0)
        self.assertEqual(LeadAssignment.objects.count(), 0)

    def test_balanced_auto_distribution_favours_lighter_load(self):
        for _ in range(4):
            make_lead(assigned_to=self.e1)
        for _ in range(6):
            make_lead()
        r = self.a.post("/api/v1/assignments/auto-distribute/", {"strategy": "balanced"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["assigned"], 6)
        counts = {e.id: Lead.objects.filter(assigned_to=e).count() for e in (self.e1, self.e2, self.e3)}
        # 10 leads total across 3 employees: e1 keeps 4, others get 3 each
        self.assertEqual(sorted(counts.values()), [3, 3, 4])
        self.assertEqual(Lead.objects.filter(assigned_to__isnull=True).count(), 0)

    def test_equal_distribution_with_cap(self):
        for _ in range(10):
            make_lead()
        r = self.a.post("/api/v1/assignments/auto-distribute/",
                        {"strategy": "equal", "per_employee": 2, "employee_ids": [self.e1.id, self.e2.id]}, format="json")
        self.assertEqual(r.data["assigned"], 4)
        self.assertEqual(r.data["not_assigned"], 6)

    def test_unassign(self):
        lead = make_lead(assigned_to=self.e1)
        self.a.post("/api/v1/assignments/unassign/", {"lead_ids": [lead.id]}, format="json")
        lead.refresh_from_db()
        self.assertIsNone(lead.assigned_to)
        self.assertEqual(lead.assignment_status, "UNASSIGNED")
        self.assertEqual(LeadAssignment.objects.get(lead=lead).method, "UNASSIGN")

    def test_staff_cannot_assign(self):
        lead = make_lead()
        s = client_for(self.e1.user)
        r = s.post("/api/v1/assignments/assign/", {"lead_ids": [lead.id], "employee_id": self.e1.id}, format="json")
        self.assertEqual(r.status_code, 403)
