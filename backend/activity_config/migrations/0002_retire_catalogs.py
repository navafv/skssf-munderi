from django.db import migrations


ARCHIVED_TABLES = ('activity_config_policyrevision', 'activity_config_policy', 'activity_config_eventcategory', 'activity_config_reportingperiod')


class Migration(migrations.Migration):
    dependencies = [('activity_config', '0001_initial'), ('zone_events', '0004_simplify_event'), ('activities', '0005_simplify_activity'), ('reviews', '0004_simplify_points')]
    operations = [
        # Retain the historical rows and their keys for restricted retention and reconciliation.
        migrations.RunSQL(
            sql=[
                f"CREATE TRIGGER skssf_m2_retired_readonly BEFORE INSERT OR UPDATE OR DELETE ON {table} "
                "FOR EACH ROW EXECUTE FUNCTION reviews_preserve_history()"
                for table in ARCHIVED_TABLES
            ],
            reverse_sql=[f"DROP TRIGGER skssf_m2_retired_readonly ON {table}" for table in ARCHIVED_TABLES],
        ),
        migrations.SeparateDatabaseAndState(state_operations=[
            migrations.DeleteModel(name="PolicyRevision"),
            migrations.DeleteModel(name="Policy"),
            migrations.DeleteModel(name="EventCategory"),
            migrations.DeleteModel(name="ReportingPeriod"),
        ]),
    ]
