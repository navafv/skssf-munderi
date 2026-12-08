from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from organizations.models import Zone


class Command(BaseCommand):
    help = "Provision the application's Zone once."

    def add_arguments(self, parser):
        parser.add_argument("--name", required=True)
        parser.add_argument("--code", help="Optional existing provisioning identifier.")

    def handle(self, *args, **options):
        candidate = Zone(name=options["name"].strip(), timezone=settings.TIME_ZONE)
        if options["code"]:
            candidate.code = options["code"].strip()
        try:
            candidate.full_clean(validate_unique=False, validate_constraints=False)
        except ValidationError as error:
            raise CommandError("; ".join(error.messages)) from error

        with transaction.atomic():
            zone, created = Zone.objects.get_or_create(
                singleton=True,
                defaults={"name": candidate.name, "code": candidate.code, "timezone": candidate.timezone},
            )
            if options["code"] and zone.code != candidate.code:
                raise CommandError(f"The application already has Zone {zone.code!r} (ID {zone.pk}).")

        action = "Created" if created else "Already provisioned"
        self.stdout.write(self.style.SUCCESS(f"{action}: {zone} (ID {zone.pk})."))
