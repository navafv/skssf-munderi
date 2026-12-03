from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0004_audit_subjects")]
    operations = [
        migrations.AddIndex(
            model_name="auditevent", index=models.Index(fields=["event", "-created_at"], name="audit_event_time_idx"),
        ),
        migrations.RunSQL(
            sql="""
                CREATE FUNCTION skssf_preserve_audit() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN
                    RAISE EXCEPTION 'Audit history is append-only' USING ERRCODE = '23514';
                END;
                $$;
                CREATE TRIGGER skssf_preserve_audit
                BEFORE UPDATE OR DELETE ON accounts_auditevent
                FOR EACH ROW EXECUTE FUNCTION skssf_preserve_audit();
            """,
            reverse_sql="""
                DROP TRIGGER skssf_preserve_audit ON accounts_auditevent;
                DROP FUNCTION skssf_preserve_audit();
            """,
        ),
    ]
