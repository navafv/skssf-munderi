from datetime import timedelta
from itertools import islice
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from config.private_media import PRIVATE_REFERENCES, cleanup_private_files, private_media_storage, referenced_paths
from organizations.models import Zone


class Command(BaseCommand):
    help = "Inspect private uploads older than 24 hours. Only --apply removes unreferenced files."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true")

    @transaction.atomic
    def handle(self, *args, **options):
        Zone.objects.select_for_update().filter(singleton=True).first()
        storage = private_media_storage()
        cutoff = timezone.now() - timedelta(hours=24)
        count = 0
        for directory in PRIVATE_REFERENCES:
            try:
                _, filenames = storage.listdir(directory)
            except FileNotFoundError:
                continue
            files = iter(filenames)
            while batch := list(islice(files, 250)):
                names = []
                for filename in batch:
                    if Path(filename).name != filename or "\\" in filename:
                        continue
                    name = f"{directory}/{filename}"
                    try:
                        if not Path(storage.path(name)).is_symlink() and storage.get_modified_time(name) < cutoff:
                            names.append(name)
                    except FileNotFoundError:
                        continue
                orphaned = set(names) - referenced_paths(directory, names)
                count += len(orphaned)
                for name in sorted(orphaned):
                    self.stdout.write(name)
                if options["apply"]:
                    cleanup_private_files((storage, name) for name in orphaned)
        self.stdout.write(f"Unreferenced private files older than 24 hours: {count}")
