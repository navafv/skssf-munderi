from django.db import migrations, models

from zone_events.models import event_reference


class Migration(migrations.Migration):
    dependencies = [('zone_events', '0003_reporting_year'), ('organizations', '0006_preserve_and_attribute_legacy')]
    operations = [
        migrations.RemoveField(model_name="event", name="category"),
        migrations.RemoveField(model_name="event", name="term"),
        migrations.RemoveField(model_name="event", name="reporting_period"),
        migrations.RemoveField(model_name="event", name="summary"),
        migrations.RemoveField(model_name="event", name="instructions"),
        migrations.RemoveField(model_name="event", name="guidelines"),
        migrations.RemoveField(model_name="event", name="organizer"),
        migrations.RemoveField(model_name="event", name="contact"),
        migrations.RemoveField(model_name="event", name="scoring_override"),
        migrations.RemoveField(model_name="event", name="submission_override"),
        migrations.RemoveField(model_name="event", name="featured"),
        migrations.AlterField(
            model_name="event", name="reference_code",
            field=models.SlugField(max_length=40, unique=True, default=event_reference, editable=False),
        ),
        migrations.AddConstraint(
            model_name="event",
            constraint=models.CheckConstraint(condition=models.Q(default_points__isnull=True) | models.Q(default_points__gte=0),
                                              name="event_default_points_nonnegative"),
        ),
    ]
