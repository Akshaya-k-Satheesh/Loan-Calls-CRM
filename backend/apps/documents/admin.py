from django.contrib import admin

from .models import CustomerDocument


@admin.register(CustomerDocument)
class CustomerDocumentAdmin(admin.ModelAdmin):
    list_display = ("lead", "doc_type", "status", "uploaded_by", "created_at")
    list_filter = ("status", "doc_type")
