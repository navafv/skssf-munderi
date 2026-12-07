from django.contrib.auth.models import AbstractUser
from django.core.exceptions import ValidationError
from django.db import models
from django.utils.crypto import salted_hmac

from organizations.models import Cluster, OrganizationStatus, Unit


def organization_access_issue(organization):
    active = OrganizationStatus.ACTIVE
    if organization is None or organization.status != active:
        return "The organization must be active."
    if isinstance(organization, Unit):
        if organization.cluster.status != active:
            return "The Unit’s parent Cluster must be active."
        if organization.cluster.zone.status != active:
            return "The parent Zone must be active."
    if isinstance(organization, Cluster) and organization.zone.status != active:
        return "The parent Zone must be active."
    return ""


class User(AbstractUser):
    class Role(models.TextChoices):
        ZONE = "zone", "Zone"
        CLUSTER = "cluster", "Cluster"
        UNIT = "unit", "Unit"

    role = models.CharField(max_length=7, choices=Role.choices)
    zone = models.ForeignKey(
        "organizations.Zone", on_delete=models.PROTECT, null=True, blank=True, related_name="accounts"
    )
    cluster = models.ForeignKey(
        "organizations.Cluster", on_delete=models.PROTECT, null=True, blank=True, related_name="accounts"
    )
    unit = models.ForeignKey(
        "organizations.Unit", on_delete=models.PROTECT, null=True, blank=True, related_name="accounts"
    )
    must_change_password = models.BooleanField(default=False)
    session_version = models.PositiveBigIntegerField(default=0)
    # Django's createsuperuser command provisions the Zone-side admin operator.
    REQUIRED_FIELDS = [*AbstractUser.REQUIRED_FIELDS, "role", "zone"]

    class Meta:
        verbose_name = "user"
        verbose_name_plural = "users"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(role__in=("zone", "cluster", "unit")),
                name="accounts_user_valid_role",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(role="zone", zone__isnull=False, cluster__isnull=True, unit__isnull=True)
                    | models.Q(role="cluster", zone__isnull=True, cluster__isnull=False, unit__isnull=True)
                    | models.Q(role="unit", zone__isnull=True, cluster__isnull=True, unit__isnull=False)
                ),
                name="accounts_user_role_organization",
            ),
            models.CheckConstraint(
                condition=models.Q(role="zone") | models.Q(is_staff=False, is_superuser=False),
                name="accounts_user_zone_admin_only",
                violation_error_message="Django admin privileges can only be assigned to Zone accounts.",
            ),
        ]

    def clean(self):
        super().clean()
        if self.role not in self.Role.values:
            return
        errors = {}
        for field in self.Role.values:
            assigned = getattr(self, f"{field}_id") is not None
            if self.role == field and not assigned:
                errors[field] = "Select the organization for this role."
            elif self.role != field and assigned:
                errors[field] = "Clear this organization because it does not match the selected role."
        if errors:
            raise ValidationError(errors)

    @property
    def organization(self):
        return getattr(self, self.role, None)

    @property
    def has_django_privileges(self):
        return self.is_staff or self.is_superuser

    def has_active_organization(self):
        return not organization_access_issue(self.organization)

    def _get_session_auth_hash(self, secret=None):
        return salted_hmac(
            "accounts.User.session",
            f"{self.password}:{self.session_version}",
            secret=secret,
            algorithm="sha256",
        ).hexdigest()


class AuditEvent(models.Model):
    subject_type = models.CharField(max_length=16, blank=True)
    subject_id = models.PositiveBigIntegerField(null=True, blank=True)
    subject_label = models.CharField(max_length=180, blank=True)
    details = models.JSONField(default=dict, blank=True)
    event = models.CharField(max_length=32)
    actor = models.ForeignKey(User, null=True, on_delete=models.SET_NULL, related_name="+")
    target = models.ForeignKey(User, null=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ("-created_at", "-pk")
        indexes = [
            models.Index(fields=("subject_type", "subject_id", "-created_at"), name="audit_subject_created_idx"),
            models.Index(fields=("event", "-created_at"), name="audit_event_time_idx"),
        ]


class LoginAttempt(models.Model):
    key = models.CharField(max_length=64, primary_key=True)
    window = models.DateTimeField(db_index=True)
    count = models.PositiveIntegerField(default=0)
