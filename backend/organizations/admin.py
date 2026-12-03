from django import forms
from django.contrib import admin
from django.core.exceptions import PermissionDenied
from django.db import transaction
from rest_framework.exceptions import APIException

from accounts.account_views import locked_zone_actor
from accounts.security import audit

from .models import Cluster, CommitteeTerm, CommitteeTermStatus, OrganizationStatus, Unit, Wing, Zone, ZoneSettings
from .logos import clean_logo
from .services import audit_organization, revoke_organization_sessions


class CurrentLogo:
    def __init__(self, url):
        self.url = url

    def __str__(self):
        return "Current logo"


class PortalLogoInput(forms.ClearableFileInput):
    current_url = None

    def get_context(self, name, value, attrs):
        visible = CurrentLogo(self.current_url) if self.current_url else None
        return super().get_context(name, visible, attrs)


class OrganizationForm(forms.ModelForm):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if "logo" in self.fields:
            widget = self.fields["logo"].widget = PortalLogoInput()
            if self.instance.pk and self.instance.logo:
                kind = self.instance._meta.model_name
                if kind == "zone":
                    widget.current_url = "/api/branding/logo/"
                elif kind == "wing":
                    widget.current_url = f"/api/activity-config/wing-logos/{self.instance.pk}/"
                else:
                    widget.current_url = f"/api/organizations/{kind}s/{self.instance.pk}/logo/"

    def clean_logo(self):
        logo = self.cleaned_data.get("logo")
        return clean_logo(logo) if "logo" in self.changed_data and logo else logo

    def clean_cluster(self):
        cluster = self.cleaned_data["cluster"]
        if cluster.status != OrganizationStatus.ACTIVE:
            raise forms.ValidationError("Select an active Cluster.")
        return cluster


class ZoneLockedAdmin(admin.ModelAdmin):
    @transaction.atomic
    def changeform_view(self, request, object_id=None, form_url="", extra_context=None):
        if request.method == "POST" and self.has_module_permission(request):
            try:
                request.user = locked_zone_actor(request.user)
            except APIException as error:
                raise PermissionDenied from error
        return super().changeform_view(request, object_id, form_url, extra_context)


class OrganizationAdmin(ZoneLockedAdmin):
    form = OrganizationForm
    list_display = ("name", "code", "status")
    list_filter = ("status",)
    search_fields = ("name", "code", "contact_name", "contact_email")
    readonly_fields = ("created_at", "updated_at")

    def get_readonly_fields(self, request, obj=None):
        if self.model is Zone:
            return (*self.readonly_fields, "status") if obj else self.readonly_fields
        parent = ("cluster",) if self.model is Unit and obj else ()
        return (*self.readonly_fields, "status", *parent)

    def has_delete_permission(self, request, obj=None):
        return False

    def save_model(self, request, obj, form, change):
        previous = None
        if change and "status" in form.changed_data:
            previous = self.model.objects.get(pk=obj.pk).status
        super().save_model(request, obj, form, change)
        if previous and previous != obj.status:
            event = {"active": "activated", "suspended": "suspended", "archived": "archived"}[obj.status]
            if previous == OrganizationStatus.ARCHIVED:
                event = "restored"
            if obj.status != OrganizationStatus.ACTIVE:
                revoke_organization_sessions(obj)
            audit_organization(request.user, obj, event, from_status=previous, to_status=obj.status)
        audit_organization(request.user, obj, "updated" if change else "created", fields=list(form.changed_data))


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


class WingAdminForm(OrganizationForm):
    def clean_code(self):
        code = self.cleaned_data["code"]
        if (not self.instance.pk or self.instance.code != code) and Wing.objects.filter(
            code__iexact=code
        ).exclude(pk=self.instance.pk).exists():
            raise forms.ValidationError("This code is already in use.")
        return code


@admin.register(Wing)
class WingAdmin(ZoneLockedAdmin):
    form = WingAdminForm
    list_display = ("name", "code", "display_order", "is_active")
    list_filter = ("is_active", "is_archived")
    search_fields = ("name", "code")
    readonly_fields = ("created_at", "updated_at", "is_archived")

    def has_change_permission(self, request, obj=None):
        return (obj is None or not obj.is_archived) and super().has_change_permission(request, obj)

    def has_delete_permission(self, request, obj=None):
        return False

    def save_model(self, request, obj, form, change):
        previous = Wing.objects.get(pk=obj.pk).status if change and "is_active" in form.changed_data else None
        super().save_model(request, obj, form, change)
        audit("activity_config.updated" if change else "activity_config.created", actor=request.user,
              subject_type="wing", subject_id=obj.pk, subject_label=obj.name,
              details={"fields": list(form.changed_data)})
        if previous and previous != obj.status:
            audit("activity_config.status_changed", actor=request.user, subject_type="wing",
                  subject_id=obj.pk, subject_label=obj.name,
                  details={"from_status": previous, "to_status": obj.status})


@admin.register(CommitteeTerm)
class CommitteeTermAdmin(ZoneLockedAdmin):
    list_display = ("name", "start_date", "end_date", "status")
    list_filter = ("status",)
    search_fields = ("name",)
    readonly_fields = ("created_at", "updated_at")

    def get_readonly_fields(self, request, obj=None):
        fields = (*self.readonly_fields, "status")
        if obj and obj.status != CommitteeTermStatus.DRAFT:
            return (*fields, "name", "description", "start_date", "end_date")
        return fields

    def has_delete_permission(self, request, obj=None):
        return False

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        if form.changed_data:
            audit("committee.term_updated" if change else "committee.term_created", actor=request.user,
                  subject_type="committeeterm", subject_id=obj.pk, subject_label=obj.name,
                  details={"fields": list(form.changed_data)})


@admin.register(ZoneSettings)
class ZoneSettingsAdmin(ZoneLockedAdmin):
    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        audit("zone.settings_updated", actor=request.user, subject_type="zone", subject_id=obj.zone_id,
              subject_label=obj.zone.name, details={"fields": list(form.changed_data)})

    list_display = ("portal_title", "zone", "timezone")
    list_select_related = ("zone",)
    search_fields = ("portal_title", "zone__name", "zone__code")
    autocomplete_fields = ("zone",)
    readonly_fields = ("created_at", "updated_at")
