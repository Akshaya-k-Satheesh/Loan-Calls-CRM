"""CSV/XLSX lead import and XLSX export."""
import csv
import io
from decimal import Decimal, InvalidOperation

from django.core.validators import validate_email
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill

from .models import EmploymentType, Lead, LoanType, normalize_phone

MAX_ROWS = 5000

# canonical field -> accepted header spellings
HEADER_ALIASES = {
    "name": ["name", "customer name", "full name", "customer"],
    "phone": ["phone", "mobile", "phone number", "mobile number", "contact", "contact number"],
    "email": ["email", "email address", "e-mail"],
    "address": ["address"],
    "city": ["city"],
    "employment_type": ["employment type", "employment", "employment_type"],
    "employer_name": ["employer", "employer name", "company"],
    "monthly_income": ["monthly income", "income", "monthly_income", "salary"],
    "required_amount": ["required loan amount", "loan amount", "required amount", "required_amount", "amount"],
    "loan_type": ["loan type", "loan_type", "product"],
    "source": ["lead source", "source", "lead_source"],
    "notes": ["notes", "remarks", "comments"],
}
TEMPLATE_HEADERS = ["Name", "Phone", "Email", "Address", "City", "Employment Type", "Monthly Income",
                    "Required Loan Amount", "Loan Type", "Lead Source", "Notes"]


def _choice(value, choices, default):
    """Match a free-text value against TextChoices by value or label."""
    v = str(value or "").strip()
    if not v:
        return default
    key = v.upper().replace("-", "_").replace(" ", "_")
    for val, label in choices.choices:
        if key == val or v.lower() == label.lower() or key.startswith(val):
            return val
    return None


def _decimal(value):
    if value in (None, ""):
        return Decimal("0")
    try:
        d = Decimal(str(value).replace(",", "").strip())
    except InvalidOperation:
        return None
    return d if d >= 0 else None


def _read_rows(upload):
    name = upload.name.lower()
    if name.endswith(".csv"):
        text = upload.read().decode("utf-8-sig", errors="replace")
        reader = csv.reader(io.StringIO(text))
        rows = list(reader)
    elif name.endswith((".xlsx", ".xlsm")):
        wb = load_workbook(upload, read_only=True, data_only=True)
        ws = wb.active
        rows = [[("" if c is None else c) for c in r] for r in ws.iter_rows(values_only=True)]
    else:
        raise ValueError("Unsupported file type. Upload a .csv or .xlsx file.")
    rows = [r for r in rows if any(str(c).strip() for c in r)]
    if not rows:
        raise ValueError("The file is empty.")
    return rows


def _map_headers(header_row):
    mapping = {}
    for idx, raw in enumerate(header_row):
        h = str(raw or "").strip().lower()
        for field, aliases in HEADER_ALIASES.items():
            if h in aliases and field not in mapping:
                mapping[field] = idx
    missing = [f for f in ("name", "phone") if f not in mapping]
    if missing:
        raise ValueError(f"Missing required column(s): {', '.join(missing)}. Download the template for the expected format.")
    return mapping


def parse_and_import(upload, actor, dry_run=False):
    """Validate each row, skip duplicates (within the file and against the DB), bulk create the rest."""
    rows = _read_rows(upload)
    mapping = _map_headers(rows[0])
    data_rows = rows[1:]
    if len(data_rows) > MAX_ROWS:
        raise ValueError(f"Too many rows ({len(data_rows)}). The limit is {MAX_ROWS} per file.")

    def cell(row, field):
        idx = mapping.get(field)
        return row[idx] if idx is not None and idx < len(row) else ""

    errors, duplicates, to_create, seen = [], [], [], set()
    phones_in_file = {normalize_phone(str(cell(r, "phone"))) for r in data_rows}
    existing = set(Lead.objects.filter(phone__in=phones_in_file).values_list("phone", flat=True))

    for i, row in enumerate(data_rows, start=2):  # row 1 is the header
        row_errors = []
        name = str(cell(row, "name")).strip()
        raw_phone = cell(row, "phone")
        if isinstance(raw_phone, float):
            raw_phone = f"{raw_phone:.0f}"
        phone = normalize_phone(str(raw_phone))
        email = str(cell(row, "email") or "").strip().lower()
        if not name:
            row_errors.append("Name is required")
        digits = phone.lstrip("+")
        if not (7 <= len(digits) <= 15):
            row_errors.append("Phone must contain 7–15 digits")
        if email:
            try:
                validate_email(email)
            except DjangoValidationError:
                row_errors.append("Invalid email")
        income = _decimal(cell(row, "monthly_income"))
        amount = _decimal(cell(row, "required_amount"))
        if income is None:
            row_errors.append("Invalid monthly income")
        if amount is None:
            row_errors.append("Invalid loan amount")
        emp_type = _choice(cell(row, "employment_type"), EmploymentType, EmploymentType.SALARIED)
        loan_type = _choice(cell(row, "loan_type"), LoanType, LoanType.PERSONAL)
        source = _choice(cell(row, "source"), Lead.Source, Lead.Source.IMPORT)
        if emp_type is None:
            row_errors.append(f"Unknown employment type '{cell(row, 'employment_type')}'")
        if loan_type is None:
            row_errors.append(f"Unknown loan type '{cell(row, 'loan_type')}'")
        if source is None:
            source = Lead.Source.OTHER

        if row_errors:
            errors.append({"row": i, "name": name, "phone": phone, "errors": row_errors})
            continue
        if phone in existing:
            duplicates.append({"row": i, "name": name, "phone": phone, "reason": "Phone already exists in CRM"})
            continue
        if phone in seen:
            duplicates.append({"row": i, "name": name, "phone": phone, "reason": "Duplicate phone within file"})
            continue
        seen.add(phone)
        to_create.append(Lead(
            name=name[:150], phone=phone, email=email, address=str(cell(row, "address") or "").strip(),
            city=str(cell(row, "city") or "").strip()[:80], employment_type=emp_type,
            employer_name=str(cell(row, "employer_name") or "").strip()[:150],
            monthly_income=income, required_amount=amount, loan_type=loan_type, source=source,
            notes=str(cell(row, "notes") or "").strip(), created_by=actor,
        ))

    created_ids = []
    if not dry_run and to_create:
        with transaction.atomic():
            created = Lead.objects.bulk_create(to_create, batch_size=500)
            created_ids = [lead.id for lead in created]
    return {
        "total_rows": len(data_rows),
        "created": 0 if dry_run else len(to_create),
        "valid": len(to_create),
        "duplicates": duplicates,
        "errors": errors,
        "created_ids": created_ids,
        "dry_run": dry_run,
    }


def _styled_workbook(headers):
    wb = Workbook()
    ws = wb.active
    ws.append(headers)
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="1E293B")
    return wb, ws


def build_template():
    wb, ws = _styled_workbook(TEMPLATE_HEADERS)
    ws.append(["Ravi Kumar", "+919812345670", "ravi@example.com", "12 MG Road", "Kochi", "Salaried", 65000,
               500000, "Personal Loan", "Website", "Prefers evening calls"])
    for col, w in zip("ABCDEFGHIJK", (22, 18, 26, 30, 14, 18, 16, 22, 22, 14, 28)):
        ws.column_dimensions[col].width = w
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def export_leads(queryset):
    headers = ["ID", "Name", "Phone", "Email", "Address", "City", "Employment Type", "Monthly Income",
               "Required Loan Amount", "Loan Type", "Lead Source", "Status", "Assignment", "Assigned To",
               "Assigned At", "Calls", "Last Call Status", "Last Called At", "Created At"]
    wb, ws = _styled_workbook(headers)
    for lead in queryset.select_related("assigned_to__user").iterator(chunk_size=1000):
        ws.append([
            lead.id, lead.name, lead.phone, lead.email, lead.address, lead.city, lead.get_employment_type_display(),
            float(lead.monthly_income), float(lead.required_amount), lead.get_loan_type_display(),
            lead.get_source_display(), lead.get_status_display(), lead.get_assignment_status_display(),
            lead.assigned_to.name if lead.assigned_to else "",
            lead.assigned_at.strftime("%Y-%m-%d %H:%M") if lead.assigned_at else "",
            lead.call_count, lead.last_call_status,
            lead.last_called_at.strftime("%Y-%m-%d %H:%M") if lead.last_called_at else "",
            lead.created_at.strftime("%Y-%m-%d %H:%M"),
        ])
    for i, w in enumerate((8, 22, 16, 26, 30, 14, 16, 14, 18, 20, 14, 18, 12, 20, 18, 8, 16, 18, 18)):
        ws.column_dimensions[ws.cell(row=1, column=i + 1).column_letter].width = w
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
