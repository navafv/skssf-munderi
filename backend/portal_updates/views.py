from django.db.models import Exists, OuterRef, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import PortalAccess
from activities.services import activity_queryset
from organizations.views import paginate
from reviews.points import ledger_for
from zone_events.models import Event, EventStatus
from zone_events.services import visible_events

from .announcements import visible_announcements
from .delivery import scope_for
from .models import Notification


CATEGORIES = ("event", "activity", "review", "points", "announcement", "reminder")


def inbox(user):
    now = timezone.now()
    closed_or_archived = Event.objects.filter(
        pk=OuterRef("resource_id"), status__in=(EventStatus.CLOSED, EventStatus.ARCHIVED),
    )
    return Notification.objects.filter(account=user, scope=scope_for(user), visible_at__lte=now).filter(
        Q(expires_at__isnull=True) | Q(expires_at__gt=now)
    ).exclude(Q(category="committee") | Q(resource="committee")).exclude(
        Exists(closed_or_archived), category="reminder", resource="event"
    )


def row(item):
    return {key: getattr(item, key) for key in
            ("id", "title", "message", "category", "priority", "created_at", "read_at", "resource")}


class Inbox(APIView):
    permission_classes = [PortalAccess]

    def get(self, request):
        rows = inbox(request.user)
        state, category = (request.query_params.get(key, "") for key in ("state", "category"))
        if state:
            if state not in {"read", "unread"}:
                raise ValidationError({"state": "Select read or unread."})
            rows = rows.filter(read_at__isnull=state == "unread")
        if category:
            if category not in CATEGORIES:
                raise ValidationError({"category": "Select a valid category."})
            rows = rows.filter(category=category)
        if search := request.query_params.get("search", "").strip()[:150]:
            rows = rows.filter(Q(title__icontains=search) | Q(message__icontains=search))
        return paginate(self, request, rows, lambda page: [row(item) for item in page])


class Badge(APIView):
    permission_classes = [PortalAccess]

    def get(self, request):
        rows = inbox(request.user)
        return Response({"unread": rows.filter(read_at__isnull=True).count(), "recent": [row(item) for item in rows[:5]]})


def destination(user, item):
    pk = item.resource_id
    zone = user.role == User.Role.ZONE
    if item.resource == "event" and visible_events(user).filter(pk=pk).exists():
        return f"/{'events' if zone else 'assigned-events'}/{pk}"
    if item.resource == "activity" and activity_queryset(user).filter(pk=pk).exists():
        return f"/{'activities' if zone else 'my-activities'}/{pk}"
    if item.resource == "points" and ledger_for(user).filter(pk=pk).exists():
        return f"/{'points' if zone else 'my-points'}?transaction={pk}"
    if item.resource == "announcement" and visible_announcements(user).filter(pk=pk).exists():
        return f"/announcements/{pk}"


class ReadNotice(APIView):
    permission_classes = [PortalAccess]

    def post(self, request, pk):
        item = get_object_or_404(inbox(request.user), pk=pk)
        inbox(request.user).filter(pk=pk, read_at__isnull=True).update(read_at=timezone.now())
        return Response({"destination": destination(request.user, item) if request.data.get("open") is True else None})


class ReadAll(APIView):
    permission_classes = [PortalAccess]

    def post(self, request):
        changed = inbox(request.user).filter(read_at__isnull=True).update(read_at=timezone.now())
        return Response({"changed": changed})


