import django.db.models.deletion
import organizations.validators
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True
    dependencies = [("organizations", "0004_wing_configuration")]

    operations = [
        migrations.CreateModel(
            name="EventCategory",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("name", models.CharField(max_length=150)),
                ("code", models.SlugField(max_length=32, unique=True)),
                ("description", models.TextField(blank=True)),
                ("color", models.CharField(blank=True, max_length=7, validators=[organizations.validators.validate_brand_color])),
                ("display_order", models.PositiveIntegerField(default=0)),
                ("status", models.CharField(choices=[("active", "Active"), ("inactive", "Inactive"), ("archived", "Archived")], default="active", max_length=8)),
            ],
            options={"ordering": ("display_order", "name", "pk"),
                      "constraints": [models.CheckConstraint(condition=models.Q(status__in=["active", "inactive", "archived"]), name="event_category_valid_status")]},
        ),
        migrations.CreateModel(
            name="ReportingPeriod",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("name", models.CharField(max_length=150)),
                ("period_type", models.CharField(choices=[("monthly", "Monthly"), ("quarterly", "Quarterly"), ("annual", "Annual"), ("custom", "Custom")], max_length=9)),
                ("start_date", models.DateField()),
                ("end_date", models.DateField()),
                ("status", models.CharField(choices=[("open", "Open"), ("closed", "Closed"), ("archived", "Archived")], default="open", max_length=8)),
                ("term", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="reporting_periods", to="organizations.committeeterm")),
            ],
            options={
                "ordering": ("-start_date", "name", "pk"),
                "indexes": [models.Index(fields=["term", "period_type", "start_date"], name="act_period_overlap_idx")],
                "constraints": [
                    models.CheckConstraint(condition=models.Q(end_date__gte=models.F("start_date")), name="act_period_date_range"),
                    models.CheckConstraint(condition=models.Q(period_type__in=["monthly", "quarterly", "annual", "custom"]), name="act_period_valid_type"),
                    models.CheckConstraint(condition=models.Q(status__in=["open", "closed", "archived"]), name="act_period_valid_status"),
                    models.UniqueConstraint(fields=("term", "period_type", "start_date", "end_date"), name="act_period_unique_dates"),
                ],
            },
        ),
        migrations.CreateModel(
            name="Policy",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("kind", models.CharField(choices=[("scoring", "Scoring"), ("submission", "Submission requirements")], max_length=10)),
                ("activity_type", models.CharField(choices=[("assigned", "Assigned event"), ("independent", "Independent activity")], max_length=11)),
                ("wing", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, to="organizations.wing")),
                ("category", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, to="activity_config.eventcategory")),
            ],
            options={
                "constraints": [
                    models.CheckConstraint(condition=models.Q(kind__in=["scoring", "submission"]), name="act_policy_valid_kind"),
                    models.CheckConstraint(condition=models.Q(activity_type__in=["assigned", "independent"]), name="act_policy_valid_type"),
                    models.CheckConstraint(condition=models.Q(wing__isnull=True) | models.Q(category__isnull=True), name="act_policy_one_scope"),
                    models.CheckConstraint(condition=models.Q(kind="scoring") | models.Q(wing__isnull=True, category__isnull=True), name="act_submission_general_scope"),
                    models.UniqueConstraint(fields=("kind", "activity_type"), condition=models.Q(wing__isnull=True, category__isnull=True), name="act_policy_unique_general"),
                    models.UniqueConstraint(fields=("kind", "activity_type", "wing"), condition=models.Q(wing__isnull=False), name="act_policy_unique_wing"),
                    models.UniqueConstraint(fields=("kind", "activity_type", "category"), condition=models.Q(category__isnull=False), name="act_policy_unique_category"),
                ],
            },
        ),
        migrations.CreateModel(
            name="PolicyRevision",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("version", models.PositiveIntegerField()),
                ("name", models.CharField(max_length=150)),
                ("settings", models.JSONField(default=dict)),
                ("is_active", models.BooleanField(default=True)),
                ("policy", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="revisions", to="activity_config.policy")),
            ],
            options={
                "ordering": ("-version",),
                "constraints": [
                    models.CheckConstraint(condition=models.Q(version__gte=1), name="act_revision_positive_version"),
                    models.UniqueConstraint(fields=("policy", "version"), name="act_revision_unique_version"),
                ],
            },
        ),
    ]
