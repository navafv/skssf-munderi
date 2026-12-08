from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("activities", "0003_submission_revisions"), ("organizations", "0005_reporting_year")]
    operations = [
        migrations.AddField(
            model_name="activity", name="reporting_year",
            field=models.ForeignKey("organizations.ReportingYear", on_delete=models.PROTECT, blank=True, null=True),
        ),
    ]
