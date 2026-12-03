import django.core.validators
import django.db.models.deletion
from django.db import migrations, models

import organizations.validators


class Migration(migrations.Migration):
    initial = True
    dependencies = []

    operations = [
        migrations.CreateModel(
            name="Zone",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("name", models.CharField(max_length=150)),
                ("code", models.SlugField(max_length=32, unique=True)),
                ("address", models.TextField(blank=True)),
                ("contact_name", models.CharField(blank=True, max_length=150)),
                ("contact_email", models.EmailField(blank=True, max_length=254)),
                ("contact_phone", models.CharField(blank=True, max_length=32)),
                (
                    "status",
                    models.CharField(
                        choices=[("active", "Active"), ("suspended", "Suspended"), ("archived", "Archived")],
                        default="active",
                        max_length=9,
                    ),
                ),
                ("singleton", models.BooleanField(default=True, editable=False, unique=True)),
                ("description", models.TextField(blank=True)),
                (
                    "logo",
                    models.FileField(
                        blank=True,
                        upload_to="organizations/zone/",
                        validators=[django.core.validators.FileExtensionValidator(["png", "jpg", "jpeg", "webp"])],
                    ),
                ),
            ],
            options={
                "ordering": ("name", "pk"),
                "constraints": [
                    models.CheckConstraint(
                        condition=models.Q(status__in=["active", "suspended", "archived"]),
                        name="zone_valid_status",
                    ),
                    models.CheckConstraint(
                        condition=models.Q(singleton=True),
                        name="zone_singleton_is_true",
                    ),
                ],
            },
        ),
        migrations.CreateModel(
            name="Cluster",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("name", models.CharField(max_length=150)),
                ("code", models.SlugField(max_length=32, unique=True)),
                ("address", models.TextField(blank=True)),
                ("contact_name", models.CharField(blank=True, max_length=150)),
                ("contact_email", models.EmailField(blank=True, max_length=254)),
                ("contact_phone", models.CharField(blank=True, max_length=32)),
                (
                    "status",
                    models.CharField(
                        choices=[("active", "Active"), ("suspended", "Suspended"), ("archived", "Archived")],
                        default="active",
                        max_length=9,
                    ),
                ),
                (
                    "zone",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="clusters",
                        to="organizations.zone",
                    ),
                ),
            ],
            options={
                "ordering": ("name", "pk"),
                "constraints": [
                    models.CheckConstraint(
                        condition=models.Q(status__in=["active", "suspended", "archived"]),
                        name="cluster_valid_status",
                    ),
                ],
            },
        ),
        migrations.CreateModel(
            name="Unit",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("name", models.CharField(max_length=150)),
                ("code", models.SlugField(max_length=32, unique=True)),
                ("address", models.TextField(blank=True)),
                ("contact_name", models.CharField(blank=True, max_length=150)),
                ("contact_email", models.EmailField(blank=True, max_length=254)),
                ("contact_phone", models.CharField(blank=True, max_length=32)),
                (
                    "status",
                    models.CharField(
                        choices=[("active", "Active"), ("suspended", "Suspended"), ("archived", "Archived")],
                        default="active",
                        max_length=9,
                    ),
                ),
                (
                    "cluster",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="units",
                        to="organizations.cluster",
                    ),
                ),
            ],
            options={
                "ordering": ("name", "pk"),
                "constraints": [
                    models.CheckConstraint(
                        condition=models.Q(status__in=["active", "suspended", "archived"]),
                        name="unit_valid_status",
                    ),
                ],
            },
        ),
        migrations.CreateModel(
            name="Wing",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("name", models.CharField(max_length=150)),
                ("code", models.SlugField(max_length=32, unique=True)),
                ("description", models.TextField(blank=True)),
                ("display_order", models.PositiveIntegerField(default=0)),
                ("is_active", models.BooleanField(default=True)),
            ],
            options={"ordering": ("display_order", "name", "pk")},
        ),
        migrations.CreateModel(
            name="CommitteeTerm",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("name", models.CharField(max_length=150)),
                ("start_date", models.DateField()),
                ("end_date", models.DateField()),
                (
                    "status",
                    models.CharField(
                        choices=[("draft", "Draft"), ("active", "Active"), ("archived", "Archived")],
                        default="draft",
                        max_length=8,
                    ),
                ),
            ],
            options={
                "ordering": ("-start_date", "-pk"),
                "constraints": [
                    models.CheckConstraint(
                        condition=models.Q(status__in=["draft", "active", "archived"]),
                        name="committee_term_valid_status",
                    ),
                    models.CheckConstraint(
                        condition=models.Q(end_date__gte=models.F("start_date")),
                        name="committee_term_valid_dates",
                        violation_error_message="The end date must be on or after the start date.",
                    ),
                    models.UniqueConstraint(
                        fields=("status",),
                        condition=models.Q(status="active"),
                        name="committee_term_single_active",
                        violation_error_message="Only one committee term can be active at a time.",
                    ),
                ],
            },
        ),
        migrations.CreateModel(
            name="ZoneSettings",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "zone",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="settings",
                        to="organizations.zone",
                    ),
                ),
                ("portal_title", models.CharField(default="SKSSF Munderi Zone Management Portal", max_length=180)),
                ("portal_description", models.TextField(blank=True)),
                (
                    "brand_color",
                    models.CharField(default="#146447", max_length=7, validators=[organizations.validators.validate_brand_color]),
                ),
                (
                    "timezone",
                    models.CharField(default="Asia/Kolkata", max_length=64, validators=[organizations.validators.validate_timezone]),
                ),
            ],
            options={"verbose_name_plural": "zone settings"},
        ),
    ]
