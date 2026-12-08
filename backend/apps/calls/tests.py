import uuid
from datetime import timedelta

from django.test import TestCase
from django.utils import timezone

from apps.calls.models import CallLog, FollowUp
from apps.core.testing import client_for, make_admin, make_lead, make_staff


class CallLoggingTests(TestCase):
    def setUp(self):
        self.admin = make_admin()
        self.emp = make_staff("s1@test.com", "EMP001")
        self.other = make_staff("s2@test.com", "EMP002")
        self.lead = make_lead(assigned_to=self.emp)
        self.s = client_for(self.emp.user)

    def post(self, **kw):
        data = {"lead": self.lead.id, "status": "INTERESTED", "remarks": "keen", "duration_seconds": 120}
        data.update(kw)
        return self.s.post("/api/v1/calls/", data, format="json")

    def test_each_call_creates_history_and_updates_lead(self):
        self.assertEqual(self.post(status="NO_ANSWER").status_code, 201)
        self.lead.refresh_from_db()
        self.assertEqual(self.lead.status, "CONTACTED")
        self.assertEqual(self.post(status="INTERESTED").status_code, 201)
        self.lead.refresh_from_db()
        self.assertEqual(self.lead.status, "INTERESTED")
        self.assertEqual(self.lead.call_count, 2)
        self.assertEqual(CallLog.objects.filter(lead=self.lead).count(), 2)

    def test_idempotency_key_prevents_double_count(self):
        ref = str(uuid.uuid4())
        r1 = self.post(client_ref=ref)
        r2 = self.post(client_ref=ref)
        self.assertEqual(r1.status_code, 201)
        self.assertEqual(r2.status_code, 200)
        self.assertTrue(r2.data["duplicate"])
        self.assertEqual(r1.data["id"], r2.data["id"])
        self.assertEqual(CallLog.objects.count(), 1)

    def test_rapid_identical_submission_is_deduplicated(self):
        self.post(status="BUSY")
        r = self.post(status="BUSY")
        self.assertTrue(r.data["duplicate"])
        self.assertEqual(CallLog.objects.count(), 1)
        self.lead.refresh_from_db()
        self.assertEqual(self.lead.call_count, 1)

    def test_cannot_log_call_for_unassigned_lead(self):
        foreign = make_lead(assigned_to=self.other)
        r = self.s.post("/api/v1/calls/", {"lead": foreign.id, "status": "BUSY"}, format="json")
        self.assertEqual(r.status_code, 403)

    def test_admin_cannot_log_calls(self):
        r = client_for(self.admin).post("/api/v1/calls/", {"lead": self.lead.id, "status": "BUSY"}, format="json")
        self.assertEqual(r.status_code, 403)

    def test_call_back_later_requires_followup_and_creates_one(self):
        self.assertEqual(self.post(status="CALL_BACK_LATER").status_code, 400)
        when = (timezone.now() + timedelta(days=1)).isoformat()
        r = self.post(status="CALL_BACK_LATER", next_follow_up_at=when)
        self.assertEqual(r.status_code, 201)
        fu = FollowUp.objects.get(lead=self.lead)
        self.assertEqual(fu.call_id, r.data["id"])
        self.assertEqual(fu.status, "PENDING")

    def test_logging_call_against_followup_completes_it(self):
        fu = FollowUp.objects.create(lead=self.lead, employee=self.emp, scheduled_at=timezone.now())
        self.post(status="INTERESTED", followup_id=fu.id)
        fu.refresh_from_db()
        self.assertEqual(fu.status, "COMPLETED")

    def test_pipeline_status_not_overwritten(self):
        self.lead.status = "APPLICATION"
        self.lead.save()
        self.post(status="NOT_INTERESTED")
        self.lead.refresh_from_db()
        self.assertEqual(self.lead.status, "APPLICATION")

    def test_calls_are_immutable(self):
        r = self.post()
        self.assertEqual(self.s.patch(f"/api/v1/calls/{r.data['id']}/", {"status": "BUSY"}, format="json").status_code, 405)
        self.assertEqual(self.s.delete(f"/api/v1/calls/{r.data['id']}/").status_code, 405)

    def test_admin_can_void_call(self):
        r = self.post()
        a = client_for(self.admin)
        self.assertEqual(self.s.post(f"/api/v1/calls/{r.data['id']}/invalidate/", {"reason": "x"}, format="json").status_code, 403)
        r2 = a.post(f"/api/v1/calls/{r.data['id']}/invalidate/", {"reason": "test call"}, format="json")
        self.assertFalse(r2.data["is_valid"])

    def test_staff_sees_only_own_calls(self):
        self.post()
        other_lead = make_lead(assigned_to=self.other)
        client_for(self.other.user).post("/api/v1/calls/", {"lead": other_lead.id, "status": "BUSY"}, format="json")
        self.assertEqual(self.s.get("/api/v1/calls/").data["count"], 1)
        self.assertEqual(client_for(self.admin).get("/api/v1/calls/").data["count"], 2)


class FollowUpTests(TestCase):
    def setUp(self):
        self.admin = make_admin()
        self.emp = make_staff()
        self.lead = make_lead(assigned_to=self.emp)
        self.s = client_for(self.emp.user)

    def test_buckets_and_complete(self):
        now = timezone.now()
        FollowUp.objects.create(lead=self.lead, employee=self.emp, scheduled_at=now - timedelta(days=2))
        FollowUp.objects.create(lead=self.lead, employee=self.emp, scheduled_at=now + timedelta(days=3))
        today = FollowUp.objects.create(lead=self.lead, employee=self.emp, scheduled_at=now)
        counts = self.s.get("/api/v1/followups/counts/").data
        self.assertEqual((counts["overdue"], counts["upcoming"], counts["today"]), (1, 1, 1))
        r = self.s.post(f"/api/v1/followups/{today.id}/complete/", {"outcome": "done"}, format="json")
        self.assertEqual(r.data["status"], "COMPLETED")
        self.assertEqual(self.s.get("/api/v1/followups/?bucket=completed").data["count"], 1)
        self.assertEqual(self.s.post(f"/api/v1/followups/{today.id}/complete/").status_code, 400)

    def test_schedule_in_past_rejected(self):
        r = self.s.post("/api/v1/followups/", {"lead": self.lead.id, "scheduled_at": (timezone.now() - timedelta(days=1)).isoformat()}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_admin_schedules_for_owner(self):
        r = client_for(self.admin).post("/api/v1/followups/", {
            "lead": self.lead.id, "scheduled_at": (timezone.now() + timedelta(hours=2)).isoformat(), "type": "MEETING",
        }, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["employee"], self.emp.id)
