from django.contrib import admin

from .models import Cluster, ReportingYear, Unit, Wing, Zone


class OrganizationReadAdmin(admin.ModelAdmin):
    """Use the portal for writes so lifecycle locks and audit always apply."""
    search_fields = ("name",)

    def has_view_permission(self, request, obj=None):
        user = request.user
        return (user.is_active and user.is_staff and user.role == "zone"
                and not user.must_change_password and user.has_active_organization())

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


admin.site.register([Zone, Cluster, Unit, Wing, ReportingYear], OrganizationReadAdmin)
