from django.db import migrations, models


STATES = [
    ("draft", "Draft"), ("submitted", "Submitted"), ("under_review", "Under Review"),
    ("correction_requested", "Correction Requested"), ("resubmitted", "Resubmitted"),
    ("approved", "Approved"), ("rejected", "Rejected"),
]
FINAL = tuple(value for value, _ in STATES if value != "draft")


class Migration(migrations.Migration):
    dependencies = [("activities", "0001_initial")]
    operations = [
        migrations.RemoveConstraint(model_name="activity", name="activity_final_snapshots"),
        migrations.RemoveConstraint(model_name="activity", name="activity_final_deadline"),
        migrations.AlterField(
            model_name="activity", name="status",
            field=models.CharField(choices=STATES, default="draft", max_length=20),
        ),
        migrations.AddConstraint(model_name="activity", constraint=models.CheckConstraint(
            condition=models.Q(status="draft", submitted_at__isnull=True, is_late=False) |
            models.Q(status__in=FINAL, submitted_at__isnull=False, scoring_snapshot__isnull=False,
                     submission_snapshot__isnull=False, classification_snapshot__isnull=False,
                     category__isnull=False, term__isnull=False), name="activity_final_snapshots",
        )),
        migrations.AddConstraint(model_name="activity", constraint=models.CheckConstraint(
            condition=models.Q(status="draft", submitted_deadline_at__isnull=True) |
            models.Q(status__in=FINAL, activity_type="independent", submitted_deadline_at__isnull=True, is_late=False) |
            models.Q(status__in=FINAL, activity_type="assigned", submitted_deadline_at__isnull=False),
            name="activity_final_deadline",
        )),
    ]
