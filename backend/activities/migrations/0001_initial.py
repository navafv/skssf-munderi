import committees.storage
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True
    dependencies = [("zone_events", "0001_initial")]

    operations = [
        migrations.CreateModel(
            name="Activity",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("reference_code", models.CharField(max_length=40, unique=True, editable=False)),
                ("activity_type", models.CharField(max_length=11, choices=[("assigned", "Assigned event"), ("independent", "Independent activity")])),
                ("status", models.CharField(max_length=9, choices=[("draft", "Draft"), ("submitted", "Submitted")], default="draft")),
                ("version", models.PositiveIntegerField(default=1)),
                ("cluster", models.ForeignKey("organizations.Cluster", on_delete=django.db.models.deletion.PROTECT, null=True, blank=True, related_name="activities")),
                ("unit", models.ForeignKey("organizations.Unit", on_delete=django.db.models.deletion.PROTECT, null=True, blank=True, related_name="activities")),
                ("parent_cluster", models.ForeignKey("organizations.Cluster", on_delete=django.db.models.deletion.PROTECT, null=True, blank=True, related_name="+")),
                ("event", models.ForeignKey("zone_events.Event", on_delete=django.db.models.deletion.PROTECT, null=True, blank=True)),
                ("assignment", models.OneToOneField("zone_events.EventAssignment", on_delete=django.db.models.deletion.PROTECT, null=True, blank=True)),
                ("title", models.CharField(max_length=150, blank=True)),
                ("summary", models.CharField(max_length=500, blank=True)),
                ("report", models.TextField(blank=True)),
                ("wing", models.ForeignKey("organizations.Wing", on_delete=django.db.models.deletion.PROTECT, null=True, blank=True)),
                ("category", models.ForeignKey("activity_config.EventCategory", on_delete=django.db.models.deletion.PROTECT, null=True, blank=True)),
                ("term", models.ForeignKey("organizations.CommitteeTerm", on_delete=django.db.models.deletion.PROTECT, null=True, blank=True)),
                ("reporting_period", models.ForeignKey("activity_config.ReportingPeriod", on_delete=django.db.models.deletion.PROTECT, null=True, blank=True)),
                ("start_date", models.DateField(null=True, blank=True)),
                ("end_date", models.DateField(null=True, blank=True)),
                ("venue", models.CharField(max_length=180, blank=True)),
                ("participant_count", models.PositiveIntegerField(null=True, blank=True)),
                ("organizer", models.CharField(max_length=150, blank=True)),
                ("contact", models.CharField(max_length=180, blank=True)),
                ("references", models.JSONField(default=list, blank=True)),
                ("scoring_snapshot", models.JSONField(null=True, blank=True)),
                ("submission_snapshot", models.JSONField(null=True, blank=True)),
                ("classification_snapshot", models.JSONField(null=True, blank=True)),
                ("submitted_at", models.DateTimeField(null=True, blank=True)),
                ("submitted_deadline_at", models.DateTimeField(null=True, blank=True)),
                ("is_late", models.BooleanField(default=False)),
            ],
            options={
                "ordering": ("-updated_at", "-pk"),
                "indexes": [
                    models.Index(fields=("status", "-submitted_at"), name="activity_submitted_idx"),
                    models.Index(fields=("cluster", "status", "-updated_at"), name="activity_cluster_status_idx"),
                    models.Index(fields=("unit", "status", "-updated_at"), name="activity_unit_status_idx"),
                ],
                "constraints": [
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
                        models.Q(status="submitted", submitted_at__isnull=False, scoring_snapshot__isnull=False,
                                 submission_snapshot__isnull=False, classification_snapshot__isnull=False, category__isnull=False, term__isnull=False),
                        name="activity_final_snapshots",
                    ),
                    models.CheckConstraint(
                        condition=models.Q(status="draft", submitted_deadline_at__isnull=True) |
                        models.Q(status="submitted", activity_type="independent", submitted_deadline_at__isnull=True, is_late=False) |
                        models.Q(status="submitted", activity_type="assigned", submitted_deadline_at__isnull=False),
                        name="activity_final_deadline",
                    ),
                ],
            },
        ),
        migrations.CreateModel(
            name="ActivityMedia",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("activity", models.ForeignKey("activities.activity", on_delete=django.db.models.deletion.CASCADE, related_name="media")),
                ("kind", models.CharField(max_length=8, choices=[("photo", "Photo"), ("document", "PDF document")])),
                ("file", models.FileField(storage=committees.storage.member_photo_storage, upload_to="activities/files/")),
                ("thumbnail", models.FileField(storage=committees.storage.member_photo_storage, upload_to="activities/thumbnails/", blank=True)),
                ("title", models.CharField(max_length=150, blank=True)),
                ("caption", models.CharField(max_length=500, blank=True)),
                ("display_order", models.PositiveIntegerField(default=0)),
                ("is_cover", models.BooleanField(default=False)),
                ("original_size", models.PositiveIntegerField()),
            ],
            options={
                "ordering": ("display_order", "pk"),
                "constraints": [
                    models.CheckConstraint(condition=models.Q(kind="photo") | models.Q(kind="document", is_cover=False), name="activity_media_kind"),
                    models.UniqueConstraint(fields=("activity",), condition=models.Q(is_cover=True), name="activity_one_cover"),
                    models.CheckConstraint(condition=models.Q(original_size__gt=0), name="activity_media_positive_size"),
                ],
            },
        ),
    ]
