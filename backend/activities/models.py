from django.db import models

from activity_config.models import ActivityType
from committees.storage import member_photo_storage
from organizations.models import TimestampedRecord


class SubmissionStatus(models.TextChoices):
    DRAFT = "draft", "Draft"
    SUBMITTED = "submitted", "Submitted"
    UNDER_REVIEW = "under_review", "Under Review"
    CORRECTION_REQUESTED = "correction_requested", "Correction Requested"
    RESUBMITTED = "resubmitted", "Resubmitted"
    APPROVED = "approved", "Approved"
    REJECTED = "rejected", "Rejected"


FINAL_STATUSES = tuple(value for value in SubmissionStatus.values if value != SubmissionStatus.DRAFT)
PENDING_REVIEW = (SubmissionStatus.SUBMITTED, SubmissionStatus.UNDER_REVIEW, SubmissionStatus.RESUBMITTED)


class Activity(TimestampedRecord):
    reference_code = models.CharField(max_length=40, unique=True, editable=False)
    activity_type = models.CharField(max_length=11, choices=ActivityType.choices)
    status = models.CharField(max_length=20, choices=SubmissionStatus.choices, default=SubmissionStatus.DRAFT)
    current_revision = models.OneToOneField("reviews.SubmissionRevision", on_delete=models.PROTECT, null=True, related_name="+")
    version = models.PositiveIntegerField(default=1)
    cluster = models.ForeignKey("organizations.Cluster", on_delete=models.PROTECT, null=True, blank=True, related_name="activities")
    unit = models.ForeignKey("organizations.Unit", on_delete=models.PROTECT, null=True, blank=True, related_name="activities")
    parent_cluster = models.ForeignKey("organizations.Cluster", on_delete=models.PROTECT, null=True, blank=True, related_name="+")
    event = models.ForeignKey("zone_events.Event", on_delete=models.PROTECT, null=True, blank=True)
    assignment = models.OneToOneField("zone_events.EventAssignment", on_delete=models.PROTECT, null=True, blank=True)
    title = models.CharField(max_length=150, blank=True)
    summary = models.CharField(max_length=500, blank=True)
    report = models.TextField(blank=True)
    wing = models.ForeignKey("organizations.Wing", on_delete=models.PROTECT, null=True, blank=True)
    category = models.ForeignKey("activity_config.EventCategory", on_delete=models.PROTECT, null=True, blank=True)
    term = models.ForeignKey("organizations.CommitteeTerm", on_delete=models.PROTECT, null=True, blank=True)
    reporting_period = models.ForeignKey("activity_config.ReportingPeriod", on_delete=models.PROTECT, null=True, blank=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    venue = models.CharField(max_length=180, blank=True)
    participant_count = models.PositiveIntegerField(null=True, blank=True)
    organizer = models.CharField(max_length=150, blank=True)
    contact = models.CharField(max_length=180, blank=True)
    references = models.JSONField(default=list, blank=True)
    scoring_snapshot = models.JSONField(null=True, blank=True)
    submission_snapshot = models.JSONField(null=True, blank=True)
    classification_snapshot = models.JSONField(null=True, blank=True)
    submitted_at = models.DateTimeField(null=True, blank=True)
    submitted_deadline_at = models.DateTimeField(null=True, blank=True)
    is_late = models.BooleanField(default=False)

    class Meta:
        ordering = ("-updated_at", "-pk")
        indexes = [
            models.Index(fields=("status", "-submitted_at"), name="activity_submitted_idx"),
            models.Index(fields=("cluster", "status", "-updated_at"), name="activity_cluster_status_idx"),
            models.Index(fields=("unit", "status", "-updated_at"), name="activity_unit_status_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(status="draft", current_revision__isnull=True) |
                (~models.Q(status="draft") & models.Q(current_revision__isnull=False)), name="activity_current_revision",
            ),
            models.CheckConstraint(
                condition=models.Q(cluster__isnull=False, unit__isnull=True) | models.Q(cluster__isnull=True, unit__isnull=False),
                name="activity_one_owner",
            ),
            models.CheckConstraint(
                condition=models.Q(activity_type="assigned", event__isnull=False, assignment__isnull=False) |
                models.Q(activity_type="independent", event__isnull=True, assignment__isnull=True),
                name="activity_event_matches_type",
            ),
            models.UniqueConstraint(
                fields=("event", "cluster"), condition=models.Q(event__isnull=False, cluster__isnull=False),
                name="activity_one_per_event_cluster",
            ),
            models.UniqueConstraint(
                fields=("event", "unit"), condition=models.Q(event__isnull=False, unit__isnull=False),
                name="activity_one_per_event_unit",
            ),
            models.CheckConstraint(
                condition=models.Q(start_date__isnull=True) | models.Q(end_date__isnull=True) | models.Q(end_date__gte=models.F("start_date")),
                name="activity_valid_dates",
            ),
            models.CheckConstraint(
                condition=models.Q(status="draft", submitted_at__isnull=True, is_late=False) |
                models.Q(status__in=FINAL_STATUSES, submitted_at__isnull=False, scoring_snapshot__isnull=False,
                         submission_snapshot__isnull=False, classification_snapshot__isnull=False, category__isnull=False, term__isnull=False),
                name="activity_final_snapshots",
            ),
            models.CheckConstraint(
                condition=models.Q(status="draft", submitted_deadline_at__isnull=True) |
                models.Q(status__in=FINAL_STATUSES, activity_type="independent", submitted_deadline_at__isnull=True, is_late=False) |
                models.Q(status__in=FINAL_STATUSES, activity_type="assigned", submitted_deadline_at__isnull=False),
                name="activity_final_deadline",
            ),
        ]


class MediaKind(models.TextChoices):
    PHOTO = "photo", "Photo"
    DOCUMENT = "document", "PDF document"


class ActivityMedia(TimestampedRecord):
    activity = models.ForeignKey(Activity, on_delete=models.CASCADE, related_name="media")
    kind = models.CharField(max_length=8, choices=MediaKind.choices)
    file = models.FileField(storage=member_photo_storage, upload_to="activities/files/")
    thumbnail = models.FileField(storage=member_photo_storage, upload_to="activities/thumbnails/", blank=True)
    title = models.CharField(max_length=150, blank=True)
    caption = models.CharField(max_length=500, blank=True)
    display_order = models.PositiveIntegerField(default=0)
    is_cover = models.BooleanField(default=False)
    original_size = models.PositiveIntegerField()

    class Meta:
        ordering = ("display_order", "pk")
        constraints = [
            models.CheckConstraint(condition=models.Q(kind="photo") | models.Q(kind="document", is_cover=False), name="activity_media_kind"),
            models.UniqueConstraint(fields=("activity",), condition=models.Q(is_cover=True), name="activity_one_cover"),
            models.CheckConstraint(condition=models.Q(original_size__gt=0), name="activity_media_positive_size"),
        ]
