from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [('portal_updates', '0003_alter_reminderrule_kind'), ('organizations', '0006_preserve_and_attribute_legacy')]
    operations = [
        migrations.RemoveField(model_name="announcement", name="featured"),
        migrations.RemoveField(model_name="announcement", name="priority"),
        migrations.AlterModelOptions(name="announcement", options={"ordering": ("-created_at", "-pk")}),
    ]
