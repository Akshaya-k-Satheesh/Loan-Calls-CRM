"""
Populate a development/demo database.

    python manage.py seed_demo            # seed (refuses if data already exists)
    python manage.py seed_demo --reset    # wipe CRM data first

Demo passwords come from DEMO_ADMIN_PASSWORD / DEMO_STAFF_PASSWORD (defaults are for local demos only).
Refuses to run with DEBUG=False unless ALLOW_DEMO_SEED=true.
"""
import io
import os
import random
from datetime import datetime, time, timedelta
from decimal import Decimal

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from PIL import Image, ImageDraw

from apps.accounts.models import User
from apps.calls.models import CallLog, FollowUp
from apps.core.models import ActivityLog
from apps.documents.models import CustomerDocument
from apps.employees.models import DailyTarget, Employee
from apps.leads.models import EmploymentType, Lead, LeadAssignment, LoanType
from apps.loans.models import Bank, DocumentType, LoanApplication, LoanScheme, LoanStatusHistory

FIRST = ["Aarav", "Vivaan", "Aditya", "Arjun", "Sai", "Reyansh", "Krishna", "Ishaan", "Rohan", "Kabir", "Ananya", "Diya",
         "Aadhya", "Saanvi", "Myra", "Meera", "Priya", "Neha", "Kavya", "Riya", "Fathima", "Mohammed", "Joseph", "Anjali",
         "Rahul", "Sneha", "Vikram", "Lakshmi", "Nikhil", "Pooja", "Suresh", "Divya", "Manoj", "Asha", "Thomas", "Gita"]
LAST = ["Nair", "Menon", "Pillai", "Sharma", "Verma", "Iyer", "Reddy", "Kumar", "Thomas", "George", "Khan", "Das",
        "Patel", "Joshi", "Rao", "Varghese", "Krishnan", "Gupta", "Singh", "Mathew"]
CITIES = ["Kochi", "Thiruvananthapuram", "Kozhikode", "Bengaluru", "Chennai", "Mumbai", "Hyderabad", "Pune", "Thrissur"]
EMPLOYERS = ["Infosys", "TCS", "UST Global", "Federal Bank", "KSEB", "Aster Hospitals", "Lulu Group", "Self", "IBS Software"]
REMARKS = {
    "INTERESTED": ["Interested, asked for scheme details on WhatsApp", "Wants a callback with EMI options", "Keen; will share documents"],
    "NOT_INTERESTED": ["Already has a loan elsewhere", "Not looking for a loan now", "Rates too high"],
    "NO_ANSWER": ["Rang out", "No response"],
    "BUSY": ["Line busy", "Customer said busy, call later"],
    "CALL_BACK_LATER": ["Asked to call back in the evening", "In a meeting, call tomorrow"],
    "WRONG_NUMBER": ["Number belongs to someone else"],
    "SWITCHED_OFF": ["Phone switched off"],
    "NOT_ELIGIBLE": ["Income below scheme minimum", "Age not eligible"],
}

STAFF = [
    ("staff@demo.com", "Anu Thomas", "9846000001"),
    ("rahul.k@demo.com", "Rahul Krishnan", "9846000002"),
    ("meera.n@demo.com", "Meera Nair", "9846000003"),
    ("faisal.m@demo.com", "Faisal Muhammed", "9846000004"),
    ("divya.p@demo.com", "Divya Pillai", "9846000005"),
]

BANKS = [
    ("HDFC Bank", "HDFC", "MG Road, Kochi", "Sanjay Menon"),
    ("ICICI Bank", "ICICI", "Panampilly Nagar, Kochi", "Ritu Sharma"),
    ("State Bank of India", "SBI", "Marine Drive, Kochi", "K. Raghavan"),
    ("Axis Bank", "AXIS", "Edappally, Kochi", "Nisha George"),
    ("Federal Bank", "FED", "Aluva", "Joseph Mathew"),
]
D = DocumentType
SCHEMES = [
    ("HDFC", "Personal Loan Xpress", "PERSONAL", (10.5, 18), (50000, 2500000), (12, 60), 25000, ["SALARIED"], [D.NATIONAL_ID, D.TAX_ID, D.SALARY_SLIP, D.BANK_STATEMENT]),
    ("HDFC", "Home Loan Plus", "HOME", (8.5, 9.6), (500000, 50000000), (60, 360), 40000, [], [D.NATIONAL_ID, D.TAX_ID, D.SALARY_SLIP, D.BANK_STATEMENT, D.ADDRESS_PROOF]),
    ("ICICI", "Instant Personal Loan", "PERSONAL", (10.75, 19), (50000, 2000000), (12, 72), 20000, ["SALARIED", "PROFESSIONAL"], [D.NATIONAL_ID, D.SALARY_SLIP, D.BANK_STATEMENT]),
    ("ICICI", "Business Growth Loan", "BUSINESS", (14, 22), (100000, 7500000), (12, 60), 50000, ["BUSINESS", "SELF_EMPLOYED"], [D.NATIONAL_ID, D.TAX_ID, D.BANK_STATEMENT, D.ADDRESS_PROOF]),
    ("SBI", "SBI Xpress Credit", "PERSONAL", (11.15, 14.3), (25000, 3500000), (6, 72), 15000, ["SALARIED"], [D.NATIONAL_ID, D.SALARY_SLIP, D.EMPLOYMENT_CERTIFICATE]),
    ("SBI", "SBI Car Loan", "VEHICLE", (8.85, 9.8), (100000, 10000000), (12, 84), 20000, [], [D.NATIONAL_ID, D.SALARY_SLIP, D.ADDRESS_PROOF]),
    ("AXIS", "Axis Education Loan", "EDUCATION", (9.7, 13.7), (50000, 7500000), (12, 180), 0, [], [D.NATIONAL_ID, D.ADDRESS_PROOF, D.BANK_STATEMENT]),
    ("AXIS", "Loan Against Property", "LAP", (9.5, 12), (1000000, 50000000), (24, 180), 50000, [], [D.NATIONAL_ID, D.TAX_ID, D.BANK_STATEMENT, D.ADDRESS_PROOF]),
    ("FED", "Federal Gold Loan", "GOLD", (8.9, 11), (10000, 2500000), (3, 36), 0, [], [D.NATIONAL_ID]),
    ("FED", "Federal Two-Wheeler Loan", "VEHICLE", (10, 13.5), (30000, 300000), (12, 48), 12000, [], [D.NATIONAL_ID, D.ADDRESS_PROOF]),
]


def png_bytes(label):
    img = Image.new("RGB", (900, 560), (241, 245, 249))
    d = ImageDraw.Draw(img)
    d.rectangle([20, 20, 880, 540], outline=(30, 41, 59), width=4)
    d.rectangle([20, 20, 880, 110], fill=(30, 41, 59))
    d.text((50, 50), "SAMPLE DOCUMENT - DEMO DATA", fill=(255, 255, 255))
    d.text((50, 160), label, fill=(15, 23, 42))
    d.rectangle([50, 230, 260, 470], outline=(100, 116, 139), width=2)
    for i, y in enumerate(range(240, 470, 40)):
        d.line([300, y, 820 - i * 40, y], fill=(148, 163, 184), width=6)
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def pdf_bytes(label):
    text = f"SAMPLE DOCUMENT - {label}".replace("(", "").replace(")", "")
    stream = f"BT /F1 18 Tf 60 760 Td ({text}) Tj ET".encode()
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = []
    for i, o in enumerate(objs, 1):
        offsets.append(out.tell())
        out.write(b"%d 0 obj\n" % i + o + b"\nendobj\n")
    xref = out.tell()
    out.write(b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1))
    for off in offsets:
        out.write(b"%010d 00000 n \n" % off)
    out.write(b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref))
    return out.getvalue()


class Command(BaseCommand):
    help = "Seed demo data: 1 admin, 5 staff, 100 leads, banks, schemes, calls, follow-ups, documents, applications."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Delete existing CRM data first")
        parser.add_argument("--seed", type=int, default=42)
        parser.add_argument("--if-empty", action="store_true", help="Seed only when the database has no leads (safe on every deploy)")

    def handle(self, *args, **opts):
        if not settings.DEBUG and os.getenv("ALLOW_DEMO_SEED", "").lower() != "true":
            raise CommandError("Refusing to seed demo data with DEBUG=False. Set ALLOW_DEMO_SEED=true for a demo deployment.")
        random.seed(opts["seed"])
        if opts["if_empty"] and Lead.objects.exists():
            self.stdout.write("Data already present; skipping demo seed.")
            return
        if opts["reset"]:
            self.reset()
        elif Lead.objects.exists():
            raise CommandError("Data already exists. Use --reset to wipe and reseed.")
        with transaction.atomic():
            self.seed()
        self.stdout.write(self.style.SUCCESS("Demo data ready."))
        self.stdout.write("  Admin: admin@demo.com / (DEMO_ADMIN_PASSWORD, default Admin@12345)")
        self.stdout.write("  Staff: staff@demo.com / (DEMO_STAFF_PASSWORD, default Staff@12345)")

    def reset(self):
        for doc in CustomerDocument.objects.all():
            doc.file.delete(save=False)
        for m in (ActivityLog, LoanStatusHistory, CustomerDocument, FollowUp, CallLog, LoanApplication, LeadAssignment,
                  Lead, LoanScheme, Bank, DailyTarget, Employee):
            m.objects.all().delete()
        User.objects.filter(email__endswith="@demo.com").delete()
        self.stdout.write("Existing data removed.")

    # ---------- helpers ----------
    def at(self, day, hour_from=9, hour_to=18):
        t = time(random.randint(hour_from, hour_to - 1), random.randint(0, 59), random.randint(0, 59))
        return timezone.make_aware(datetime.combine(day, t))

    def seed(self):
        now = timezone.now()
        today = timezone.localdate()
        admin_pw = os.getenv("DEMO_ADMIN_PASSWORD", "Admin@12345")
        staff_pw = os.getenv("DEMO_STAFF_PASSWORD", "Staff@12345")

        admin = User.objects.create_superuser(email="admin@demo.com", password=admin_pw, full_name="Sarah Admin", phone="9846000000")
        employees = []
        for i, (email, name, phone) in enumerate(STAFF, 1):
            u = User.objects.create_user(email=email, password=staff_pw, full_name=name, phone=phone)
            employees.append(Employee.objects.create(
                user=u, employee_code=f"EMP{i:03d}", designation="Senior Telecaller" if i <= 2 else "Telecaller",
                joined_on=today - timedelta(days=random.randint(60, 700)),
            ))
        DailyTarget.objects.create(employee=employees[4], date=today, target_calls=80, set_by=admin, note="Half-day training session")

        banks = {}
        for name, code, branch, contact in BANKS:
            banks[code] = Bank.objects.create(
                name=name, code=code, branch=branch, contact_person=contact,
                contact_phone=f"484{random.randint(2000000, 2999999)}", contact_email=f"loans@{code.lower()}.example.com",
            )
        schemes = []
        for code, name, ltype, rates, amounts, tenure, income, emp_types, docs in SCHEMES:
            schemes.append(LoanScheme.objects.create(
                bank=banks[code], name=name, loan_type=ltype, interest_rate_min=Decimal(str(rates[0])),
                interest_rate_max=Decimal(str(rates[1])), min_amount=amounts[0], max_amount=amounts[1],
                min_tenure_months=tenure[0], max_tenure_months=tenure[1], min_monthly_income=income,
                eligible_employment_types=emp_types, required_documents=sorted(docs),
                description=f"{name} from {banks[code].name}.",
            ))

        # ---- leads ----
        loan_weights = [("PERSONAL", 40), ("HOME", 15), ("VEHICLE", 15), ("BUSINESS", 12), ("EDUCATION", 6), ("GOLD", 6), ("LAP", 6)]
        leads, used = [], set()
        for i in range(100):
            while True:
                phone = f"+91{random.choice('6789')}{random.randint(100000000, 999999999)}"
                if phone not in used:
                    used.add(phone)
                    break
            fn, ln = random.choice(FIRST), random.choice(LAST)
            ltype = random.choices([x for x, _ in loan_weights], [w for _, w in loan_weights])[0]
            emp_type = random.choices(["SALARIED", "SELF_EMPLOYED", "BUSINESS", "PROFESSIONAL"], [60, 15, 15, 10])[0]
            income = random.choice([18000, 25000, 32000, 45000, 60000, 85000, 120000, 200000])
            amount = {"PERSONAL": [100000, 300000, 500000, 800000], "HOME": [2500000, 4000000, 6500000],
                      "VEHICLE": [150000, 600000, 900000], "BUSINESS": [500000, 1500000, 3000000],
                      "EDUCATION": [400000, 1200000], "GOLD": [50000, 150000], "LAP": [2000000, 5000000]}[ltype]
            created = now - timedelta(days=random.randint(0, 20), hours=random.randint(0, 10))
            lead = Lead.objects.create(
                name=f"{fn} {ln}", phone=phone, email=f"{fn.lower()}.{ln.lower()}{i}@example.com",
                address=f"{random.randint(1, 250)}, {random.choice(['MG Road', 'Station Road', 'Temple Street', 'Lake View', 'Park Avenue'])}",
                city=random.choice(CITIES), employment_type=emp_type, employer_name=random.choice(EMPLOYERS),
                monthly_income=income, required_amount=random.choice(amount), loan_type=ltype,
                source=random.choice([s for s, _ in Lead.Source.choices if s != "IMPORT"]), created_by=admin,
            )
            Lead.objects.filter(pk=lead.pk).update(created_at=created)
            lead.created_at = created
            leads.append(lead)

        # ---- assignment: 80 assigned (16 each), 20 unassigned; a few reassignments for history ----
        assigned = leads[:80]
        for idx, lead in enumerate(assigned):
            emp = employees[idx % 5]
            if idx >= 55:  # this morning's distribution: fresh leads nobody has called yet
                at = min(now - timedelta(minutes=30), timezone.make_aware(datetime.combine(today, time(9, 0))))
                at = max(at, lead.created_at + timedelta(minutes=5))
            else:
                at = max(lead.created_at, now - timedelta(days=14)) + timedelta(hours=1)
            if idx % 13 == 0:  # reassigned at some point
                prev = employees[(idx + 1) % 5]
                LeadAssignment.objects.create(lead=lead, employee=prev, assigned_by=admin, method="AUTO", note="Morning distribution")
                LeadAssignment.objects.create(lead=lead, employee=emp, previous_employee=prev, assigned_by=admin,
                                              method="REASSIGN", note="Rebalanced workload")
            else:
                LeadAssignment.objects.create(lead=lead, employee=emp, assigned_by=admin,
                                              method=random.choice(["AUTO", "BULK", "MANUAL"]), note="Morning distribution")
            Lead.objects.filter(pk=lead.pk).update(assigned_to=emp, assigned_at=at, assignment_status="ASSIGNED")
            LeadAssignment.objects.filter(lead=lead).update(created_at=at)
            lead.assigned_to, lead.assigned_at = emp, at

        # ---- calls: history over 14 days + today's activity ----
        statuses = [s for s, _ in CallLog.Status.choices]
        weights = [18, 8, 22, 10, 14, 2, 8, 2]
        worked = assigned[:55]
        lead_state = {}
        for day_offset in range(13, -1, -1):
            day = today - timedelta(days=day_offset)
            if day.weekday() == 6 and day_offset:
                continue
            for emp in employees:
                my = [l for l in worked if l.assigned_to == emp and l.assigned_at.date() <= day]
                if not my:
                    continue
                n = random.randint(8, 18) if day_offset else random.randint(4, 14)
                hour_to = min(18, timezone.localtime(now).hour) if day == today else 18
                if day == today and hour_to <= 9:
                    hour_to = 10
                for _ in range(n):
                    lead = random.choice(my)
                    if lead_state.get(lead.id) in ("WRONG_NUMBER", "NOT_ELIGIBLE", "NOT_INTERESTED"):
                        continue
                    st = random.choices(statuses, weights)[0]
                    called_at = self.at(day, 9, hour_to)
                    if called_at > now:
                        called_at = now - timedelta(minutes=random.randint(5, 90))
                    nfu = None
                    if st in ("CALL_BACK_LATER", "INTERESTED"):
                        nfu = called_at + timedelta(days=random.randint(1, 4), hours=random.randint(0, 3))
                    call = CallLog.objects.create(
                        lead=lead, employee=emp, called_at=called_at, status=st,
                        remarks=random.choice(REMARKS[st]),
                        duration_seconds=0 if st in ("NO_ANSWER", "SWITCHED_OFF") else random.randint(20, 540),
                        next_follow_up_at=nfu,
                    )
                    CallLog.objects.filter(pk=call.pk).update(created_at=called_at)
                    lead_state[lead.id] = st
                    if nfu:
                        done = nfu < now - timedelta(hours=random.randint(0, 30)) and random.random() < 0.6
                        fu = FollowUp.objects.create(
                            lead=lead, employee=emp, call=call, type="CALL", scheduled_at=nfu,
                            notes=call.remarks, created_by=emp.user,
                            status="COMPLETED" if done else "PENDING",
                            completed_at=nfu + timedelta(minutes=20) if done else None,
                            outcome="Spoke to customer, shared scheme details" if done else "",
                        )

        # update denormalised lead fields from calls
        status_map = {"INTERESTED": "INTERESTED", "NOT_INTERESTED": "NOT_INTERESTED", "CALL_BACK_LATER": "FOLLOW_UP",
                      "WRONG_NUMBER": "INVALID", "NOT_ELIGIBLE": "NOT_ELIGIBLE"}
        for lead in assigned:
            calls = list(lead.calls.order_by("called_at"))
            if not calls:
                continue
            last = calls[-1]
            Lead.objects.filter(pk=lead.pk).update(
                call_count=len(calls), last_called_at=last.called_at, last_call_status=last.status,
                status=status_map.get(last.status, "CONTACTED"),
            )
            lead.refresh_from_db()

        # some extra follow-ups (documents / meetings), incl. due today
        for lead in random.sample([l for l in assigned if l.status in ("INTERESTED", "FOLLOW_UP")], k=8):
            sched = self.at(today, 10, 18)
            FollowUp.objects.create(lead=lead, employee=lead.assigned_to, type=random.choice(["DOCUMENT_COLLECTION", "MEETING"]),
                                    scheduled_at=sched, notes="Collect pending KYC documents", created_by=lead.assigned_to.user)

        # ---- applications + documents for interested leads ----
        interested = [l for l in assigned if l.status in ("INTERESTED", "FOLLOW_UP")]
        interested += [l for l in assigned if l.status == "CONTACTED"][: max(0, 16 - len(interested))]
        random.shuffle(interested)
        S = LoanApplication.Status
        paths = [
            [S.DRAFT],
            [S.DRAFT, S.DOCUMENTS_PENDING],
            [S.DRAFT, S.DOCUMENTS_PENDING],
            [S.DRAFT, S.DOCUMENTS_PENDING, S.READY_FOR_SUBMISSION],
            [S.DRAFT, S.DOCUMENTS_PENDING, S.READY_FOR_SUBMISSION, S.SUBMITTED],
            [S.DRAFT, S.DOCUMENTS_PENDING, S.READY_FOR_SUBMISSION, S.SUBMITTED, S.UNDER_REVIEW],
            [S.DRAFT, S.DOCUMENTS_PENDING, S.READY_FOR_SUBMISSION, S.SUBMITTED, S.UNDER_REVIEW],
            [S.DRAFT, S.DOCUMENTS_PENDING, S.READY_FOR_SUBMISSION, S.SUBMITTED, S.UNDER_REVIEW, S.APPROVED],
            [S.DRAFT, S.DOCUMENTS_PENDING, S.READY_FOR_SUBMISSION, S.SUBMITTED, S.UNDER_REVIEW, S.APPROVED, S.DISBURSED],
            [S.DRAFT, S.DOCUMENTS_PENDING, S.READY_FOR_SUBMISSION, S.SUBMITTED, S.UNDER_REVIEW, S.APPROVED, S.DISBURSED],
            [S.DRAFT, S.DOCUMENTS_PENDING, S.READY_FOR_SUBMISSION, S.SUBMITTED, S.UNDER_REVIEW, S.APPROVED, S.DISBURSED, S.CLOSED],
            [S.DRAFT, S.DOCUMENTS_PENDING, S.READY_FOR_SUBMISSION, S.SUBMITTED, S.UNDER_REVIEW, S.REJECTED],
        ]
        doc_files = 0
        for i, lead in enumerate(interested[: len(paths) + 4]):
            path = paths[i % len(paths)]
            if i >= len(paths):
                path = [S.DRAFT, S.DOCUMENTS_PENDING]
            # pick an eligible scheme
            eligible = [s for s in schemes if not s.eligibility_issues(lead) and s.loan_type == lead.loan_type] or \
                       [s for s in schemes if not s.eligibility_issues(lead)]
            if not eligible:
                lead.monthly_income = 90000
                lead.employment_type = "SALARIED"
                lead.save(update_fields=["monthly_income", "employment_type"])
                eligible = [s for s in schemes if not s.eligibility_issues(lead)]
            scheme = random.choice(eligible)
            amount = min(max(lead.required_amount, scheme.min_amount), scheme.max_amount)
            tenure = max(scheme.min_tenure_months, min(scheme.max_tenure_months, 36))
            emp = lead.assigned_to

            reached_ready = S.READY_FOR_SUBMISSION in path
            # documents: all required approved if past READY; otherwise partial / pending / one rejected
            for j, dtype in enumerate(scheme.required_documents):
                if reached_ready:
                    status = "APPROVED"
                else:
                    status = random.choice(["PENDING", "PENDING", "APPROVED", "REJECTED"]) if j < 3 else None
                if status is None:
                    continue
                label = f"{dict(DocumentType.choices)[dtype]} - {lead.name}"
                is_pdf = dtype in ("BANK_STATEMENT", "SALARY_SLIP", "EMPLOYMENT_CERTIFICATE")
                content = pdf_bytes(label) if is_pdf else png_bytes(label)
                ext = "pdf" if is_pdf else "png"
                doc = CustomerDocument(
                    lead=lead, doc_type=dtype, title=dict(DocumentType.choices)[dtype],
                    original_name=f"{dtype.lower()}_{lead.id}.{ext}", content_type="application/pdf" if is_pdf else "image/png",
                    size=len(content), status=status, uploaded_by=emp.user,
                    verified_by=admin if status != "PENDING" else None,
                    verified_at=now - timedelta(days=1) if status != "PENDING" else None,
                    remarks="Image is blurred, please re-upload" if status == "REJECTED" else "",
                )
                doc.file.save(doc.original_name, ContentFile(content), save=True)
                doc_files += 1

            created = now - timedelta(days=len(path) + random.randint(1, 4))
            app = LoanApplication.objects.create(
                lead=lead, scheme=scheme, employee=emp, requested_amount=amount, tenure_months=tenure,
                purpose=random.choice(["Home renovation", "Medical expenses", "Wedding", "Vehicle purchase", "Working capital", "Debt consolidation"]),
                created_by=emp.user, status=path[-1],
            )
            ts = created
            prev = ""
            for step in path:
                h = LoanStatusHistory.objects.create(
                    application=app, from_status=prev, to_status=step,
                    changed_by=admin if step in LoanApplication.ADMIN_ONLY_TARGETS else emp.user,
                    remarks={S.DRAFT: "Application created", S.SUBMITTED: "Submitted with full document set",
                             S.APPROVED: "Sanctioned by bank", S.REJECTED: "Bank rejected: credit score below threshold",
                             S.DISBURSED: "Amount credited to customer account"}.get(step, ""),
                )
                LoanStatusHistory.objects.filter(pk=h.pk).update(created_at=ts)
                prev = step
                ts += timedelta(hours=random.randint(5, 30))
                ts = min(ts, now - timedelta(minutes=30))
            upd = {"created_at": created}
            if S.SUBMITTED in path:
                upd.update(submitted_at=created + timedelta(days=2), bank_reference=f"{scheme.bank.code}/{random.randint(100000, 999999)}")
            if S.APPROVED in path:
                upd.update(approved_amount=amount, interest_rate=scheme.interest_rate_min, decided_at=min(ts, now - timedelta(hours=2)))
            if S.REJECTED in path:
                upd.update(rejection_reason="Credit score below bank threshold", decided_at=ts)
            if S.DISBURSED in path:
                # spread disbursements across recent months for the trend chart
                upd.update(disbursed_amount=amount, disbursed_at=now - timedelta(days=random.choice([1, 2, 6, 12, 20, 34, 48, 75])))
            if S.CLOSED in path:
                upd.update(closed_at=now - timedelta(hours=3))
            LoanApplication.objects.filter(pk=app.pk).update(**upd)
            lead_status = {S.DOCUMENTS_PENDING: "DOCUMENTS_PENDING", S.DISBURSED: "CONVERTED", S.CLOSED: "CONVERTED",
                           S.REJECTED: "INTERESTED"}.get(path[-1], "APPLICATION")
            Lead.objects.filter(pk=lead.pk).update(status=lead_status)
            if path[-1] in (S.DOCUMENTS_PENDING, S.SUBMITTED, S.UNDER_REVIEW):
                FollowUp.objects.create(
                    lead=lead, employee=emp, application=app, type="APPLICATION" if path[-1] != S.DOCUMENTS_PENDING else "DOCUMENT_COLLECTION",
                    scheduled_at=now + timedelta(days=random.randint(0, 3), hours=random.randint(1, 5)),
                    notes="Chase bank for status" if path[-1] != S.DOCUMENTS_PENDING else "Collect remaining documents",
                    created_by=emp.user,
                )

        ActivityLog.objects.create(actor=admin, action="demo_seeded", entity_type="System", description="Demo data generated")
        self.stdout.write(
            f"  {User.objects.count()} users, {Lead.objects.count()} leads, {CallLog.objects.count()} calls, "
            f"{FollowUp.objects.count()} follow-ups, {LoanApplication.objects.count()} applications, {doc_files} documents"
        )
