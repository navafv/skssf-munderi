from django.core.exceptions import ValidationError
from django.core.validators import FileExtensionValidator
from django.db import models

from .date_integrity import add_conflict, check_event_and_activity_dates, date_conflicts
from .validators import validate_brand_color, validate_timezone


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
    code = models.SlugField(max_length=32, unique=True)
    address = models.TextField(blank=True)
    contact_name = models.CharField(max_length=150, blank=True)
    contact_email = models.EmailField(blank=True)
    contact_phone = models.CharField(max_length=32, blank=True)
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
    description = models.TextField(blank=True)
    logo = models.FileField(
        upload_to="organizations/zone/",
        blank=True,
        validators=[FileExtensionValidator(["png", "jpg", "jpeg", "webp"])],
    )

    class Meta(Organization.Meta):
        constraints = [
            *Organization.Meta.constraints,
            models.CheckConstraint(
                condition=models.Q(singleton=True),
                name="zone_singleton_is_true",
            ),
        ]


class Cluster(Organization):
    description = models.TextField(blank=True)
    logo = models.FileField(upload_to="organizations/cluster/", blank=True)
    zone = models.ForeignKey(Zone, on_delete=models.PROTECT, related_name="clusters")


class Unit(Organization):
    description = models.TextField(blank=True)
    logo = models.FileField(upload_to="organizations/unit/", blank=True)
    cluster = models.ForeignKey(Cluster, on_delete=models.PROTECT, related_name="units")


class Wing(TimestampedRecord):
    name = models.CharField(max_length=150)
    code = models.SlugField(max_length=32, unique=True)
    description = models.TextField(blank=True)
    display_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)
    is_archived = models.BooleanField(default=False)
    logo = models.FileField(upload_to="organizations/wings/", blank=True)
    color = models.CharField(max_length=7, blank=True, validators=[validate_brand_color])

    class Meta:
        ordering = ("display_order", "name", "pk")
        constraints = [models.CheckConstraint(
            condition=models.Q(is_archived=False) | models.Q(is_active=False),
            name="wing_archived_not_active",
        )]

    @property
    def status(self):
        return "archived" if self.is_archived else "active" if self.is_active else "inactive"

    def __str__(self):
        return self.name


class CommitteeTermStatus(models.TextChoices):
    DRAFT = "draft", "Draft"
    ACTIVE = "active", "Active"
    CLOSED = "closed", "Closed"
    ARCHIVED = "archived", "Archived"


class CommitteeTerm(TimestampedRecord):
    description = models.TextField(blank=True)
    name = models.CharField(max_length=150)
    start_date = models.DateField()
    end_date = models.DateField()
    status = models.CharField(
        max_length=8, choices=CommitteeTermStatus.choices, default=CommitteeTermStatus.DRAFT
    )

    class Meta:
        ordering = ("-start_date", "-pk")
        constraints = [
            models.CheckConstraint(
                condition=models.Q(status__in=CommitteeTermStatus.values),
                name="committee_term_valid_status",
            ),
            models.CheckConstraint(
                condition=models.Q(end_date__gte=models.F("start_date")),
                name="committee_term_valid_dates",
                violation_error_message="The end date must be on or after the start date.",
            ),
            models.UniqueConstraint(
                fields=("status",),
                condition=models.Q(status=CommitteeTermStatus.ACTIVE),
                name="committee_term_single_active",
                violation_error_message="Only one committee term can be active at a time.",
            ),
        ]

    def __str__(self):
        return self.name

    def clean(self):
        super().clean()
        if not (self.pk and self.start_date and self.end_date):
            return
        start, end = self.start_date, self.end_date
        errors = {}
        add_conflict(errors, date_conflicts(self.reporting_periods, start, end, "start_date", "end_date"),
                     "linked reporting period dates")
        add_conflict(errors, date_conflicts(self.members, start, end, "joined_on"), "recorded member joining dates")
        if not CommitteeTerm.objects.filter(pk=self.pk, start_date=start, end_date=end).exists():
            check_event_and_activity_dates(errors, start, end, self.event_set.all(), self.activity_set.all())
        if errors:
            raise ValidationError(errors)


class ZoneSettings(TimestampedRecord):
    zone = models.OneToOneField(Zone, on_delete=models.PROTECT, related_name="settings")
    portal_title = models.CharField(max_length=180, default="SKSSF Munderi Zone Management Portal")
    portal_description = models.TextField(blank=True)
    brand_color = models.CharField(max_length=7, default="#146447", validators=[validate_brand_color])
    timezone = models.CharField(max_length=64, default="Asia/Kolkata", validators=[validate_timezone])

    class Meta:
        verbose_name_plural = "zone settings"

    def __str__(self):
        return f"Settings for {self.zone}"
