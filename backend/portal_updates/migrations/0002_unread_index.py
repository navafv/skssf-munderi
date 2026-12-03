from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("portal_updates", "0001_initial")]
    operations = [
        migrations.AddIndex(
            model_name="notification",
            index=models.Index(fields=["account", "scope", "visible_at"], condition=models.Q(read_at__isnull=True),
                               name="notice_unread_scope_idx"),
        ),
    ]
