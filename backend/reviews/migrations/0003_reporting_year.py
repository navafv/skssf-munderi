from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("reviews", "0002_alter_pointstransaction_original"), ("organizations", "0005_reporting_year")]
    operations = [
        migrations.AddField(
            model_name="pointstransaction", name="reporting_year",
            field=models.ForeignKey("organizations.ReportingYear", on_delete=models.PROTECT, null=True),
        ),
    ]
