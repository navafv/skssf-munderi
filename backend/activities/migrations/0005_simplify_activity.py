from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('activities', '0004_reporting_year'), ('organizations', '0006_preserve_and_attribute_legacy')]
    operations = [
        migrations.RemoveConstraint(model_name="activity", name="activity_final_snapshots"),
        migrations.RemoveField(model_name="activity", name="category"),
        migrations.RemoveField(model_name="activity", name="term"),
        migrations.RemoveField(model_name="activity", name="reporting_period"),
        migrations.RemoveField(model_name="activity", name="summary"),
        migrations.RemoveField(model_name="activity", name="organizer"),
        migrations.RemoveField(model_name="activity", name="contact"),
        migrations.AddConstraint(
            model_name="activity",
            constraint=models.CheckConstraint(
                condition=models.Q(status="draft", submitted_at__isnull=True, is_late=False) |
                models.Q(status__in=("submitted", "under_review", "correction_requested", "resubmitted", "approved", "rejected"),
                         submitted_at__isnull=False, scoring_snapshot__isnull=False, submission_snapshot__isnull=False,
                         classification_snapshot__isnull=False),
                name="activity_final_snapshots",
            ),
        ),
    ]
