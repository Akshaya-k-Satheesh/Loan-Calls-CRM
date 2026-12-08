# LoanDesk — Loan Sales & Call Centre CRM

A full-stack CRM for a loan intermediary: the admin distributes leads every morning, telecallers work a
100-call daily target, interested customers' documents are collected and verified, and loan applications
are tracked through the bank until disbursal.

| | |
|---|---|
| **Admin portal** | `/admin` |
| **Mobile admin portal** | `/admin-mobile` (the complete admin portal in an app-style mobile layout) |
| **Staff / call-centre portal** | `/staff` |
| **API docs (Swagger)** | `<api>/api/docs/` · ReDoc at `<api>/api/redoc/` · schema at `<api>/api/schema/` |

### Demo credentials (development / demo data only)

| Role | Email | Password |
|---|---|---|
| Admin | `admin@demo.com` | `Admin@12345` |
| Staff | `staff@demo.com` | `Staff@12345` |

Four more staff accounts (`rahul.k@`, `meera.n@`, `faisal.m@`, `divya.p@demo.com`) use the staff password.
These accounts are created only by the `seed_demo` command. Passwords can be overridden with
`DEMO_ADMIN_PASSWORD` / `DEMO_STAFF_PASSWORD`, and the command refuses to run with `DEBUG=false`
unless `ALLOW_DEMO_SEED=true`.

---

## Technology stack

**Backend:** Python 3.11+, Django 5.2 LTS, Django REST Framework, PostgreSQL, SimpleJWT (rotating refresh tokens + blacklist),
django-filter, django-cors-headers, drf-spectacular (OpenAPI), OpenPyXL (Excel import/export), Pillow (image validation/downscaling),
python-dotenv, WhiteNoise, Gunicorn.

**Frontend:** React 19 + TypeScript + Vite, Tailwind CSS v4, shadcn/ui (Radix), Lucide icons, React Router 7,
TanStack Query, Axios (auto token refresh), React Hook Form + Zod, Recharts, Sonner, Vitest + Testing Library.

## Features

### Admin portal
- **Dashboard:** live KPIs from the database, including total, assigned and unassigned leads, employees, calls today vs target, interested customers, follow-ups pending and overdue, documents pending, loans processing, approved and disbursed. Charts cover daily call activity, employee performance against target, the lead conversion funnel, application status and monthly disbursement. A recent-activity feed is included.
- **Leads:** CRUD, search, filters (status, loan type, assignment, employee, source), sorting, pagination, bulk CSV/XLSX import with dry-run validation and a per-row duplicate/error report, an import template, filtered Excel export and bulk actions. Duplicates are detected on the normalised phone number.
- **Lead distribution:** manual, bulk and automatic assignment.
  - *Balanced* auto-distribution gives each lead to the least-loaded employee first.
  - *Equal* auto-distribution splits the batch round-robin.
  - Both strategies support an optional per-employee cap.
  - The screen also shows employee-wise allocation, unassigned leads, reassignment and an immutable assignment history.
- **Employees:** CRUD, activation/deactivation (this also blocks login), password reset (which forces a change at next login), a default daily target plus per-day overrides, team-wide target updates, and a per-employee performance page.
- **Call management:** all calls with outcome summary chips, date-range and employee filters, and CSV export. Admins can *void* a bogus or duplicate call; it stays in the history but stops counting.
- **Follow-ups:** today, overdue, upcoming and completed buckets. Follow-ups can be completed, cancelled or rescheduled.
- **Documents:** in-app preview of images and PDFs, download, approve, and reject with remarks.
- **Banks and loan schemes:** CRUD. Each scheme carries bank, loan type, rate range, amount and tenure limits, minimum income, eligible employment types, required documents and a processing fee.
- **Loan applications:** a full lifecycle stepper with role-aware "next step" actions, status history (who, when, remarks) and a required-documents checklist.
- **Reports:** daily, weekly and monthly summaries plus employee-wise performance, with date filters, charts, tables and CSV export.

### Staff portal
- **Dashboard:** target progress ring (target, completed, remaining), interested and not-interested counts today, follow-ups due or overdue, active applications, an "Up next" list (assigned customers not called today), upcoming follow-ups, a 7-day chart and recent calls.
- **My Leads:** only the leads assigned to the user. Includes search, filters, a "not called today" view and one-tap call logging.
- **Customer 360:** customer details, loan requirement, call timeline, follow-ups, document checklist and uploads, loan applications.
- **Call logging:** all 8 outcomes, duration, remarks and next follow-up (with quick picks). "Call Back Later" requires a callback time.
- **Follow-ups, documents (upload, plus camera capture on phones), loan applications (create from eligible schemes, advance to Submitted / Under Review), My Performance.**

### Mobile admin UI (`/admin-mobile`)
The same admin pages and APIs are rendered inside an app-style shell. It has a top app bar with back navigation, a bottom tab bar (Dashboard, Leads, Loans, Documents) and a **More** sheet that opens every other module. Tables become tappable cards and filters collapse behind a toggle. On a desktop browser the shell is shown in a phone-sized frame so it can be tested without a device. No business logic is duplicated: a `PortalContext` tells shared pages which shell they are in.

## Business rules (enforced on the backend)

1. **Assignment status is explicit:** `Lead.assignment_status` is kept in sync with `assigned_to`, and a database `CHECK` constraint makes inconsistency impossible.
2. **Staff isolation:** every staff queryset is scoped to `lead.assigned_to = me`. Requests for another employee's customer return 404 and writes return 403, regardless of the UI.
3. **Permanent call history:** calls have no update/delete endpoints. Admins can only void them.
4. **No double counting:**
   - The client sends an idempotency key (`client_ref`) with each call, and a replay returns the original record.
   - As a second guard, an identical outcome on the same lead within 60 seconds is treated as a duplicate.
5. **Performance counts only valid calls** (`is_valid=True`) against the day's target (a per-day override, otherwise the employee default; 100 by default).
6. **Follow-ups are an independent model** (with type, owner, optional application and source call).
7. **Documents need admin verification:**
   - Rejection requires remarks.
   - Files are served only through an authenticated endpoint, never as public media.
   - Uploads are checked by extension, size and content (PDF magic bytes, Pillow image verification), and oversized photos are downscaled.
8. **Loan lifecycle state machine:** Draft → Documents Pending → Ready for Submission → Submitted to Bank → Under Review → Approved/Rejected → Disbursed → Closed.
   - Invalid jumps are rejected.
   - *Ready for Submission* requires every scheme-required document to be approved. Approving the last missing document auto-advances waiting applications.
   - Applications must fit the scheme's eligibility rules (income, employment type, amount, tenure).
   - Only one active application is allowed per customer per scheme.
9. **Only admins approve, reject, disburse or close.** Approval needs a rate within the scheme range, disbursal cannot exceed the sanctioned amount, and rejection needs a reason.
10. **Reassignment preserves history:** `LeadAssignment` rows are append-only, with previous owner, new owner, method, actor, note and batch id.
11. **Audit:**
    - `ActivityLog` records every significant action.
    - `LoanStatusHistory` records every status change.
    - Bulk assignment, distribution and status changes run inside `transaction.atomic` with row locks (`select_for_update`).
12. **Dashboard numbers are computed from the database.** Nothing is hard-coded.

## Database design

`accounts.User` (email login, role ADMIN/STAFF) · `employees.Employee` (1:1 user, code, default target, active) ·
`employees.DailyTarget` (per-day override, unique per employee/day) · `leads.Lead` (indexed on status, assignment, owner) ·
`leads.LeadAssignment` (history) · `calls.CallLog` (indexed by employee/time and lead/time, unique `client_ref`) · `calls.FollowUp` ·
`documents.CustomerDocument` · `loans.Bank` · `loans.LoanScheme` (check constraints on min ≤ max for amount, rate and tenure) ·
`loans.LoanApplication` · `loans.LoanStatusHistory` · `core.ActivityLog`.

## API overview (`/api/v1/`)

| Area | Endpoints |
|---|---|
| Auth | `auth/login/`, `auth/refresh/`, `auth/logout/`, `auth/me/`, `auth/change-password/` |
| Employees | `employees/` CRUD, `{id}/activate/`, `{id}/deactivate/`, `{id}/reset-password/`, `{id}/targets/`, `{id}/performance/`, `bulk-target/` |
| Leads | `leads/` CRUD + search/filter/pagination, `import/`, `template/`, `export/`, `bulk-delete/`, `stats/`, `{id}/assignments/` |
| Distribution | `assignments/` (history), `assign/`, `unassign/`, `auto-distribute/`, `summary/` |
| Calls | `calls/` list/create, `{id}/invalidate/`, `summary/` |
| Follow-ups | `followups/` CRUD, `{id}/complete/`, `{id}/cancel/`, `counts/` |
| Documents | `documents/` list/upload/delete, `{id}/download/`, `{id}/verify/`, `counts/`, `checklist/` |
| Banks / schemes | `banks/`, `loan-schemes/` CRUD, `loan-schemes/eligible/?lead=` |
| Applications | `loan-applications/` list/create/update, `{id}/transition/`, `{id}/history/`, `counts/` |
| Dashboard | `dashboard/admin/`, `dashboard/staff/` |
| Reports | `reports/summary/?period=daily\|weekly\|monthly`, `reports/employees/`, `reports/calls/`, `reports/my-performance/` (add `export=csv`) |
| Audit | `activity/` |

Errors use one envelope: `{"message": "...", "code": "...", "errors": {"field": ["..."]}}` with proper HTTP status codes.

---

## Local setup

**Prerequisites:** Python 3.11+, Node 20+, PostgreSQL 14+.

```bash
# 1. Database
createdb loancrm

# 2. Backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # adjust DATABASE_URL if needed
python manage.py migrate
python manage.py seed_demo      # demo users, 100 leads, banks, schemes, calls, follow-ups, documents, applications
python manage.py runserver      # http://127.0.0.1:8000  (Swagger: /api/docs/)

# 3. Frontend (new terminal)
cd frontend
npm install
cp .env.example .env            # VITE_API_URL=http://127.0.0.1:8000
npm run dev                     # http://localhost:5173
```

Reset the demo data at any time with `python manage.py seed_demo --reset`.

### Windows PowerShell setup

From the repository root, create the database in pgAdmin or with PostgreSQL's command-line tools (adjust the versioned path if needed), then set up the backend:

```powershell
# Database (adjust the PostgreSQL version if needed)
& 'C:\Program Files\PostgreSQL\17\bin\createdb.exe' -U postgres loancrm

# Backend
Set-Location backend
py -3.11 -m venv .venv-win
& .\.venv-win\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
& .\.venv-win\Scripts\python.exe manage.py migrate
& .\.venv-win\Scripts\python.exe manage.py seed_demo
& .\.venv-win\Scripts\python.exe manage.py runserver
```

From the repository root in a new terminal, start the frontend:

```powershell
Set-Location frontend
npm install
Copy-Item .env.example .env
npm run dev
```

### Tests

```bash
cd backend && python manage.py test apps     # 65 tests: models, auth, permissions, assignment, calls, loans, documents, reports
cd frontend && npm test                      # 16 tests: form validation, route protection, API errors, mobile rendering, states
```

## Deployment

- **Backend → Render.** `render.yaml` defines the web service, PostgreSQL and a persistent disk for documents. `backend/build.sh` installs dependencies, runs collectstatic and migrate, and seeds the demo data once when `ALLOW_DEMO_SEED=true`. Set `CORS_ALLOWED_ORIGINS` to the Vercel URL. The same `build.sh`/`Procfile` also works on Railway or a VPS (Gunicorn behind Nginx).
- **Frontend → Vercel.** Set the project root to `frontend` and set `VITE_API_URL` to the API URL. `vercel.json` contains the SPA rewrites, so `/admin-mobile` and the other deep links work.
- **Media:** documents are written to `MEDIA_ROOT` (a persistent disk on Render). They are always streamed through the authenticated `documents/{id}/download/` endpoint.

## Project structure

```
backend/
  config/            settings, urls (versioned /api/v1 + Swagger)
  apps/core/         base model, ActivityLog, permissions, pagination, error handler, seed_demo command
  apps/accounts/     custom user + JWT auth endpoints
  apps/employees/    Employee, DailyTarget, performance service
  apps/leads/        Lead, LeadAssignment, distribution service, import/export
  apps/calls/        CallLog, FollowUp, call logging service
  apps/loans/        Bank, LoanScheme, LoanApplication, LoanStatusHistory, workflow service
  apps/documents/    CustomerDocument, upload validation, verification
  apps/dashboard/    admin & staff dashboard aggregates
  apps/reports/      period / employee / call reports + CSV
frontend/src/
  components/ui      shadcn/ui primitives
  components/common  DataTable (table↔cards), KPI cards, badges, filters, dialogs, states
  components/charts  chart kit (validated colour-blind-safe palette)
  layouts/           AppShell (admin/staff), MobileAdminLayout
  features/          leads, calls, follow-ups, documents, loans, employees dialogs
  pages/             admin/, staff/, shared/ (pages used by admin, mobile admin and staff)
  services/          axios client (token refresh), typed endpoints
  context/ hooks/ routes/ types/ utils/
```

## Notes and assumptions
- **Valid completed calls:** every logged outcome, including No Answer and Busy, counts as a call attempt toward the daily target, because the target measures dialling effort. Conversion is reported separately (Interested ÷ calls). Admins can void erroneous entries.
- **Admin role:** admins oversee and do not log calls themselves. Call logging requires an employee profile.
- **Deletion:** leads, employees, banks and schemes that have history cannot be deleted, to protect the audit trail. Deactivate them, or mark leads as Lost, instead.
- **Timezone:** the default is `Asia/Kolkata` (`TIME_ZONE`), so "today" follows the business day.
