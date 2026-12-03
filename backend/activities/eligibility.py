from datetime import timedelta

from django.db.models import DateTimeField, DurationField, ExpressionWrapper, F, IntegerField, OuterRef, Q, Subquery, Value
from django.db.models.fields.json import KeyTextTransform, KeyTransform
from django.db.models.functions import Cast

from zone_events.models import EventStatus

from .models import Activity, SubmissionStatus


def submission_window(event, now):
    """Return whether a published, visible assignment may draft or submit at this instant."""
    if event.status != EventStatus.PUBLISHED or not event.visible_at or event.visible_at > now:
        return {"can_prepare": False, "can_submit": False, "late": False,
                "reason": "This event is unavailable for reporting."}
    if now < event.submission_opens_at:
        return {"can_prepare": True, "can_submit": False, "late": False,
                "reason": "The submission window has not opened."}
    if now <= event.deadline_at:
        return {"can_prepare": True, "can_submit": True, "late": False, "reason": ""}
    settings = (event.submission_snapshot or {}).get("settings", {})
    mode = settings.get("late_policy")
    grace = settings.get("grace_days")
    allowed = mode == "allow" or (mode == "grace" and bool(grace) and now <= event.deadline_at + timedelta(days=grace))
    return {"can_prepare": bool(allowed), "can_submit": bool(allowed), "late": True,
            "reason": "" if allowed else "The submission deadline has passed."}


def with_activity_progress(events, user):
    records = Activity.objects.filter(event_id=OuterRef("pk"), **{f"{user.role}_id": getattr(user, f"{user.role}_id")})
    return events.annotate(
        activity_id=Subquery(records.order_by().values("pk")[:1]),
        activity_status=Subquery(records.order_by().values("status")[:1]),
    )


def pending_assignments(events, now):
    grace_days = Cast(KeyTextTransform("grace_days", KeyTransform("settings", "submission_snapshot")), IntegerField())
    duration = ExpressionWrapper(
        grace_days * Value(timedelta(days=1), output_field=DurationField()), output_field=DurationField(),
    )
    return events.annotate(activity_grace_until=ExpressionWrapper(
        F("deadline_at") + duration,
        output_field=DateTimeField(),
    )).filter(status=EventStatus.PUBLISHED, visible_at__lte=now).filter(
        Q(activity_status__isnull=True) | Q(activity_status=SubmissionStatus.DRAFT),
        Q(deadline_at__gte=now) | Q(submission_snapshot__settings__late_policy="allow") |
        Q(submission_snapshot__settings__late_policy="grace", activity_grace_until__gte=now),
    )


def event_activity_progress(event, now):
    if event.activity_status and event.activity_status != SubmissionStatus.DRAFT:
        window = {"can_prepare": False, "can_submit": False, "late": False, "reason": ""}
    else:
        window = submission_window(event, now)
    return {"id": event.activity_id, "status": event.activity_status or "pending", **window}
