from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    class Role(models.TextChoices):
        ZONE = "zone", "Zone"
        CLUSTER = "cluster", "Cluster"
        UNIT = "unit", "Unit"

    role = models.CharField(max_length=7, choices=Role.choices)
    REQUIRED_FIELDS = [*AbstractUser.REQUIRED_FIELDS, "role"]

    class Meta:
        verbose_name = "user"
        verbose_name_plural = "users"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(role__in=("zone", "cluster", "unit")),
                name="accounts_user_valid_role",
            ),
        ]
