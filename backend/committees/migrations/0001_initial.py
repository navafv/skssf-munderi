import committees.storage
import django.db.models.deletion
import django.db.models.functions.text
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True
    dependencies = [("organizations", "0003_committee_term_description")]

    operations = [
        migrations.CreateModel(
            name="Designation",
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ("name", models.CharField(max_length=150)),
                ("description", models.TextField(blank=True)),
                ("display_order", models.PositiveIntegerField(default=0)),
                ("for_zone", models.BooleanField(default=True)),
                ("for_cluster", models.BooleanField(default=True)),
                ("for_unit", models.BooleanField(default=True)),
                ("is_active", models.BooleanField(default=True)),
                ("single_holder", models.BooleanField(default=False)),
            ],
            options={
                "ordering": ("display_order", "name", "pk"),
                "constraints": [
                    models.UniqueConstraint(django.db.models.functions.text.Lower("name"), name="committee_designation_unique_name"),
                    models.CheckConstraint(condition=models.Q(for_zone=True) | models.Q(for_cluster=True) | models.Q(for_unit=True), name="committee_designation_has_scope"),
                ],
            },
        ),
        migrations.CreateModel(
            name="CommitteeMember",
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ("full_name", models.CharField(max_length=150)),
                ("mobile", models.CharField(max_length=16)),
                ("whatsapp", models.CharField(blank=True, max_length=16)),
                ("email", models.EmailField(blank=True, max_length=254)),
                ("address", models.TextField(blank=True)),
                ("photo", models.FileField(blank=True, storage=committees.storage.member_photo_storage, upload_to="committee/")),
                ("joined_on", models.DateField()),
                ("status", models.CharField(choices=[("active", "Active"), ("inactive", "Inactive"), ("archived", "Archived")], default="active", max_length=8)),
                ("term", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="organizations.committeeterm", related_name="members")),
                ("zone", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="organizations.zone", blank=True, null=True)),
                ("cluster", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="organizations.cluster", blank=True, null=True)),
                ("unit", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="organizations.unit", blank=True, null=True)),
                ("copied_from", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="committees.committeemember", related_name="copies", blank=True, null=True)),
            ],
            options={
                "ordering": ("full_name", "pk"),
                "constraints": [
                    models.CheckConstraint(
                        condition=(
                            models.Q(zone__isnull=False, cluster__isnull=True, unit__isnull=True)
                            | models.Q(zone__isnull=True, cluster__isnull=False, unit__isnull=True)
                            | models.Q(zone__isnull=True, cluster__isnull=True, unit__isnull=False)
                        ),
                        name="committee_member_exactly_one_org",
                    ),
                    models.CheckConstraint(condition=models.Q(status__in=["active", "inactive", "archived"]), name="committee_member_valid_status"),
                    models.UniqueConstraint(fields=("term", "zone", "mobile"), name="committee_member_unique_zone"),
                    models.UniqueConstraint(fields=("term", "cluster", "mobile"), name="committee_member_unique_cluster"),
                    models.UniqueConstraint(fields=("term", "unit", "mobile"), name="committee_member_unique_unit"),
                ],
            },
        ),
        migrations.CreateModel(
            name="Appointment",
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ("member", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="committees.committeemember", related_name="appointments")),
                ("designation", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="committees.designation", related_name="appointments")),
                ("wing", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="organizations.wing", blank=True, null=True)),
                ("designation_label", models.CharField(max_length=150)),
                ("wing_label", models.CharField(blank=True, max_length=150)),
                ("is_primary", models.BooleanField(default=False)),
                ("ended_at", models.DateTimeField(blank=True, null=True)),
                ("exclusive_slot", models.CharField(blank=True, max_length=100, null=True, unique=True)),
            ],
            options={
                "ordering": ("-is_primary", "designation__display_order", "pk"),
                "constraints": [
                    models.UniqueConstraint(fields=("member", "designation"), condition=models.Q(ended_at__isnull=True), name="committee_unique_live_designation"),
                    models.UniqueConstraint(fields=("member",), condition=models.Q(ended_at__isnull=True, is_primary=True), name="committee_unique_live_primary"),
                    models.CheckConstraint(condition=models.Q(ended_at__isnull=True) | models.Q(exclusive_slot__isnull=True), name="committee_ended_releases_slot"),
                ],
            },
        ),
    ]
