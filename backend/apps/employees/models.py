from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.core.models import TimeStampedModel


def default_target():
    return settings.DEFAULT_DAILY_CALL_TARGET


class Employee(TimeStampedModel):
    """Call-centre employee profile, one-to-one with a STAFF user."""

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="employee")
    employee_code = models.CharField(max_length=20, unique=True)
    designation = models.CharField(max_length=100, default="Telecaller")
    department = models.CharField(max_length=100, default="Sales")
    daily_target = models.PositiveIntegerField(default=default_target, help_text="Default calls per day")
    joined_on = models.DateField(default=timezone.localdate)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["employee_code"]

    def __str__(self):
        return f"{self.employee_code} - {self.user.full_name}"

    @property
    def name(self):
        return self.user.full_name

    def target_for(self, date=None):
        """Target for a given day: a DailyTarget override if set, otherwise the default."""
        date = date or timezone.localdate()
        override = self.targets.filter(date=date).values_list("target_calls", flat=True).first()
        return override if override is not None else self.daily_target

    @classmethod
    def next_code(cls):
        last = cls.objects.filter(employee_code__startswith="EMP").order_by("-employee_code").first()
        n = int(last.employee_code[3:]) + 1 if last and last.employee_code[3:].isdigit() else 1
        return f"EMP{n:03d}"


class DailyTarget(TimeStampedModel):
    """Per-day override of an employee's call target."""

    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="targets")
    date = models.DateField(db_index=True)
    target_calls = models.PositiveIntegerField()
    set_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    note = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["-date"]
        constraints = [models.UniqueConstraint(fields=["employee", "date"], name="uniq_target_per_employee_day")]

    def __str__(self):
        return f"{self.employee.employee_code} {self.date}: {self.target_calls}"
