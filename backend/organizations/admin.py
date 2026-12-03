from django.contrib import admin
from django.db.models import F, Q

from accounts.models import User

from .models import Cluster, CommitteeTerm, OrganizationStatus, Unit, Wing, Zone, ZoneSettings


class OrganizationAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "status")
    list_filter = ("status",)
    search_fields = ("name", "code", "contact_name", "contact_email")
    readonly_fields = ("created_at", "updated_at")

    def save_model(self, request, obj, form, change):
        revoke = False
        if change and "status" in form.changed_data:
            # The admin change form runs in a transaction. Share the Zone lock with account mutations.
            Zone.objects.select_for_update().get(singleton=True)
            previous = self.model.objects.get(pk=obj.pk).status
            revoke = previous == OrganizationStatus.ACTIVE and obj.status != OrganizationStatus.ACTIVE
        super().save_model(request, obj, form, change)
        if revoke:
            users = User.objects.all()
            if isinstance(obj, Cluster):
                users = users.filter(Q(cluster=obj) | Q(unit__cluster=obj))
            elif isinstance(obj, Unit):
                users = users.filter(unit=obj)
            users.update(session_version=F("session_version") + 1)


@admin.register(Zone)
class ZoneAdmin(OrganizationAdmin):
    def has_add_permission(self, request):
        return super().has_add_permission(request) and not Zone.objects.exists()


@admin.register(Cluster)
class ClusterAdmin(OrganizationAdmin):
    list_display = ("name", "code", "zone", "status")
    list_select_related = ("zone",)
    autocomplete_fields = ("zone",)


@admin.register(Unit)
class UnitAdmin(OrganizationAdmin):
    list_display = ("name", "code", "cluster", "status")
    list_select_related = ("cluster",)
    list_filter = ("status", "cluster")
    search_fields = (*OrganizationAdmin.search_fields, "cluster__name", "cluster__code")
    autocomplete_fields = ("cluster",)


@admin.register(Wing)
class WingAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "display_order", "is_active")
    list_filter = ("is_active",)
    search_fields = ("name", "code")
    readonly_fields = ("created_at", "updated_at")


@admin.register(CommitteeTerm)
class CommitteeTermAdmin(admin.ModelAdmin):
    list_display = ("name", "start_date", "end_date", "status")
    list_filter = ("status",)
    search_fields = ("name",)
    readonly_fields = ("created_at", "updated_at")


@admin.register(ZoneSettings)
class ZoneSettingsAdmin(admin.ModelAdmin):
    list_display = ("portal_title", "zone", "timezone")
    list_select_related = ("zone",)
    search_fields = ("portal_title", "zone__name", "zone__code")
    autocomplete_fields = ("zone",)
    readonly_fields = ("created_at", "updated_at")
