from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import DateRangeField, RangeOperators
from django.db import migrations, models

from organizations.validators import validate_timezone


class Migration(migrations.Migration):
    dependencies = [("organizations", "0004_wing_configuration")]
    operations = [
        migrations.AddField(
            model_name="zone", name="timezone",
            field=models.CharField(max_length=64, default="Asia/Kolkata", validators=[validate_timezone]),
        ),
        migrations.AddField(
            model_name="wing", name="status",
            field=models.CharField(max_length=8, default="active",
                                   choices=[("active", "Active"), ("inactive", "Inactive"), ("archived", "Archived")]),
        ),
        migrations.CreateModel(
            name="ReportingYear",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("name", models.CharField(max_length=150, unique=True)),
                ("start_date", models.DateField()),
                ("end_date", models.DateField()),
            ],
            options={
                "ordering": ("-start_date", "pk"),
                "indexes": [models.Index(fields=("start_date", "end_date"), name="reporting_year_bounds")],
                "constraints": [
                    models.CheckConstraint(condition=models.Q(end_date__gte=models.F("start_date")),
                                           name="reporting_year_valid_dates"),
                    ExclusionConstraint(
                        name="reporting_year_disjoint",
                        expressions=[(models.Func("start_date", "end_date", models.Value("[]"),
                                                  function="DATERANGE", output_field=DateRangeField()),
                                      RangeOperators.OVERLAPS)],
                    ),
                ],
            },
        ),
    ]
