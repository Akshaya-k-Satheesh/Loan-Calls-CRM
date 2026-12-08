import io
import shutil
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image

from apps.core.testing import client_for, make_admin, make_lead, make_scheme, make_staff
from apps.loans.models import LoanApplication
from apps.loans.services import create_application, transition

MEDIA = tempfile.mkdtemp()


def png(size=(100, 100)):
    buf = io.BytesIO()
    Image.new("RGB", size, "white").save(buf, "PNG")
    return SimpleUploadedFile("id.png", buf.getvalue(), content_type="image/png")


@override_settings(MEDIA_ROOT=MEDIA)
class DocumentTests(TestCase):
    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(MEDIA, ignore_errors=True)
        super().tearDownClass()

    def setUp(self):
        self.admin = make_admin()
        self.a = client_for(self.admin)
        self.emp = make_staff()
        self.s = client_for(self.emp.user)
        self.lead = make_lead(assigned_to=self.emp)

    def upload(self, client=None, f=None, doc_type="NATIONAL_ID", lead=None):
        return (client or self.s).post("/api/v1/documents/", {
            "lead": (lead or self.lead).id, "doc_type": doc_type, "file": f or png(),
        }, format="multipart")

    def test_upload_and_download(self):
        r = self.upload()
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["status"], "PENDING")
        self.assertTrue(r.data["is_image"])
        d = self.s.get(f"/api/v1/documents/{r.data['id']}/download/?inline=1")
        self.assertEqual(d.status_code, 200)
        self.assertEqual(d["Content-Type"], "image/png")

    def test_rejects_bad_files(self):
        r = self.upload(f=SimpleUploadedFile("a.exe", b"MZ"))
        self.assertEqual(r.status_code, 400)
        r = self.upload(f=SimpleUploadedFile("fake.pdf", b"not a pdf"))
        self.assertEqual(r.status_code, 400)
        r = self.upload(f=SimpleUploadedFile("fake.png", b"not an image"))
        self.assertEqual(r.status_code, 400)

    def test_large_image_is_downscaled(self):
        r = self.upload(f=png((4000, 3000)))
        self.assertEqual(r.status_code, 201)
        from apps.documents.models import CustomerDocument

        doc = CustomerDocument.objects.get(pk=r.data["id"])
        with Image.open(doc.file.path) as img:
            self.assertLessEqual(max(img.size), 2400)

    def test_staff_cannot_upload_for_other_lead_or_verify(self):
        other = make_lead()
        self.assertEqual(self.upload(lead=other).status_code, 403)
        doc_id = self.upload().data["id"]
        self.assertEqual(self.s.post(f"/api/v1/documents/{doc_id}/verify/", {"decision": "APPROVED"}, format="json").status_code, 403)

    def test_reject_requires_remarks(self):
        doc_id = self.upload().data["id"]
        self.assertEqual(self.a.post(f"/api/v1/documents/{doc_id}/verify/", {"decision": "REJECTED"}, format="json").status_code, 400)
        r = self.a.post(f"/api/v1/documents/{doc_id}/verify/", {"decision": "REJECTED", "remarks": "blurred"}, format="json")
        self.assertEqual(r.data["status"], "REJECTED")
        self.assertEqual(r.data["verified_by"], self.admin.id)

    def test_verification_auto_advances_application(self):
        scheme = make_scheme(required_documents=["NATIONAL_ID"])
        app = create_application(lead=self.lead, scheme=scheme, requested_amount=100000, tenure_months=24,
                                 actor=self.emp.user, employee=self.emp)
        transition(app.id, to_status="DOCUMENTS_PENDING", actor=self.emp.user)
        doc_id = self.upload().data["id"]
        r = self.a.post(f"/api/v1/documents/{doc_id}/verify/", {"decision": "APPROVED"}, format="json")
        self.assertEqual(r.data["advanced_applications"], [app.application_no])
        self.assertEqual(LoanApplication.objects.get(pk=app.pk).status, "READY_FOR_SUBMISSION")

    def test_checklist(self):
        self.upload()
        r = self.s.get(f"/api/v1/documents/checklist/?lead={self.lead.id}")
        by_type = {x["doc_type"]: x["status"] for x in r.data}
        self.assertEqual(by_type["NATIONAL_ID"], "PENDING")
        self.assertEqual(by_type["TAX_ID"], "MISSING")
