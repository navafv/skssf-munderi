from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from organizations.models import Zone
from portal_updates.reminders import process_reminders


class Command(BaseCommand):
    help = "Create due portal reminders once for each account, record, deadline and offset."

    @transaction.atomic
    def handle(self, *args, **options):
        if Zone.objects.select_for_update().filter(singleton=True).first() is None:
            return
        process_reminders(timezone.now())
        self.stdout.write("Portal reminder processing completed.")
