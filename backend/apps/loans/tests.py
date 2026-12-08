from decimal import Decimal

from django.test import TestCase

from apps.core.testing import client_for, make_admin, make_lead, make_scheme, make_staff
from apps.documents.models import CustomerDocument
from apps.loans.models import LoanApplication, LoanStatusHistory


class LoanWorkflowTests(TestCase):
    def setUp(self):
        self.admin = make_admin()
        self.a = client_for(self.admin)
        self.emp = make_staff()
        self.s = client_for(self.emp.user)
        self.lead = make_lead(assigned_to=self.emp)
        self.scheme = make_scheme(required_documents=["NATIONAL_ID", "SALARY_SLIP"])

    def create(self, **kw):
        data = {"lead": self.lead.id, "scheme": self.scheme.id, "requested_amount": "300000", "tenure_months": 36}
        data.update(kw)
        return self.s.post("/api/v1/loan-applications/", data, format="json")

    def move(self, client, app_id, to, **kw):
        return client.post(f"/api/v1/loan-applications/{app_id}/transition/", {"to_status": to, **kw}, format="json")

    def approve_docs(self):
        for t in ("NATIONAL_ID", "SALARY_SLIP"):
            CustomerDocument.objects.create(lead=self.lead, doc_type=t, file="x.pdf", original_name="x.pdf",
                                            content_type="application/pdf", size=1, status="APPROVED")

    def test_full_lifecycle_with_history(self):
        r = self.create()
        self.assertEqual(r.status_code, 201, r.data)
        app_id = r.data["id"]
        self.assertTrue(r.data["application_no"].startswith("LA"))
        self.lead.refresh_from_db()
        self.assertEqual(self.lead.status, "APPLICATION")

        self.assertEqual(self.move(self.s, app_id, "DOCUMENTS_PENDING").status_code, 200)
        # cannot be ready while required docs are unverified
        r = self.move(self.s, app_id, "READY_FOR_SUBMISSION")
        self.assertEqual(r.status_code, 400)
        self.assertIn("Salary Slip", r.data["message"])
        self.approve_docs()
        self.assertEqual(self.move(self.s, app_id, "READY_FOR_SUBMISSION").status_code, 200)
        self.assertEqual(self.move(self.s, app_id, "SUBMITTED", bank_reference="TB/1").status_code, 200)
        self.assertEqual(self.move(self.s, app_id, "UNDER_REVIEW").status_code, 200)

        # staff cannot approve
        self.assertEqual(self.move(self.s, app_id, "APPROVED", interest_rate="11").status_code, 403)
        # admin must supply a rate within the scheme range
        self.assertEqual(self.move(self.a, app_id, "APPROVED", interest_rate="20").status_code, 400)
        r = self.move(self.a, app_id, "APPROVED", interest_rate="11.5", approved_amount="250000")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(Decimal(r.data["approved_amount"]), Decimal("250000"))
        # cannot disburse more than approved
        self.assertEqual(self.move(self.a, app_id, "DISBURSED", disbursed_amount="300000").status_code, 400)
        self.assertEqual(self.move(self.a, app_id, "DISBURSED").status_code, 200)
        self.lead.refresh_from_db()
        self.assertEqual(self.lead.status, "CONVERTED")
        self.assertEqual(self.move(self.a, app_id, "CLOSED").status_code, 200)

        hist = list(LoanStatusHistory.objects.filter(application_id=app_id).values_list("to_status", flat=True))
        self.assertEqual(hist, ["DRAFT", "DOCUMENTS_PENDING", "READY_FOR_SUBMISSION", "SUBMITTED", "UNDER_REVIEW",
                                "APPROVED", "DISBURSED", "CLOSED"])
        self.assertEqual(len(self.a.get(f"/api/v1/loan-applications/{app_id}/history/").data), 8)

    def test_invalid_transition_rejected(self):
        app_id = self.create().data["id"]
        r = self.move(self.a, app_id, "DISBURSED")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(LoanApplication.objects.get(pk=app_id).status, "DRAFT")

    def test_rejection_requires_reason(self):
        app_id = self.create().data["id"]
        self.approve_docs()
        for st in ("READY_FOR_SUBMISSION", "SUBMITTED"):
            self.move(self.s, app_id, st)
        self.assertEqual(self.move(self.a, app_id, "REJECTED").status_code, 400)
        self.assertEqual(self.move(self.a, app_id, "REJECTED", rejection_reason="Low CIBIL").status_code, 200)

    def test_eligibility_enforced(self):
        r = self.create(requested_amount="5000000")
        self.assertEqual(r.status_code, 400)
        poor = make_lead(assigned_to=self.emp, monthly_income=Decimal("5000"))
        r = self.create(lead=poor.id)
        self.assertEqual(r.status_code, 400)
        self.assertIn("income", r.data["message"].lower())

    def test_no_duplicate_active_application(self):
        self.assertEqual(self.create().status_code, 201)
        self.assertEqual(self.create().status_code, 400)

    def test_staff_cannot_create_for_unassigned_customer(self):
        other = make_lead()
        self.assertEqual(self.create(lead=other.id).status_code, 403)

    def test_allowed_transitions_reflect_role(self):
        app_id = self.create().data["id"]
        LoanApplication.objects.filter(pk=app_id).update(status="UNDER_REVIEW")
        staff_opts = {t["value"] for t in self.s.get(f"/api/v1/loan-applications/{app_id}/").data["allowed_transitions"]}
        admin_opts = {t["value"] for t in self.a.get(f"/api/v1/loan-applications/{app_id}/").data["allowed_transitions"]}
        self.assertEqual(staff_opts, {"DOCUMENTS_PENDING"})
        self.assertEqual(admin_opts, {"APPROVED", "REJECTED", "DOCUMENTS_PENDING"})

    def test_eligible_schemes_endpoint(self):
        make_scheme(name="Biz only", eligible_employment_types=["BUSINESS"])
        r = self.s.get(f"/api/v1/loan-schemes/eligible/?lead={self.lead.id}")
        flags = {x["name"]: x["eligible"] for x in r.data}
        self.assertTrue(flags[self.scheme.name])
        self.assertFalse(flags["Biz only"])

    def test_staff_cannot_manage_banks(self):
        self.assertEqual(self.s.get("/api/v1/banks/").status_code, 200)
        self.assertEqual(self.s.post("/api/v1/banks/", {"name": "X", "code": "X"}, format="json").status_code, 403)
        self.assertEqual(self.a.post("/api/v1/banks/", {"name": "X Bank", "code": "xb"}, format="json").data["code"], "XB")
