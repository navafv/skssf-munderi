from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("zone_events", "0001_initial")]
    operations = [
        migrations.AddField(
            model_name="eventassignment", name="parent_cluster",
            field=models.ForeignKey("organizations.Cluster", null=True, blank=True, on_delete=models.PROTECT, related_name="+"),
        ),
    ]
