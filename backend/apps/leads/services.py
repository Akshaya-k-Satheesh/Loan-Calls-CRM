"""Lead assignment and distribution. All writes are transactional and leave an audit trail."""
import heapq
import uuid

from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.core.audit import log_activity
from apps.employees.models import Employee

from .models import Lead, LeadAssignment

OPEN_LEAD_STATUSES_EXCLUDED = [Lead.Status.CONVERTED, Lead.Status.LOST, Lead.Status.INVALID, Lead.Status.NOT_ELIGIBLE, Lead.Status.NOT_INTERESTED]


def _active_employees(employee_ids=None):
    qs = Employee.objects.filter(is_active=True, user__is_active=True).select_related("user")
    if employee_ids:
        qs = qs.filter(id__in=employee_ids)
        if qs.count() != len(set(employee_ids)):
            raise ValidationError({"employee_ids": "One or more employees are inactive or do not exist."})
    return list(qs)


def _apply(leads, employee, actor, method, note, batch_id, now):
    """Point each lead at `employee` (or None) and append history rows. Leads must be locked."""
    history, changed = [], []
    for lead in leads:
        prev = lead.assigned_to_id
        if prev == (employee.id if employee else None):
            continue
        m = method
        if employee is None:
            m = LeadAssignment.Method.UNASSIGN
        elif prev and method in (LeadAssignment.Method.MANUAL, LeadAssignment.Method.BULK):
            m = LeadAssignment.Method.REASSIGN
        lead.assigned_to = employee
        lead.assigned_at = now if employee else None
        lead.assignment_status = Lead.AssignmentStatus.ASSIGNED if employee else Lead.AssignmentStatus.UNASSIGNED
        changed.append(lead)
        history.append(LeadAssignment(
            lead=lead, employee=employee, previous_employee_id=prev, assigned_by=actor,
            method=m, note=note, batch_id=batch_id,
        ))
    Lead.objects.bulk_update(changed, ["assigned_to", "assigned_at", "assignment_status", "updated_at"])
    LeadAssignment.objects.bulk_create(history)
    return len(changed)


def _lock_leads(lead_ids):
    leads = list(Lead.objects.select_for_update().filter(id__in=lead_ids).order_by("id"))
    if len(leads) != len(set(lead_ids)):
        raise ValidationError({"lead_ids": "One or more leads do not exist."})
    return leads


@transaction.atomic
def assign_leads(lead_ids, employee_id, actor, note="", method=LeadAssignment.Method.MANUAL):
    if not lead_ids:
        raise ValidationError({"lead_ids": "Select at least one lead."})
    employee = _active_employees([employee_id])[0]
    leads = _lock_leads(lead_ids)
    now = timezone.now()
    for lead in leads:
        lead.updated_at = now
    batch = uuid.uuid4()
    n = _apply(leads, employee, actor, method, note, batch, now)
    log_activity(actor, "leads_assigned", ("Lead", ""), f"Assigned {n} lead(s) to {employee.name}",
                 employee_id=employee.id, count=n, batch_id=str(batch))
    return {"assigned": n, "skipped": len(leads) - n, "employee": employee.name, "batch_id": str(batch)}


@transaction.atomic
def unassign_leads(lead_ids, actor, note=""):
    leads = _lock_leads(lead_ids)
    now = timezone.now()
    for lead in leads:
        lead.updated_at = now
    n = _apply(leads, None, actor, LeadAssignment.Method.UNASSIGN, note, uuid.uuid4(), now)
    if n:
        log_activity(actor, "leads_unassigned", ("Lead", ""), f"Unassigned {n} lead(s)", count=n)
    return {"unassigned": n}


@transaction.atomic
def auto_distribute(actor, lead_ids=None, employee_ids=None, limit=None, strategy="balanced", per_employee=None, note=""):
    """
    Distribute leads across active employees.

    strategy="balanced": each lead goes to the employee with the lowest current open workload,
        so lighter-loaded employees catch up first.
    strategy="equal": the batch is split round-robin so each employee gets the same share.
    per_employee caps how many leads from this batch any one employee receives.
    """
    employees = _active_employees(employee_ids)
    if not employees:
        raise ValidationError({"employee_ids": "No active employees available for distribution."})

    if lead_ids:
        leads = _lock_leads(lead_ids)
    else:
        qs = Lead.objects.select_for_update().filter(assigned_to__isnull=True).exclude(
            status__in=OPEN_LEAD_STATUSES_EXCLUDED
        ).order_by("created_at", "id")
        leads = list(qs[:limit] if limit else qs)
    leads = [lead for lead in leads if lead.assigned_to_id is None] if not lead_ids else leads
    if not leads:
        raise ValidationError({"lead_ids": "There are no unassigned leads to distribute."})

    loads = dict(
        Lead.objects.filter(assigned_to__in=employees)
        .exclude(status__in=OPEN_LEAD_STATUSES_EXCLUDED)
        .values_list("assigned_to").annotate(c=Count("id"))
    )
    received = {e.id: 0 for e in employees}
    by_id = {e.id: e for e in employees}
    plan = {e.id: [] for e in employees}

    if strategy == "equal":
        heap = [(0, e.employee_code, e.id) for e in employees]
    else:
        heap = [(loads.get(e.id, 0), e.employee_code, e.id) for e in employees]
    heapq.heapify(heap)
    leftover = []
    for lead in leads:
        placed = False
        while heap:
            load, code, eid = heapq.heappop(heap)
            if per_employee and received[eid] >= per_employee:
                continue  # this employee is full; drop from heap
            plan[eid].append(lead)
            received[eid] += 1
            heapq.heappush(heap, (load + 1, code, eid))
            placed = True
            break
        if not placed:
            leftover.append(lead)

    now = timezone.now()
    batch = uuid.uuid4()
    summary = []
    total = 0
    for eid, batch_leads in plan.items():
        for lead in batch_leads:
            lead.updated_at = now
        n = _apply(batch_leads, by_id[eid], actor, LeadAssignment.Method.AUTO, note or f"Auto-distribution ({strategy})", batch, now)
        total += n
        summary.append({"employee_id": eid, "employee": by_id[eid].name, "assigned": n})
    log_activity(actor, "leads_auto_distributed", ("Lead", ""), f"Auto-distributed {total} lead(s) across {len(employees)} employees",
                 strategy=strategy, batch_id=str(batch))
    return {"assigned": total, "not_assigned": len(leftover), "batch_id": str(batch),
            "distribution": sorted(summary, key=lambda x: -x["assigned"])}


def allocation_summary():
    """Employee-wise allocation snapshot for the distribution screen."""
    today = timezone.localdate()
    rows = (
        Employee.objects.filter(is_active=True).select_related("user")
        .annotate(
            total_leads=Count("leads", distinct=True),
            open_leads=Count("leads", filter=~Q(leads__status__in=OPEN_LEAD_STATUSES_EXCLUDED), distinct=True),
            new_leads=Count("leads", filter=Q(leads__status=Lead.Status.NEW), distinct=True),
            assigned_today=Count("leads", filter=Q(leads__assigned_at__date=today), distinct=True),
            calls_today=Count("calls", filter=Q(calls__called_at__date=today, calls__is_valid=True), distinct=True),
        )
        .order_by("employee_code")
    )
    return [
        {
            "employee_id": e.id, "employee_code": e.employee_code, "name": e.name, "target_today": e.target_for(today),
            "total_leads": e.total_leads, "open_leads": e.open_leads, "new_leads": e.new_leads,
            "assigned_today": e.assigned_today, "calls_today": e.calls_today,
        }
        for e in rows
    ]
