from datetime import datetime, time, timedelta

from django.db.models import Exists, OuterRef
from django.utils import timezone

from activities.models import Activity, SubmissionStatus
from activity_config.services import eligible_querysets
from organizations.models import CommitteeTerm, CommitteeTermStatus
from reviews.models import ReviewAction, ReviewEntry
from zone_events.models import EventAssignment, EventStatus
from zone_events.services import zone_timezone

from .delivery import recipients, send
from .models import ReminderRule


DEFAULTS = {
    "opening": [0], "deadline": [7, 3, 1], "outstanding": [1, 0], "correction": [3, 1], "term_expiry": [7, 1],
}
LABELS = {
    "opening": "Event submission opening", "deadline": "Event deadline approaching",
    "outstanding": "Event report still outstanding", "correction": "Correction deadline approaching",
    "term_expiry": "Committee term ending",
}


def rules():
    records = ReminderRule.objects.in_bulk()
    return {key: {"enabled": records[key].enabled, "offsets": records[key].offsets}
            if key in records else {"enabled": True, "offsets": offsets} for key, offsets in DEFAULTS.items()}


def windows(offsets, now, tz):
    today = timezone.localdate(now, tz)
    for offset in offsets:
        target = today + timedelta(days=offset)
        yield offset, datetime.combine(target, time.min, tzinfo=tz), datetime.combine(target + timedelta(days=1), time.min, tzinfo=tz)


def process_reminders(now):
    # The cron command holds the Zone lock also used by event lifecycle writes.
    tz = zone_timezone()
    config = rules()
    submitted = Activity.objects.filter(event_id=OuterRef("event_id")).exclude(status=SubmissionStatus.DRAFT)
    assignments = EventAssignment.objects.filter(
        event__status=EventStatus.PUBLISHED, event__visible_at__lte=now, withdrawn_at__isnull=True,
    ).exclude(
        Exists(submitted.filter(cluster_id=OuterRef("cluster_id"))) |
        Exists(submitted.filter(unit_id=OuterRef("unit_id")))
    )
    for kind in ("opening", "deadline", "outstanding"):
        rule = config[kind]
        if not rule["enabled"]:
            continue
        field = "submission_opens_at" if kind == "opening" else "deadline_at"
        for offset, start, stop in windows(rule["offsets"], now, tz):
            rows = assignments.filter(**{f"event__{field}__gte": start, f"event__{field}__lt": stop},
                                      event__deadline_at__gt=now).select_related("event")
            if kind == "outstanding":
                rows = rows.filter(event__submission_opens_at__lte=now)
            for row in rows.iterator(chunk_size=250):
                event = row.event
                stamp = getattr(event, field)
                key = f"reminder:{kind}:{row.pk}:{stamp.isoformat()}:{offset}"
                send(recipients(clusters=[row.cluster_id] if row.cluster_id else None, units=[row.unit_id] if row.unit_id else None),
                     key, LABELS[kind], event.title, "reminder", "event", event.pk, expires_at=event.deadline_at)
    rule = config["correction"]
    if rule["enabled"]:
        corrections = ReviewEntry.objects.filter(action=ReviewAction.CORRECTION, correction_deadline__gt=now,
            response_revision__isnull=True, revision__activity__status=SubmissionStatus.CORRECTION_REQUESTED,
        ).select_related("revision__activity__event", "revision__activity__assignment")
        for offset, start, stop in windows(rule["offsets"], now, tz):
            for entry in corrections.filter(correction_deadline__gte=start, correction_deadline__lt=stop).iterator(chunk_size=250):
                activity = entry.revision.activity
                if activity.event_id and (activity.assignment.withdrawn_at or activity.event.status not in
                    (EventStatus.PUBLISHED, EventStatus.CLOSED) or not activity.event.visible_at or activity.event.visible_at > now):
                    continue
                send(recipients(clusters=[activity.cluster_id] if activity.cluster_id else None,
                                units=[activity.unit_id] if activity.unit_id else None),
                     f"reminder:correction:{entry.pk}:{offset}", LABELS["correction"], activity.reference_code,
                     "reminder", "activity", activity.pk, expires_at=entry.correction_deadline)
    rule = config["term_expiry"]
    if rule["enabled"]:
        eligible = eligible_querysets("both")
        for offset, start, stop in windows(rule["offsets"], now, tz):
            for term in CommitteeTerm.objects.filter(status=CommitteeTermStatus.ACTIVE, end_date=start.date()):
                send(recipients(zone=True, clusters=eligible["clusters"].values("pk"), units=eligible["units"].values("pk")),
                     f"reminder:term:{term.pk}:{term.end_date}:{offset}", LABELS["term_expiry"], term.name,
                     "reminder", "committee", term.pk, expires_at=stop)
