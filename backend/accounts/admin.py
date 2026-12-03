from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.contrib.auth.models import Group

from .models import User

# Portal roles are provisioned explicitly. Group editing would add a second privilege path.
admin.site.unregister(Group)


@admin.register(User)
class AccountAdmin(UserAdmin):
    list_display = ("username", "email", "role", "organization", "is_active", "is_staff")
    list_filter = ("role", "is_active", "is_staff")
    list_select_related = ("zone", "cluster", "unit")
    autocomplete_fields = ("zone", "cluster", "unit")
    organization_fields = ("Organization", {"fields": ("role", "zone", "cluster", "unit")})
    fieldsets = UserAdmin.fieldsets + (organization_fields,)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.display(description="Organization")
    def organization(self, user):
        return getattr(user, user.role)
