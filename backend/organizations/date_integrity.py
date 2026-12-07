from zoneinfo import ZoneInfo

from django.db.models import Q
from django.db.models.fields.json import KeyTextTransform


def date_conflicts(records, start, end, *fields):
    before, after = Q(), Q()
    for field in fields:
        before |= Q(**{f"{field}__lt": start})
        after |= Q(**{f"{field}__gt": end})
    return records.filter(before).exists(), records.filter(after).exists()


def add_conflict(errors, conflict, category):
    for field, excluded in zip(("start_date", "end_date"), conflict):
        if excluded:
            errors.setdefault(field, []).append(f"This date would exclude {category}.")


def check_event_and_activity_dates(errors, start, end, events, activities):
    from reviews.models import SubmissionRevision
    from zone_events.services import event_dates, zone_timezone

    # Published records retain the timezone used to validate publication.
    draft_zone = zone_timezone()
    before = after = False
    for event in events.order_by().only("publication_timezone", "start_at", "end_at").iterator():
        local_zone = ZoneInfo(event.publication_timezone) if event.publication_timezone else draft_zone
        event_start, event_end = event_dates(event, local_zone)
        before |= event_start < start
        after |= event_end > end
        if before and after:
            break
    add_conflict(errors, (before, after), "linked event dates")

    # Assigned reports inherit the event's classification but have their own evidence dates.
    independent = activities.filter(event__isnull=True)
    add_conflict(errors, date_conflicts(independent, start, end, "start_date", "end_date"), "independent activity dates")

    # Revision dates are stored in ISO format. JSON null and absent dates do not constrain the window.
    revisions = SubmissionRevision.objects.filter(activity__in=independent).alias(
        revision_start=KeyTextTransform("start_date", "content"),
        revision_end=KeyTextTransform("end_date", "content"),
    )
    add_conflict(errors, date_conflicts(revisions, start.isoformat(), end.isoformat(), "revision_start", "revision_end"),
                 "historical independent submission dates")
