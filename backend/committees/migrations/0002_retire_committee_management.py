from django.db import migrations


ARCHIVED_TABLES = ('committees_appointment', 'committees_committeemember', 'committees_designation')


class Migration(migrations.Migration):
    dependencies = [('committees', '0001_initial'), ('organizations', '0006_preserve_and_attribute_legacy')]
    operations = [
        # The retirement has no physical delete operation.
        migrations.RunSQL(
            sql=[
                f"CREATE TRIGGER skssf_m2_retired_readonly BEFORE INSERT OR UPDATE OR DELETE ON {table} "
                "FOR EACH ROW EXECUTE FUNCTION reviews_preserve_history()"
                for table in ARCHIVED_TABLES
            ],
            reverse_sql=[f"DROP TRIGGER skssf_m2_retired_readonly ON {table}" for table in ARCHIVED_TABLES],
        ),
        migrations.SeparateDatabaseAndState(state_operations=[
            migrations.DeleteModel(name="Appointment"),
            migrations.DeleteModel(name="CommitteeMember"),
            migrations.DeleteModel(name="Designation"),
        ]),
    ]
