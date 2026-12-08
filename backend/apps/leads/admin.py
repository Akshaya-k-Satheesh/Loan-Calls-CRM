from django.contrib import admin

from .models import Lead, LeadAssignment


@admin.register(Lead)
class LeadAdmin(admin.ModelAdmin):
    list_display = ("name", "phone", "status", "assignment_status", "assigned_to", "created_at")
    list_filter = ("status", "assignment_status", "loan_type", "source")
    search_fields = ("name", "phone", "email")


admin.site.register(LeadAssignment)
