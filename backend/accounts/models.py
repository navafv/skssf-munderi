from django.contrib.auth.models import AbstractUser
from django.core.exceptions import ValidationError
from django.db import models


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
