from datetime import timedelta

from django.core.management.base import BaseCommand, CommandError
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
        try:
            for directory in PRIVATE_REFERENCES:
                for names in storage.expired_image_batches(directory, cutoff):
                    orphaned = set(names) - referenced_paths(directory, names)
                    count += len(orphaned)
                    for name in sorted(orphaned):
                        self.stdout.write(name)
                    if options["apply"]:
                        cleanup_private_files((storage, name) for name in orphaned)
        except OSError as error:
            raise CommandError(str(error)) from None
        self.stdout.write(f"Unreferenced Cloudinary images older than 24 hours: {count}")
