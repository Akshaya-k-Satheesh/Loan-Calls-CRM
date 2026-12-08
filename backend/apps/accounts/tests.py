from django.test import TestCase
from rest_framework.test import APIClient

from apps.core.testing import PASSWORD, make_admin, make_staff


class AuthTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = make_admin()
        self.emp = make_staff()

    def login(self, email, password=PASSWORD):
        return self.client.post("/api/v1/auth/login/", {"email": email, "password": password}, format="json")

    def test_admin_login_returns_tokens_and_role(self):
        r = self.login("ADMIN@test.com ")  # case/whitespace insensitive
        self.assertEqual(r.status_code, 200, r.data)
        self.assertIn("access", r.data)
        self.assertIn("refresh", r.data)
        self.assertEqual(r.data["user"]["role"], "ADMIN")

    def test_staff_login_includes_employee(self):
        r = self.login("staff@test.com")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["user"]["employee_id"], self.emp.id)
        self.assertEqual(r.data["user"]["daily_target"], 100)

    def test_wrong_password_rejected_with_error_envelope(self):
        r = self.login("staff@test.com", "nope")
        self.assertEqual(r.status_code, 401)
        self.assertEqual(r.data["message"], "Invalid email or password.")

    def test_inactive_employee_cannot_login(self):
        self.emp.is_active = False
        self.emp.save()
        r = self.login("staff@test.com")
        self.assertIn(r.status_code, (400, 401))

    def test_me_requires_auth(self):
        self.assertEqual(self.client.get("/api/v1/auth/me/").status_code, 401)

    def test_refresh_and_logout_blacklists_token(self):
        tokens = self.login("staff@test.com").data
        r = self.client.post("/api/v1/auth/refresh/", {"refresh": tokens["refresh"]}, format="json")
        self.assertEqual(r.status_code, 200)
        new_refresh = r.data["refresh"]
        # rotated token is blacklisted
        self.assertEqual(self.client.post("/api/v1/auth/refresh/", {"refresh": tokens["refresh"]}, format="json").status_code, 401)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {r.data['access']}")
        self.assertEqual(self.client.post("/api/v1/auth/logout/", {"refresh": new_refresh}, format="json").status_code, 205)
        self.assertEqual(self.client.post("/api/v1/auth/refresh/", {"refresh": new_refresh}, format="json").status_code, 401)

    def test_change_password(self):
        self.client.force_authenticate(self.emp.user)
        r = self.client.post("/api/v1/auth/change-password/", {"current_password": "wrong", "new_password": "N3w!Password"}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.client.post("/api/v1/auth/change-password/", {"current_password": PASSWORD, "new_password": "N3w!Password"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.client.force_authenticate(None)
        self.assertEqual(self.login("staff@test.com", "N3w!Password").status_code, 200)
