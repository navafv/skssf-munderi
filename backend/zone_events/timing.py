from datetime import timedelta

from django.db.models import Q

from .models import EventStatus

DEADLINE_HORIZON = timedelta(days=7)


def deadline_filters(now):
    return {
        "passed": Q(deadline_at__lt=now),
        "not_open": Q(submission_opens_at__gt=now),
        "open": Q(submission_opens_at__lte=now, deadline_at__gte=now),
    }


def assigned_views(now):
    published = Q(status=EventStatus.PUBLISHED, visible_at__lte=now)
    deadlines = deadline_filters(now)
    return {
        "upcoming": published & Q(start_at__gt=now),
        "ongoing": published & Q(start_at__lte=now, end_at__gte=now),
        "accepting": published & deadlines["open"],
        "approaching": published & Q(deadline_at__gte=now, deadline_at__lte=now + DEADLINE_HORIZON),
        "deadline_passed": published & deadlines["passed"],
        "closed": Q(status=EventStatus.CLOSED),
        "cancelled": Q(status=EventStatus.CANCELLED),
        "featured": Q(featured=True),
    }


def event_timing(event, now):
    time_status = "upcoming" if event.start_at > now else "ongoing" if event.end_at >= now else "ended"
    deadline_status = ("passed" if event.deadline_at < now else
                       "not_open" if event.submission_opens_at > now else "open")
    scheduled = bool(event.visible_at and event.visible_at > now)
    availability = (
        event.status if event.status != EventStatus.PUBLISHED else "scheduled" if scheduled else deadline_status
    )
    return {
        "time_status": time_status,
        "deadline_status": deadline_status,
        "submission_availability": availability,
        "approaching_deadline": event.status == EventStatus.PUBLISHED and not scheduled
        and now <= event.deadline_at <= now + DEADLINE_HORIZON,
    }
