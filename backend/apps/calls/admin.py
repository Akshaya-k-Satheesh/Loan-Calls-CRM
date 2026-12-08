from django.contrib import admin

from .models import CallLog, FollowUp

admin.site.register(CallLog)
admin.site.register(FollowUp)
