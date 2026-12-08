from datetime import timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from organizations.models import Zone
from .models import Announcement


class AnnouncementVisibilityTests(TestCase):
    def test_visibility_filters_apply_before_pagination(self):
        zone = Zone.objects.create(name="Synthetic zone")
        account = User.objects.create(username="zone-test", role=User.Role.ZONE, zone=zone)
        client = APIClient()
        client.force_authenticate(account)
        now = timezone.now()
        scheduled = Announcement.objects.create(
            author=account, title="Scheduled", message="Synthetic body",
            status=Announcement.Status.PUBLISHED, published_at=now,
            visible_at=now + timedelta(days=1), scheduled_at=now + timedelta(days=1),
        )
        Announcement.objects.bulk_create([
            Announcement(author=account, title=f"Visible {i}", message="Synthetic body",
                         status=Announcement.Status.PUBLISHED, published_at=now, visible_at=now)
            for i in range(25)
        ])
        path = "/api/announcements/"
        self.assertEqual(client.get(path, {"status": "published"}).data["count"], 26)
        future = client.get(path, {"status": "published", "visibility": "scheduled"}).data
        self.assertEqual(future["count"], 1)
        self.assertIsNone(future["next"])
        self.assertEqual(future["results"][0]["id"], scheduled.pk)
        visible = client.get(path, {"status": "published", "visibility": "visible"}).data
        self.assertEqual(visible["count"], 25)
        self.assertIsNotNone(visible["next"])
        self.assertEqual(client.get(path, {"status": "draft", "visibility": "scheduled"}).status_code, 400)
