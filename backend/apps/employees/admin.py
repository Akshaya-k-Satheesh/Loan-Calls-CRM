from django.contrib import admin

from .models import DailyTarget, Employee

admin.site.register(Employee)
admin.site.register(DailyTarget)
