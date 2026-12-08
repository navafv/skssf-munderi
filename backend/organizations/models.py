from uuid import uuid4

from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import DateRangeField, RangeOperators
from django.db import models

from .validators import validate_timezone


def organization_code():
    return uuid4().hex


class TimestampedRecord(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class OrganizationStatus(models.TextChoices):
    ACTIVE = "active", "Active"
    SUSPENDED = "suspended", "Suspended"
    ARCHIVED = "archived", "Archived"


class Organization(TimestampedRecord):
    name = models.CharField(max_length=150)
    code = models.SlugField(max_length=32, unique=True, default=organization_code)
    status = models.CharField(
        max_length=9, choices=OrganizationStatus.choices, default=OrganizationStatus.ACTIVE
    )

    class Meta:
        abstract = True
        ordering = ("name", "pk")
        constraints = [
            models.CheckConstraint(
                condition=models.Q(status__in=OrganizationStatus.values),
                name="%(class)s_valid_status",
            ),
        ]

    def __str__(self):
        return f"{self.name} ({self.code})"


class Zone(Organization):
    singleton = models.BooleanField(default=True, unique=True, editable=False)
    timezone = models.CharField(max_length=64, default="Asia/Kolkata", validators=[validate_timezone])

    class Meta(Organization.Meta):
        constraints = [
            *Organization.Meta.constraints,
            models.CheckConstraint(
                condition=models.Q(singleton=True),
                name="zone_singleton_is_true",
            ),
        ]


class Cluster(Organization):
    zone = models.ForeignKey(Zone, on_delete=models.PROTECT, related_name="clusters")


class Unit(Organization):
    cluster = models.ForeignKey(Cluster, on_delete=models.PROTECT, related_name="units")


class WingStatus(models.TextChoices):
    ACTIVE = "active", "Active"
    INACTIVE = "inactive", "Inactive"
    ARCHIVED = "archived", "Archived"


class Wing(TimestampedRecord):
    name = models.CharField(max_length=150)
    display_order = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=8, choices=WingStatus.choices, default=WingStatus.ACTIVE)

    class Meta:
        ordering = ("display_order", "name", "pk")
        constraints = [models.CheckConstraint(
            condition=models.Q(status__in=WingStatus.values),
            name="wing_valid_status",
        )]

    @property
    def is_active(self):
        return self.status == WingStatus.ACTIVE

    def __str__(self):
        return self.name


class ReportingYear(models.Model):
    name = models.CharField(max_length=150, unique=True)
    start_date = models.DateField()
    end_date = models.DateField()

    class Meta:
        ordering = ("-start_date", "pk")
        indexes = [models.Index(fields=("start_date", "end_date"), name="reporting_year_bounds")]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(end_date__gte=models.F("start_date")),
                name="reporting_year_valid_dates",
            ),
            ExclusionConstraint(
                name="reporting_year_disjoint",
                expressions=[(models.Func("start_date", "end_date", models.Value("[]"),
                                          function="DATERANGE", output_field=DateRangeField()),
                              RangeOperators.OVERLAPS)],
            ),
        ]

    def __str__(self):
        return self.name
