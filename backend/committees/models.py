from django.db import models
from django.db.models.functions import Lower

from organizations.models import TimestampedRecord

from .storage import member_photo_storage


class Designation(TimestampedRecord):
    name = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    display_order = models.PositiveIntegerField(default=0)
    for_zone = models.BooleanField(default=True)
    for_cluster = models.BooleanField(default=True)
    for_unit = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)
    single_holder = models.BooleanField(default=False)

    class Meta:
        ordering = ("display_order", "name", "pk")
        constraints = [
            models.UniqueConstraint(Lower("name"), name="committee_designation_unique_name"),
            models.CheckConstraint(
                condition=models.Q(for_zone=True) | models.Q(for_cluster=True) | models.Q(for_unit=True),
                name="committee_designation_has_scope",
            ),
        ]

    @property
    def holder_limit_locked(self):
        if hasattr(self, "_holder_limit_locked"):
            return self._holder_limit_locked
        return bool(self.pk and self.appointments.exists())

    def __str__(self):
        return self.name


class MemberStatus(models.TextChoices):
    ACTIVE = "active", "Active"
    INACTIVE = "inactive", "Inactive"
    ARCHIVED = "archived", "Archived"


class CommitteeMember(TimestampedRecord):
    term = models.ForeignKey("organizations.CommitteeTerm", on_delete=models.PROTECT, related_name="members")
    zone = models.ForeignKey("organizations.Zone", on_delete=models.PROTECT, null=True, blank=True)
    cluster = models.ForeignKey("organizations.Cluster", on_delete=models.PROTECT, null=True, blank=True)
    unit = models.ForeignKey("organizations.Unit", on_delete=models.PROTECT, null=True, blank=True)
    copied_from = models.ForeignKey("self", on_delete=models.PROTECT, null=True, blank=True, related_name="copies")
    full_name = models.CharField(max_length=150)
    mobile = models.CharField(max_length=16)
    whatsapp = models.CharField(max_length=16, blank=True)
    email = models.EmailField(blank=True)
    address = models.TextField(blank=True)
    photo = models.FileField(storage=member_photo_storage, upload_to="committee/", blank=True)
    joined_on = models.DateField()
    status = models.CharField(max_length=8, choices=MemberStatus.choices, default=MemberStatus.ACTIVE)

    class Meta:
        ordering = ("full_name", "pk")
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(zone__isnull=False, cluster__isnull=True, unit__isnull=True)
                    | models.Q(zone__isnull=True, cluster__isnull=False, unit__isnull=True)
                    | models.Q(zone__isnull=True, cluster__isnull=True, unit__isnull=False)
                ),
                name="committee_member_exactly_one_org",
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=MemberStatus.values), name="committee_member_valid_status",
            ),
            models.UniqueConstraint(fields=("term", "zone", "mobile"), name="committee_member_unique_zone"),
            models.UniqueConstraint(fields=("term", "cluster", "mobile"), name="committee_member_unique_cluster"),
            models.UniqueConstraint(fields=("term", "unit", "mobile"), name="committee_member_unique_unit"),
        ]

    @property
    def organization_kind(self):
        if self.zone_id:
            return "zone"
        return "cluster" if self.cluster_id else "unit"

    @property
    def organization(self):
        return getattr(self, self.organization_kind)


class Appointment(TimestampedRecord):
    member = models.ForeignKey(CommitteeMember, on_delete=models.PROTECT, related_name="appointments")
    designation = models.ForeignKey(Designation, on_delete=models.PROTECT, related_name="appointments")
    wing = models.ForeignKey("organizations.Wing", on_delete=models.PROTECT, null=True, blank=True)
    designation_label = models.CharField(max_length=150)
    wing_label = models.CharField(max_length=150, blank=True)
    is_primary = models.BooleanField(default=False)
    ended_at = models.DateTimeField(null=True, blank=True)
    exclusive_slot = models.CharField(max_length=100, unique=True, null=True, blank=True)

    class Meta:
        ordering = ("-is_primary", "designation__display_order", "pk")
        constraints = [
            models.UniqueConstraint(
                fields=("member", "designation"), condition=models.Q(ended_at__isnull=True),
                name="committee_unique_live_designation",
            ),
            models.UniqueConstraint(
                fields=("member",), condition=models.Q(ended_at__isnull=True, is_primary=True),
                name="committee_unique_live_primary",
            ),
            models.CheckConstraint(
                condition=models.Q(ended_at__isnull=True) | models.Q(exclusive_slot__isnull=True),
                name="committee_ended_releases_slot",
            ),
        ]
