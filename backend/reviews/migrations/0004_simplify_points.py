from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('reviews', '0003_reporting_year'), ('organizations', '0006_preserve_and_attribute_legacy')]
    operations = [
        migrations.RemoveConstraint(model_name="pointstransaction", name="points_one_owner"),
        migrations.RemoveConstraint(model_name="pointstransaction", name="points_valid_transaction"),
        migrations.RemoveField(model_name="pointstransaction", name="category"),
        migrations.RemoveField(model_name="pointstransaction", name="term"),
        migrations.RemoveField(model_name="pointstransaction", name="reporting_period"),
        migrations.AddConstraint(
            model_name="pointstransaction",
            constraint=models.CheckConstraint(
                condition=models.Q(cluster__isnull=False, unit__isnull=True, parent_cluster__isnull=True) |
                models.Q(cluster__isnull=True, unit__isnull=False), name="points_one_owner",
            ),
        ),
        migrations.AddConstraint(
            model_name="pointstransaction",
            constraint=models.CheckConstraint(
                condition=models.Q(kind="award", amount__gte=0, activity__isnull=False, revision__isnull=False,
                                   decision__isnull=False, original__isnull=True) |
                models.Q(kind="add", amount__gt=0, decision__isnull=True, request_key__isnull=False) |
                models.Q(kind="deduct", amount__lt=0, decision__isnull=True, request_key__isnull=False) |
                models.Q(kind="reversal", original__isnull=False),
                name="points_valid_transaction",
            ),
        ),
    ]
