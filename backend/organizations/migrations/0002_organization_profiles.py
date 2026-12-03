from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("organizations", "0001_initial")]

    operations = [
        migrations.AddField(model_name="cluster", name="description", field=models.TextField(blank=True)),
        migrations.AddField(
            model_name="cluster", name="logo", field=models.FileField(blank=True, upload_to="organizations/cluster/"),
        ),
        migrations.AddField(model_name="unit", name="description", field=models.TextField(blank=True)),
        migrations.AddField(
            model_name="unit", name="logo", field=models.FileField(blank=True, upload_to="organizations/unit/"),
        ),
    ]
