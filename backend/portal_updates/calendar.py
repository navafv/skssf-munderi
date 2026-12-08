
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from accounts.models import User
from organizations.views import paginate
from reviews.models import ReviewAction, ReviewEntry
from zone_events.models import EventStatus

from .announcements import visible_announcements
from .models import Announcement


def entries(view, request, category, start, stop, tz):
    actor = request.user
    zone = actor.role == User.Role.ZONE
    now = timezone.now()
    activities = "/activities" if zone else "/my-activities"

    def date_marker(row, label, field, link):
        day = getattr(row, field).astimezone(tz).date()
        if not start.date() <= day < stop.date():
            return None
        return {"id": f"{row.pk}-{field}", "day": day.isoformat(), "label": label,
                "title": row.title if hasattr(row, "title") else row.name, "url": link}

    def clean(rows):
        return [item for item in rows if item]

    if category == "corrections":
        rows = ReviewEntry.objects.filter(action=ReviewAction.CORRECTION,
            correction_deadline__gte=start, correction_deadline__lt=stop,
            response_revision__isnull=True, revision__activity__status="correction_requested",
        ).select_related("revision__activity").order_by("correction_deadline", "pk")
        if not zone:
            prefix = "revision__activity__"
            rows = rows.filter(**{f"{prefix}{actor.role}_id": actor.organization.pk}).filter(
                Q(revision__activity__event__isnull=True) |
                Q(revision__activity__assignment__withdrawn_at__isnull=True,
                  revision__activity__event__status__in=(EventStatus.PUBLISHED, EventStatus.CLOSED),
                  revision__activity__event__visible_at__lte=timezone.now()),
            )
        return paginate(view, request, rows, lambda page: [
            {"id": f"correction-{row.pk}", "day": row.correction_deadline.astimezone(tz).date().isoformat(),
             "label": "Correction due", "title": row.revision.activity.reference_code,
             "url": f"{activities}/{row.revision.activity_id}"} for row in page
        ])

    if category == "announcements":
        rows = visible_announcements(actor, now=now).filter(
            status=Announcement.Status.PUBLISHED, visible_at__gte=start, visible_at__lt=stop,
        ).filter(Q(expires_at__isnull=True) | Q(expires_at__gt=now)).order_by("visible_at", "pk")
        return paginate(view, request, rows, lambda page: clean([
            date_marker(row, "Announcement scheduled" if row.visible_at > now else "Announcement",
                        "visible_at", f"/announcements/{row.pk}") for row in page
        ]))

    raise ValidationError({"category": "Select a valid calendar category."})
