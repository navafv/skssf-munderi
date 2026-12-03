from django.conf import settings
from django.db import models
from django.db.models.functions import Lower
from django.utils import timezone

from committees.storage import member_photo_storage
from organizations.models import TimestampedRecord


class EventStatus(models.TextChoices):
    DRAFT = "draft", "Draft"
    PUBLISHED = "published", "Published"
    CLOSED = "closed", "Closed"
    CANCELLED = "cancelled", "Cancelled"
    ARCHIVED = "archived", "Archived"


class Event(TimestampedRecord):
    title = models.CharField(max_length=150)
    reference_code = models.SlugField(max_length=40, unique=True)
    summary = models.CharField(max_length=500, blank=True)
    description = models.TextField()
    instructions = models.TextField(blank=True)
    guidelines = models.TextField(blank=True)
    venue = models.CharField(max_length=180, blank=True)
    organizer = models.CharField(max_length=150, blank=True)
    contact = models.CharField(max_length=180, blank=True)
    wing = models.ForeignKey("organizations.Wing", on_delete=models.PROTECT, null=True, blank=True)
    category = models.ForeignKey("activity_config.EventCategory", on_delete=models.PROTECT)
    term = models.ForeignKey("organizations.CommitteeTerm", on_delete=models.PROTECT)
    reporting_period = models.ForeignKey("activity_config.ReportingPeriod", on_delete=models.PROTECT, null=True, blank=True)
    start_at = models.DateTimeField()
    end_at = models.DateTimeField()
    submission_opens_at = models.DateTimeField()
    deadline_at = models.DateTimeField()
    scheduled_at = models.DateTimeField(null=True, blank=True)
    featured = models.BooleanField(default=False)
    references = models.JSONField(default=list, blank=True)
    target_type = models.CharField(max_length=7, default="both")
    target_mode = models.CharField(max_length=8, default="all")
    cluster_ids = models.JSONField(default=list, blank=True)
    unit_ids = models.JSONField(default=list, blank=True)
    scoring_override = models.JSONField(null=True, blank=True)
    submission_override = models.JSONField(null=True, blank=True)
    scoring_snapshot = models.JSONField(null=True, blank=True)
    submission_snapshot = models.JSONField(null=True, blank=True)
    classification_snapshot = models.JSONField(null=True, blank=True)
    publication_timezone = models.CharField(max_length=64, blank=True)
    status = models.CharField(max_length=9, choices=EventStatus.choices, default=EventStatus.DRAFT)
    published_at = models.DateTimeField(null=True, blank=True)
    visible_at = models.DateTimeField(null=True, blank=True)
    duplicated_from = models.ForeignKey("self", on_delete=models.PROTECT, null=True, blank=True, related_name="copies")

    class Meta:
        ordering = ("-start_at", "-pk")
        indexes = [
            models.Index(fields=("status", "visible_at"), name="event_status_visibility_idx"),
            models.Index(fields=("status", "deadline_at"), name="event_status_deadline_idx"),
        ]
        constraints = [
            models.UniqueConstraint(Lower("reference_code"), name="event_reference_ci_unique"),
            models.CheckConstraint(condition=models.Q(status__in=EventStatus.values), name="event_valid_status"),
            models.CheckConstraint(condition=models.Q(target_type__in=("cluster", "unit", "both")), name="event_valid_target"),
            models.CheckConstraint(condition=models.Q(target_mode__in=("all", "selected")), name="event_valid_target_mode"),
            models.CheckConstraint(condition=models.Q(end_at__gte=models.F("start_at")), name="event_date_order"),
            models.CheckConstraint(
                condition=(
                    models.Q(deadline_at__gte=models.F("submission_opens_at"))
                    & models.Q(deadline_at__gte=models.F("end_at"))
                ),
                name="event_submission_date_order",
            ),
            models.CheckConstraint(
                condition=models.Q(scheduled_at__isnull=True) | models.Q(scheduled_at__lte=models.F("submission_opens_at")),
                name="event_schedule_before_open",
            ),
            models.CheckConstraint(
                condition=models.Q(published_at__isnull=True, visible_at__isnull=True)
                | models.Q(published_at__isnull=False, visible_at__gte=models.F("published_at"), visible_at__isnull=False),
                name="event_publication_dates",
            ),
            models.CheckConstraint(
                condition=(models.Q(status__in=("published", "closed"), published_at__isnull=False)
                           | models.Q(status="draft", published_at__isnull=True) | models.Q(status__in=("cancelled", "archived"))),
                name="event_publication_state",
            ),
            models.CheckConstraint(
                condition=models.Q(published_at__isnull=True) | (
                    models.Q(scoring_snapshot__isnull=False, submission_snapshot__isnull=False,
                             classification_snapshot__isnull=False) & ~models.Q(publication_timezone="")
                ),
                name="event_publication_has_snapshots",
            ),
        ]

    def __str__(self):
        return self.title


class EventAssignment(models.Model):
    event = models.ForeignKey(Event, on_delete=models.PROTECT, related_name="assignments")
    cluster = models.ForeignKey("organizations.Cluster", on_delete=models.PROTECT, null=True, blank=True)
    unit = models.ForeignKey("organizations.Unit", on_delete=models.PROTECT, null=True, blank=True)
    organization_name = models.CharField(max_length=150)
    organization_code = models.CharField(max_length=32)
    parent_cluster = models.ForeignKey("organizations.Cluster", null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    parent_cluster_name = models.CharField(max_length=150, blank=True)
    assigned_at = models.DateTimeField(default=timezone.now)
    assigned_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+")
    withdrawn_at = models.DateTimeField(null=True, blank=True)
    withdrawn_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+")
    withdrawal_reason = models.CharField(max_length=500, blank=True)

    class Meta:
        ordering = ("-assigned_at", "-pk")
        constraints = [
            models.CheckConstraint(
                condition=models.Q(cluster__isnull=False, unit__isnull=True) | models.Q(cluster__isnull=True, unit__isnull=False),
                name="event_one_assigned_org",
            ),
            models.UniqueConstraint(
                fields=("event", "cluster"), condition=models.Q(cluster__isnull=False, withdrawn_at__isnull=True),
                name="event_one_live_cluster",
            ),
            models.UniqueConstraint(
                fields=("event", "unit"), condition=models.Q(unit__isnull=False, withdrawn_at__isnull=True),
                name="event_one_live_unit",
            ),
            models.CheckConstraint(
                condition=models.Q(withdrawn_at__isnull=True, withdrawal_reason="")
                | (models.Q(withdrawn_at__isnull=False, withdrawn_at__gte=models.F("assigned_at")) & ~models.Q(withdrawal_reason="")),
                name="event_withdrawal_has_reason",
            ),
        ]


class AssetKind(models.TextChoices):
    COVER = "cover", "Cover"
    IMAGE = "image", "Image"
    DOCUMENT = "document", "PDF document"


class EventAsset(TimestampedRecord):
    event = models.ForeignKey(Event, on_delete=models.PROTECT, related_name="assets")
    kind = models.CharField(max_length=8, choices=AssetKind.choices)
    file = models.FileField(storage=member_photo_storage, upload_to="events/files/")
    thumbnail = models.FileField(storage=member_photo_storage, upload_to="events/thumbnails/", blank=True)
    title = models.CharField(max_length=150, blank=True)
    caption = models.CharField(max_length=500, blank=True)
    display_order = models.PositiveIntegerField(default=0)
    zone_only = models.BooleanField(default=False)
    removed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("display_order", "pk")
        constraints = [
            models.CheckConstraint(condition=models.Q(kind__in=AssetKind.values), name="event_asset_valid_kind"),
            models.CheckConstraint(
                condition=~models.Q(kind="cover", zone_only=True), name="event_cover_available_to_assignees",
            ),
            models.UniqueConstraint(
                fields=("event",), condition=models.Q(kind="cover", removed_at__isnull=True),
                name="event_one_live_cover",
            ),
        ]
