from django.conf import settings
from django.db import models
from django.utils import timezone

from committees.storage import member_photo_storage
from organizations.models import TimestampedRecord


class Notification(models.Model):
    account = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    scope = models.CharField(max_length=32)
    key = models.CharField(max_length=180)
    category = models.CharField(max_length=16)
    priority = models.CharField(max_length=8, default="normal")
    title = models.CharField(max_length=180)
    message = models.CharField(max_length=500)
    resource = models.CharField(max_length=16, blank=True)
    resource_id = models.PositiveBigIntegerField(null=True)
    created_at = models.DateTimeField(default=timezone.now)
    visible_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField(null=True)
    read_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ("-created_at", "-pk")
        constraints = [models.UniqueConstraint(fields=("account", "scope", "key"), name="notification_unique_delivery")]
        indexes = [
            models.Index(fields=("account", "-created_at"), name="notification_account_recent"),
            models.Index(fields=("account", "scope", "visible_at"), condition=models.Q(read_at__isnull=True),
                         name="notice_unread_scope_idx"),
            models.Index(fields=("resource", "resource_id"), name="notification_resource_idx"),
        ]


class Announcement(TimestampedRecord):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PUBLISHED = "published", "Published"
        ARCHIVED = "archived", "Archived"

    title = models.CharField(max_length=150)
    message = models.TextField()
    status = models.CharField(max_length=9, choices=Status.choices, default=Status.DRAFT)
    priority = models.CharField(max_length=8, default="normal")
    featured = models.BooleanField(default=False)
    target_type = models.CharField(max_length=7, default="both")
    target_mode = models.CharField(max_length=8, default="all")
    cluster_ids = models.JSONField(default=list)
    unit_ids = models.JSONField(default=list)
    references = models.JSONField(default=list)
    scheduled_at = models.DateTimeField(null=True)
    expires_at = models.DateTimeField(null=True)
    visible_at = models.DateTimeField(null=True)
    published_at = models.DateTimeField(null=True)
    version = models.PositiveIntegerField(default=1)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)

    class Meta:
        ordering = ("-featured", "-created_at", "-pk")
        constraints = [
            models.CheckConstraint(condition=models.Q(status="draft", visible_at__isnull=True, published_at__isnull=True) |
                                   models.Q(status__in=("published", "archived"), published_at__isnull=False,
                                            visible_at__isnull=False, visible_at__gte=models.F("published_at")), name="announcement_publication_state"),
        ]


class AnnouncementRecipient(models.Model):
    announcement = models.ForeignKey(Announcement, on_delete=models.PROTECT, related_name="recipients")
    cluster = models.ForeignKey("organizations.Cluster", on_delete=models.PROTECT, null=True)
    unit = models.ForeignKey("organizations.Unit", on_delete=models.PROTECT, null=True)
    name = models.CharField(max_length=150)
    code = models.CharField(max_length=32)
    parent_cluster_name = models.CharField(max_length=150, blank=True)

    class Meta:
        ordering = ("name", "pk")
        constraints = [
            models.CheckConstraint(condition=models.Q(cluster__isnull=False, unit__isnull=True) |
                                   models.Q(cluster__isnull=True, unit__isnull=False), name="announcement_one_org"),
            models.UniqueConstraint(fields=("announcement", "cluster"), name="announcement_unique_cluster"),
            models.UniqueConstraint(fields=("announcement", "unit"), name="announcement_unique_unit"),
        ]


class AnnouncementAsset(models.Model):
    announcement = models.ForeignKey(Announcement, on_delete=models.PROTECT, related_name="assets")
    kind = models.CharField(max_length=8)
    title = models.CharField(max_length=120, blank=True)
    file = models.FileField(storage=member_photo_storage, upload_to="announcements/")
    thumbnail = models.FileField(storage=member_photo_storage, upload_to="announcements/", blank=True)

    class Meta:
        ordering = ("pk",)
        constraints = [
            models.UniqueConstraint(fields=("announcement",), condition=models.Q(kind="cover"), name="announcement_one_cover"),
        ]


class ReminderRule(models.Model):
    kind = models.CharField(max_length=16, primary_key=True)
    enabled = models.BooleanField(default=True)
    offsets = models.JSONField(default=list)
