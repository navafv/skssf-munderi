from datetime import timedelta
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from activities.media import cleanup_after_commit
from activities.models import ActivityMedia
from committees.storage import member_photo_storage
from organizations.models import Zone


class Command(BaseCommand):
    help = "Find private activity files left without a database reference after an interrupted write."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true", help="Remove the reported unreferenced files.")

    @transaction.atomic
    def handle(self, *args, **options):
        Zone.objects.select_for_update().filter(singleton=True).first()
        storage = member_photo_storage()
        cutoff = timezone.now() - timedelta(hours=24)
        count = 0
        for kind in ("files", "thumbnails"):
            directory = f"activities/{kind}"
            try:
                _, files = storage.listdir(directory)
            except FileNotFoundError:
                continue
            for filename in files:
                if Path(filename).name != filename:
                    continue
                name = f"{directory}/{filename}"
                try:
                    if storage.get_modified_time(name) >= cutoff:
                        continue
                except FileNotFoundError:
                    continue
                if ActivityMedia.objects.filter(Q(file=name) | Q(thumbnail=name)).exists():
                    continue
                count += 1
                self.stdout.write(name)
                if options["apply"]:
                    cleanup_after_commit([(storage, name)])
        self.stdout.write(f"Unreferenced files older than 24 hours: {count}")
