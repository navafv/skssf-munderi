from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("zone_events", "0002_assignment_parent"), ("organizations", "0005_reporting_year")]
    operations = [
        migrations.AddField(
            model_name="event", name="reporting_year",
            field=models.ForeignKey("organizations.ReportingYear", on_delete=models.PROTECT, blank=True, null=True),
        ),
        migrations.AddField(
            model_name="event", name="default_points",
            field=models.DecimalField(max_digits=11, decimal_places=2, blank=True, null=True),
        ),

    ]
