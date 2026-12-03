from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from organizations.models import Zone, ZoneSettings


class Command(BaseCommand):
    help = "Provision the application's Zone and its settings once."

    def add_arguments(self, parser):
        parser.add_argument("--name", required=True)
        parser.add_argument("--code", required=True)

    def handle(self, *args, **options):
        candidate = Zone(name=options["name"].strip(), code=options["code"].strip())
        try:
            candidate.full_clean(validate_unique=False, validate_constraints=False)
        except ValidationError as error:
            raise CommandError("; ".join(error.messages)) from error

        with transaction.atomic():
            zone, created = Zone.objects.get_or_create(
                singleton=True,
                defaults={"name": candidate.name, "code": candidate.code},
            )
            if zone.code != candidate.code:
                raise CommandError(f"The application already has Zone {zone.code!r} (ID {zone.pk}).")
            ZoneSettings.objects.get_or_create(zone=zone, defaults={"timezone": settings.TIME_ZONE})

        action = "Created" if created else "Already provisioned"
        self.stdout.write(self.style.SUCCESS(f"{action}: {zone} (ID {zone.pk})."))
