from django.db import migrations, models

from organizations.models import organization_code


ARCHIVED_TABLES = ('organizations_zonesettings', 'organizations_committeeterm')


class Migration(migrations.Migration):
    dependencies = [('organizations', '0006_preserve_and_attribute_legacy'), ('activity_config', '0002_retire_catalogs'), ('committees', '0002_retire_committee_management')]
    operations = [
        migrations.RunSQL(
            sql=[
                f"CREATE TRIGGER skssf_m2_retired_readonly BEFORE INSERT OR UPDATE OR DELETE ON {table} "
                "FOR EACH ROW EXECUTE FUNCTION reviews_preserve_history()"
                for table in ARCHIVED_TABLES
            ],
            reverse_sql=[f"DROP TRIGGER skssf_m2_retired_readonly ON {table}" for table in ARCHIVED_TABLES],
        ),
        migrations.SeparateDatabaseAndState(state_operations=[
            migrations.DeleteModel(name="ZoneSettings"),
            migrations.DeleteModel(name="CommitteeTerm"),
        ]),
        migrations.RemoveConstraint(model_name="wing", name="wing_archived_not_active"),
        migrations.RemoveField(model_name="zone", name="address"),
        migrations.RemoveField(model_name="zone", name="contact_name"),
        migrations.RemoveField(model_name="zone", name="contact_email"),
        migrations.RemoveField(model_name="zone", name="contact_phone"),
        migrations.RemoveField(model_name="zone", name="description"),
        migrations.RemoveField(model_name="zone", name="logo"),
        migrations.RemoveField(model_name="cluster", name="address"),
        migrations.RemoveField(model_name="cluster", name="contact_name"),
        migrations.RemoveField(model_name="cluster", name="contact_email"),
        migrations.RemoveField(model_name="cluster", name="contact_phone"),
        migrations.RemoveField(model_name="cluster", name="description"),
        migrations.RemoveField(model_name="cluster", name="logo"),
        migrations.RemoveField(model_name="unit", name="address"),
        migrations.RemoveField(model_name="unit", name="contact_name"),
        migrations.RemoveField(model_name="unit", name="contact_email"),
        migrations.RemoveField(model_name="unit", name="contact_phone"),
        migrations.RemoveField(model_name="unit", name="description"),
        migrations.RemoveField(model_name="unit", name="logo"),
        migrations.RemoveField(model_name="wing", name="code"),
        migrations.RemoveField(model_name="wing", name="description"),
        migrations.RemoveField(model_name="wing", name="is_active"),
        migrations.RemoveField(model_name="wing", name="is_archived"),
        migrations.RemoveField(model_name="wing", name="logo"),
        migrations.RemoveField(model_name="wing", name="color"),
        migrations.AddConstraint(
            model_name="wing",
            constraint=models.CheckConstraint(condition=models.Q(status__in=("active", "inactive", "archived")),
                                              name="wing_valid_status"),
        ),
        migrations.AlterField(
            model_name="zone", name="code",
            field=models.SlugField(max_length=32, unique=True, default=organization_code),
        ),
        migrations.AlterField(
            model_name="cluster", name="code",
            field=models.SlugField(max_length=32, unique=True, default=organization_code),
        ),
        migrations.AlterField(
            model_name="unit", name="code",
            field=models.SlugField(max_length=32, unique=True, default=organization_code),
        ),
    ]
