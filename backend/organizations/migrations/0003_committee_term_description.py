from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("organizations", "0002_organization_profiles")]

    operations = [
        migrations.AddField(
            model_name="committeeterm", name="description", field=models.TextField(blank=True),
        ),
        migrations.RemoveConstraint(model_name="committeeterm", name="committee_term_valid_status"),
        migrations.AlterField(
            model_name="committeeterm", name="status",
            field=models.CharField(
                choices=[("draft", "Draft"), ("active", "Active"), ("closed", "Closed"), ("archived", "Archived")],
                default="draft", max_length=8,
            ),
        ),
        migrations.AddConstraint(
            model_name="committeeterm",
            constraint=models.CheckConstraint(
                condition=models.Q(status__in=["draft", "active", "closed", "archived"]),
                name="committee_term_valid_status",
            ),
        ),
    ]
