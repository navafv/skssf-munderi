from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0003_portal_access")]

    operations = [
        migrations.AddField(
            model_name="auditevent", name="subject_type", field=models.CharField(blank=True, max_length=16),
        ),
        migrations.AddField(
            model_name="auditevent", name="subject_id", field=models.PositiveBigIntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="auditevent", name="subject_label", field=models.CharField(blank=True, max_length=180),
        ),
        migrations.AddField(
            model_name="auditevent", name="details", field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddIndex(
            model_name="auditevent",
            index=models.Index(fields=["subject_type", "subject_id", "-created_at"], name="audit_subject_created_idx"),
        ),
    ]
