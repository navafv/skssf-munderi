import uuid

from django.conf import settings
from django.db import migrations, models

from committees.storage import member_photo_storage


class Migration(migrations.Migration):
    initial = True
    dependencies = [("activities", "0002_review_states"), migrations.swappable_dependency(settings.AUTH_USER_MODEL)]
    operations = [
        migrations.CreateModel(
            name="SubmissionRevision",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("activity", models.ForeignKey('activities.Activity', on_delete=models.PROTECT, related_name='revisions')),
                ("number", models.PositiveIntegerField()),
                ("content", models.JSONField()),
                ("submitted_at", models.DateTimeField()),
                ("submitted_by", models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True)),
            ],
            options={
                "ordering": ('-number',),
                "constraints": [
                    models.UniqueConstraint(fields=('activity', 'number'), name='review_revision_number_unique'),
                ],
            },
        ),
        migrations.CreateModel(
            name="ReviewEntry",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("revision", models.ForeignKey("reviews.submissionrevision", on_delete=models.PROTECT, related_name='decisions')),
                ("actor", models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)),
                ("action", models.CharField(max_length=10, choices=[('start', 'Review started'), ('approve', 'Approved'), ('reject', 'Rejected'), ('correction', 'Correction requested'), ('reverse', 'Approval reversed')])),
                ("remarks", models.TextField(blank=True)),
                ("internal_notes", models.TextField(blank=True)),
                ("correction_deadline", models.DateTimeField(null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("scoring", models.JSONField(null=True)),
            ],
            options={
                "ordering": ('-pk',),
                "constraints": [
                    models.CheckConstraint(condition=models.Q(action__in=['start', 'approve', 'reject', 'correction', 'reverse']), name='review_valid_action'),
                    models.UniqueConstraint(fields=('revision',), condition=models.Q(action='correction'), name='review_one_request_per_revision'),
                    models.CheckConstraint(condition=~models.Q(remarks='', action__in=('reject', 'correction', 'reverse')), name='review_required_remarks'),
                    models.CheckConstraint(condition=models.Q(correction_deadline__isnull=True) | models.Q(action='correction'), name='review_correction_deadline_only'),
                    models.CheckConstraint(condition=models.Q(action='approve', scoring__isnull=False) | ~models.Q(action='approve') & models.Q(scoring__isnull=True), name='review_approval_scoring'),
                ],
            },
        ),
        migrations.CreateModel(
            name="CorrectionDraft",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("activity", models.OneToOneField('activities.Activity', on_delete=models.PROTECT, related_name='correction_draft')),
                ("request", models.OneToOneField('reviews.reviewentry', on_delete=models.PROTECT)),
                ("content", models.JSONField()),
                ("version", models.PositiveIntegerField(default=1)),
            ],
        ),
        migrations.CreateModel(
            name="RevisionAsset",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("revision", models.ForeignKey("reviews.submissionrevision", on_delete=models.PROTECT, null=True, related_name='assets')),
                ("draft", models.ForeignKey("reviews.correctiondraft", on_delete=models.CASCADE, null=True, related_name='media')),
                ("kind", models.CharField(max_length=8, choices=[('photo', 'Photo'), ('document', 'PDF document')])),
                ("file", models.FileField(storage=member_photo_storage, upload_to='activities/files/')),
                ("thumbnail", models.FileField(storage=member_photo_storage, upload_to='activities/thumbnails/', blank=True)),
                ("title", models.CharField(max_length=150, blank=True)),
                ("caption", models.CharField(max_length=500, blank=True)),
                ("display_order", models.PositiveIntegerField(default=0)),
                ("is_cover", models.BooleanField(default=False)),
                ("original_size", models.PositiveIntegerField()),
            ],
            options={
                "ordering": ('display_order', 'pk'),
                "constraints": [
                    models.CheckConstraint(condition=models.Q(revision__isnull=True, draft__isnull=False) | models.Q(revision__isnull=False, draft__isnull=True), name='review_asset_one_owner'),
                    models.CheckConstraint(condition=models.Q(original_size__gt=0) & (models.Q(kind='photo') | models.Q(kind='document', is_cover=False)), name='review_asset_valid_kind_size'),
                    models.UniqueConstraint(fields=('revision',), condition=models.Q(is_cover=True), name='review_revision_one_cover'),
                    models.UniqueConstraint(fields=('draft',), condition=models.Q(is_cover=True), name='review_draft_one_cover'),
                ],
            },
        ),
        migrations.CreateModel(
            name="PointsTransaction",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("reference", models.UUIDField(default=uuid.uuid4, unique=True, editable=False)),
                ("request_key", models.UUIDField(null=True, unique=True)),
                ("request_fingerprint", models.CharField(max_length=64, blank=True)),
                ("cluster", models.ForeignKey('organizations.Cluster', on_delete=models.PROTECT, null=True, related_name='+')),
                ("unit", models.ForeignKey('organizations.Unit', on_delete=models.PROTECT, null=True, related_name='+')),
                ("parent_cluster", models.ForeignKey('organizations.Cluster', on_delete=models.PROTECT, null=True, related_name='+')),
                ("owner_label", models.CharField(max_length=250)),
                ("owner_code", models.CharField(max_length=50)),
                ("parent_label", models.CharField(max_length=250, blank=True)),
                ("activity", models.ForeignKey('activities.Activity', on_delete=models.PROTECT, null=True, related_name='points_entries')),
                ("revision", models.ForeignKey("reviews.submissionrevision", on_delete=models.PROTECT, null=True, related_name='points_entries')),
                ("decision", models.OneToOneField('reviews.reviewentry', on_delete=models.PROTECT, null=True, related_name='points_entry')),
                ("event", models.ForeignKey('zone_events.Event', on_delete=models.PROTECT, null=True)),
                ("wing", models.ForeignKey('organizations.Wing', on_delete=models.PROTECT, null=True)),
                ("category", models.ForeignKey('activity_config.EventCategory', on_delete=models.PROTECT, null=True)),
                ("term", models.ForeignKey('organizations.CommitteeTerm', on_delete=models.PROTECT)),
                ("reporting_period", models.ForeignKey('activity_config.ReportingPeriod', on_delete=models.PROTECT, null=True)),
                ("kind", models.CharField(max_length=8, choices=[('award', 'Approval award'), ('add', 'Manual addition'), ('deduct', 'Manual deduction'), ('reversal', 'Reversal')])),
                ("amount", models.DecimalField(max_digits=11, decimal_places=2)),
                ("reason", models.TextField()),
                ("actor", models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("original", models.ForeignKey('self', on_delete=models.PROTECT, null=True, related_name='related_entries')),
            ],
            options={
                "ordering": ('-created_at', '-pk'),
                "indexes": [
                    models.Index(fields=('cluster', '-created_at'), name='points_cluster_recent'),
                    models.Index(fields=('unit', '-created_at'), name='points_unit_recent'),
                ],
                "constraints": [
                    models.CheckConstraint(condition=models.Q(cluster__isnull=False, unit__isnull=True, parent_cluster__isnull=True) | models.Q(cluster__isnull=True, unit__isnull=False, parent_cluster__isnull=False), name='points_one_owner'),
                    models.CheckConstraint(condition=models.Q(kind='award', amount__gte=0, activity__isnull=False, revision__isnull=False, decision__isnull=False, original__isnull=True) | models.Q(kind='add', amount__gt=0, reporting_period__isnull=False, decision__isnull=True, request_key__isnull=False) | models.Q(kind='deduct', amount__lt=0, reporting_period__isnull=False, decision__isnull=True, request_key__isnull=False) | models.Q(kind='reversal', original__isnull=False), name='points_valid_transaction'),
                    models.CheckConstraint(condition=~models.Q(reason=''), name='points_reason_required'),
                    models.UniqueConstraint(fields=('original',), condition=models.Q(kind='reversal'), name='points_reverse_once'),
                ],
            },
        ),
        migrations.CreateModel(
            name="ActiveAward",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("activity", models.OneToOneField('activities.Activity', on_delete=models.PROTECT, related_name='active_award')),
                ("entry", models.OneToOneField('reviews.pointstransaction', on_delete=models.PROTECT)),
            ],
        ),
        migrations.AddField(model_name="submissionrevision", name="correction_request",
                            field=models.OneToOneField('reviews.reviewentry', on_delete=models.PROTECT, null=True, related_name='response_revision')),
        migrations.AddConstraint(model_name="submissionrevision", constraint=models.CheckConstraint(condition=models.Q(number=1, correction_request__isnull=True) | models.Q(number__gt=1, correction_request__isnull=False), name='review_revision_origin')),
    ]
