from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.models import User
from accounts.security import audit, temporary_password
from organizations.models import OrganizationStatus, Zone


class Command(BaseCommand):
    help = "Create a Zone administrator and display a temporary password once."

    def add_arguments(self, parser):
        parser.add_argument("--username", required=True)
        parser.add_argument("--email", default="")

    def handle(self, *args, **options):
        username = User.normalize_username(options["username"].strip())
        with transaction.atomic():
            zone = Zone.objects.select_for_update().filter(
                singleton=True, status=OrganizationStatus.ACTIVE
            ).first()
            if zone is None:
                raise CommandError("Provision an active Zone first.")
            if User.objects.filter(username=username).exists():
                raise CommandError("That username is already in use.")
            user = User(
                username=username, email=options["email"].strip(),
                role=User.Role.ZONE, zone=zone, is_staff=True, is_superuser=True,
            )
            password = temporary_password(user)
            try:
                user.full_clean()
            except ValidationError as error:
                raise CommandError(" ".join(error.messages)) from error
            user.save()
            audit("account.provisioned", target=user)
        self.stdout.write(self.style.SUCCESS(f"Zone administrator created: {user.username}"))
        self.stdout.write(f"Temporary password (shown once): {password}")
