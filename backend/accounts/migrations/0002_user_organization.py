import django.db.models.deletion
from django.db import migrations, models


def require_no_unassigned_accounts(apps, schema_editor):
    user = apps.get_model("accounts", "User")
    if user.objects.using(schema_editor.connection.alias).exists():
        raise RuntimeError(
            "Phase 2 requires a fresh database or an empty Phase 1 user table. "
            "Existing accounts require explicit organization assignments before upgrading."
        )


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0001_initial"),
        ("organizations", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(require_no_unassigned_accounts, migrations.RunPython.noop),
        migrations.AddField(
            model_name="user",
            name="zone",
            field=models.ForeignKey(
                to="organizations.zone", on_delete=django.db.models.deletion.PROTECT,
                null=True, blank=True, related_name="accounts",
            ),
        ),
        migrations.AddField(
            model_name="user",
            name="cluster",
            field=models.ForeignKey(
                to="organizations.cluster", on_delete=django.db.models.deletion.PROTECT,
                null=True, blank=True, related_name="accounts",
            ),
        ),
        migrations.AddField(
            model_name="user",
            name="unit",
            field=models.ForeignKey(
                to="organizations.unit", on_delete=django.db.models.deletion.PROTECT,
                null=True, blank=True, related_name="accounts",
            ),
        ),
        migrations.AddConstraint(
            model_name="user",
            constraint=models.CheckConstraint(
                condition=(
                    models.Q(role="zone", zone__isnull=False, cluster__isnull=True, unit__isnull=True)
                    | models.Q(role="cluster", zone__isnull=True, cluster__isnull=False, unit__isnull=True)
                    | models.Q(role="unit", zone__isnull=True, cluster__isnull=True, unit__isnull=False)
                ),
                name="accounts_user_role_organization",
            ),
        ),
        migrations.AddConstraint(
            model_name="user",
            constraint=models.CheckConstraint(
                condition=models.Q(role="zone") | models.Q(is_staff=False, is_superuser=False),
                name="accounts_user_zone_admin_only",
                violation_error_message="Django admin privileges can only be assigned to Zone accounts.",
            ),
        ),
    ]
