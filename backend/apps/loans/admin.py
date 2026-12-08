from django.contrib import admin

from .models import Bank, LoanApplication, LoanScheme, LoanStatusHistory


class HistoryInline(admin.TabularInline):
    model = LoanStatusHistory
    extra = 0
    readonly_fields = ("from_status", "to_status", "changed_by", "remarks", "created_at")


@admin.register(LoanApplication)
class LoanApplicationAdmin(admin.ModelAdmin):
    list_display = ("application_no", "lead", "bank", "scheme", "status", "requested_amount", "created_at")
    list_filter = ("status", "bank")
    inlines = [HistoryInline]


admin.site.register(Bank)
admin.site.register(LoanScheme)
