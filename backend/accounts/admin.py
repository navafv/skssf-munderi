from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User


@admin.register(User)
class AccountAdmin(UserAdmin):
    list_display = ("username", "email", "role", "organization", "is_active", "is_staff")
    list_filter = ("role", "is_active", "is_staff")
    list_select_related = ("zone", "cluster", "unit")
    autocomplete_fields = ("zone", "cluster", "unit")
    organization_fields = ("Organization", {"fields": ("role", "zone", "cluster", "unit")})
    fieldsets = UserAdmin.fieldsets + (organization_fields,)
    add_fieldsets = UserAdmin.add_fieldsets + (organization_fields,)

    @admin.display(description="Organization")
    def organization(self, user):
        return getattr(user, user.role)
