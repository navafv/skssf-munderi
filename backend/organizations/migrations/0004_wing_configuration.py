import organizations.validators
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("organizations", "0003_committee_term_description")]

    operations = [
        migrations.AddField(model_name="wing", name="is_archived", field=models.BooleanField(default=False)),
        migrations.AddField(
            model_name="wing", name="logo", field=models.FileField(blank=True, upload_to="organizations/wings/"),
        ),
        migrations.AddField(
            model_name="wing", name="color",
            field=models.CharField(blank=True, max_length=7, validators=[organizations.validators.validate_brand_color]),
        ),
        migrations.AddConstraint(
            model_name="wing",
            constraint=models.CheckConstraint(
                condition=models.Q(is_archived=False) | models.Q(is_active=False),
                name="wing_archived_not_active",
            ),
        ),
    ]
