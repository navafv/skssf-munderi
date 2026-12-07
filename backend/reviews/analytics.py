from calendar import monthrange
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from django.db.models import Case, Count, DateField as ModelDateField, Exists, F, Func, OuterRef, Q, Sum, TextField, When
from django.db.models.fields.json import KeyTextTransform
from django.db.models.functions import Cast, TruncMonth, TruncYear
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.fields import DateField

from accounts.models import AuditEvent, User
from activities.models import Activity, SubmissionStatus as State
from activity_config.models import ActivityType, EventCategory, ReportingPeriod
from activity_config.services import eligible_querysets
from committees.views import optional_id
from organizations.models import Cluster, CommitteeTerm, Unit, Wing
from zone_events.models import Event, EventAssignment, EventStatus

from .points import ledger_for


ORGS = {"cluster": Cluster, "unit": Unit}
DIMENSIONS = {"wing": Wing, "category": EventCategory, "term": CommitteeTerm, "reporting_period": ReportingPeriod}
WINDOWS = {"months": TruncMonth, "years": TruncYear}
BREAKDOWN_LIMIT = 20


def bounds(start, end, tz):
    result = {}
    if start:
        result["gte"] = datetime.combine(start, time.min, tzinfo=tz)
    if end == date.max:
        result["lte"] = datetime.combine(end, time.max, tzinfo=tz)
    elif end:
        result["lt"] = datetime.combine(end + timedelta(days=1), time.min, tzinfo=tz)
    return result


def dated(rows, field, limits):
    return rows.filter(**{f"{field}__{op}": value for op, value in limits.items()})


def ranking_events(actor):
    if actor.role == User.Role.ZONE:
        return Event.objects.filter(published_at__isnull=False)
    own = EventAssignment.objects.filter(event_id=OuterRef("pk"), **{f"{actor.role}_id": actor.organization.pk})
    cancelled_early = AuditEvent.objects.filter(
        subject_type="event", subject_id=OuterRef("pk"), event="event.cancelled", created_at__lt=OuterRef("visible_at"),
    )
    return Event.objects.filter(Exists(own), ~Exists(cancelled_early), visible_at__lte=timezone.now())


def filters(actor, params):
    values = {}
    for key, model in DIMENSIONS.items():
        raw = params.get(key)
        if key == "wing" and raw == "general":
            values["wing__isnull"] = True
        elif pk := optional_id(raw, key):
            record = get_object_or_404(model, pk=pk)
            values[f"{key}_id"] = record.pk
            if key == "reporting_period" and values.get("term_id", record.term_id) != record.term_id:
                raise ValidationError({"reporting_period": "Select a reporting period in the chosen term."})
    if pk := optional_id(params.get("event"), "event"):
        values["event_id"] = get_object_or_404(ranking_events(actor), pk=pk).pk
    return values


def date_filters(params):
    start, end = (DateField().run_validation(params[k]) if params.get(k) else None for k in ("from", "through"))
    if (start and start.year < 1900) or (end and end.year > 9998):
        raise ValidationError({"through": "Select a date from 1900 through 9998."})
    if start and end and end < start:
        raise ValidationError({"through": "The end date must be on or after the start date."})
    return start, end


def calendar_filters(params):
    year, month = params.get("year", ""), params.get("month", "")
    if not year and not month:
        return None, None
    if len(year) != 4 or not year.isascii() or not year.isdecimal() or not 1900 <= int(year) <= 9998:
        raise ValidationError({"year": "Enter a year from 1900 through 9998."})
    year = int(year)
    if not month:
        return date(year, 1, 1), date(year, 12, 31)
    if not month.isascii() or not month.isdecimal() or len(month) > 2 or not 1 <= int(month) <= 12:
        raise ValidationError({"month": "Select a valid month."})
    month = int(month)
    return date(year, month, 1), date(year, month, monthrange(year, month)[1])


def event_filters(values):
    return {f"event__{key}": value for key, value in values.items() if key != "event_id"} | (
        {"event_id": values["event_id"]} if "event_id" in values else {}
    )


def submissions(actor):
    rows = Activity.objects.exclude(status=State.DRAFT)
    if actor.role != User.Role.ZONE:
        rows = rows.filter(**{f"{actor.role}_id": getattr(actor, f"{actor.role}_id")})
    return rows


def percentage(numerator, denominator):
    return round(Decimal(numerator) * 100 / denominator, 1) if denominator else None


def submission_counts():
    return dict(
        reports=Count("pk"), independent=Count("pk", filter=Q(activity_type="independent")),
        late=Count("pk", filter=Q(is_late=True)), on_time=Count("pk", filter=Q(is_late=False)),
        **{key: Count("pk", filter=Q(status=value)) for key, value in (
            ("submitted", State.SUBMITTED), ("under_review", State.UNDER_REVIEW), ("resubmitted", State.RESUBMITTED),
            ("corrections", State.CORRECTION_REQUESTED), ("approved", State.APPROVED), ("rejected", State.REJECTED),
        )},
    )


def summarize_submissions(stats):
    stats["pending"] = stats["submitted"] + stats["under_review"] + stats["resubmitted"]
    stats["approval_rate"] = percentage(stats["approved"], stats["approved"] + stats["rejected"])
    return stats


def submission_stats(rows):
    return summarize_submissions(rows.aggregate(**submission_counts()))


def same_event_place(rows, kind=None):
    rows = rows.filter(event_id=OuterRef("event_id"))
    if kind:
        owner = f"{kind}_id"
        return rows.filter(**{owner: OuterRef(owner)})
    return rows.filter(Q(cluster_id=OuterRef("cluster_id")) | Q(unit_id=OuterRef("unit_id")))


def assigned_reports(actor):
    return submissions(actor).filter(activity_type=ActivityType.ASSIGNED, event_id__isnull=False)


def with_receipt(assignments, actor, kind=None):
    # A finalized report belongs to a logical event–organization place, including after reassignment.
    return assignments.annotate(has_report=Exists(same_event_place(assigned_reports(actor), kind)))


def eligible_places(now):
    cancelled = AuditEvent.objects.filter(
        subject_type="event", event="event.cancelled", subject_id__isnull=False,
    ).order_by().values("subject_id")
    active = eligible_querysets("both")
    accessible = Q(cluster_id__in=active["clusters"]) | Q(unit_id__in=active["units"])
    # Closed events retain their historical cohort, including after archival.
    return Q(withdrawn_at__isnull=True, event__visible_at__lte=now) & ~Q(event_id__in=cancelled) & (
        Q(event__status__in=(EventStatus.CLOSED, EventStatus.ARCHIVED)) |
        (Q(event__status=EventStatus.PUBLISHED) & accessible)
    )


def event_outcomes(assignments, actor, kind, now):
    cohort = assignments.filter(eligible_places(now), **{f"{kind}__isnull": False})
    return submission_stats(assigned_reports(actor).filter(Exists(same_event_place(cohort, kind))))


def participation(assignments, actor, kind, now, *, grouped=False):
    owner = f"{kind}_id"
    assignments = with_receipt(assignments.filter(**{f"{kind}__isnull": False}), actor, kind)
    eligible = eligible_places(now)
    pair = Func(F("event_id"), F(owner), function="ROW", output_field=TextField())
    metrics = dict(
        assigned=Count(pair, distinct=True), live=Count(pair, distinct=True, filter=Q(withdrawn_at__isnull=True)),
        withdrawals=Count("pk", filter=Q(withdrawn_at__isnull=False)),
        reported=Count(pair, distinct=True, filter=Q(has_report=True)),
        eligible=Count(pair, distinct=True, filter=eligible),
        completed=Count(pair, distinct=True, filter=eligible & Q(has_report=True)),
        organizations=Count(owner, distinct=True, filter=eligible),
        participating=Count(owner, distinct=True, filter=eligible & Q(has_report=True)),
    )
    if grouped:
        return {row[owner]: summarize_participation(row) for row in
                assignments.order_by().values(owner).annotate(**metrics)}
    return summarize_participation(assignments.aggregate(**metrics))


def summarize_participation(counts):
    counts["withdrawn_only"] = counts["assigned"] - counts["live"]
    counts["outstanding"] = counts["eligible"] - counts["completed"]
    counts["completion_rate"] = percentage(counts["completed"], counts["eligible"])
    counts["participation_rate"] = percentage(counts["participating"], counts["organizations"])
    return counts


def available_assignments(actor, values):
    rows = EventAssignment.objects.filter(event__published_at__isnull=False, **event_filters(values))
    if actor.role != User.Role.ZONE:
        rows = rows.filter(**{f"{actor.role}_id": getattr(actor, f"{actor.role}_id")}, event_id__in=ranking_events(actor).order_by().values("pk"))
    return rows


def apply_scope(rows, scope):
    kind, pk, parentage = scope
    if kind == "parent":
        field = "unit__cluster_id" if parentage == "current" else "parent_cluster_id"
        return rows.filter(unit__isnull=False, **{field: pk})
    if kind in ORGS:
        return rows.filter(**({f"{kind}_id": pk} if pk else {f"{kind}__isnull": False}))
    return rows


def datasets(actor, values, limits, scope):
    points = apply_scope(ledger_for(actor).filter(**values), scope)
    reports = apply_scope(submissions(actor).filter(**values), scope)
    assignments = apply_scope(available_assignments(actor, values), scope)
    return dated(reports, "submitted_at", limits), dated(points, "created_at", limits), dated(assignments, "event__start_at", limits)


def breakdown(rows, points, field):
    # Group independently to avoid multiplying ledger rows by submitted reports.
    identifier = f"{field}_id"
    label = f"{field}__name"
    grouping = (identifier, label)
    reports = rows.order_by().values(*grouping).annotate(
        reports=Count("pk"), approved=Count("pk", filter=Q(status=State.APPROVED)),
    )
    ledger = points.order_by().values(*grouping).annotate(points=Sum("amount"))
    report_groups = {row[identifier]: row for row in reports.order_by("-reports", identifier)[:BREAKDOWN_LIMIT]}
    point_groups = {row[identifier]: row for row in ledger.order_by("-points", identifier)[:BREAKDOWN_LIMIT]}
    keys = dict.fromkeys([*report_groups, *point_groups])
    for groups, aggregate in ((report_groups, reports), (point_groups, ledger)):
        missing = keys.keys() - groups.keys()
        if missing:
            concrete = missing - {None}
            match = Q(**{f"{identifier}__in": concrete})
            if None in missing:
                match |= Q(**{f"{identifier}__isnull": True})
            groups.update((row[identifier], row) for row in aggregate.filter(match))
    return [
        {"id": key, "label": (report_groups.get(key) or point_groups[key])[label]
         or ("General" if field == "wing" else "Unspecified"),
         "reports": report_groups.get(key, {}).get("reports", 0),
         "approved": report_groups.get(key, {}).get("approved", 0),
         "points": str(point_groups.get(key, {}).get("points", "0.00"))}
        for key in keys
    ]


def trend(reports, points, activities, tz, granularity, dates, now):
    trunc = WINDOWS[granularity]
    start, through = dates
    # Leave the filtered totals intact while bounding the chart to its latest 24 buckets.
    end = bounds(None, through, tz).get("lt", now.astimezone(tz) + timedelta(days=1))
    start_year = max(1, end.year - (24 if granularity == "years" else 2))
    lower = end.replace(year=start_year, day=1)
    activity_limits = {"gte": max(start or lower.date(), lower.date())}
    if through:
        activity_limits["lte"] = through
    activities = activities.alias(activity_start=Case(
        When(current_revision__isnull=True, then=F("start_date")),
        default=Cast(KeyTextTransform("start_date", "current_revision__content"), ModelDateField()),
    ))
    datasets = (
        reports.filter(submitted_at__gte=lower).annotate(bucket=trunc("submitted_at", tzinfo=tz)).values("bucket").annotate(submissions=Count("pk")),
        points.filter(created_at__gte=lower).annotate(bucket=trunc("created_at", tzinfo=tz)).values("bucket").annotate(points=Sum("amount")),
        reports.filter(status=State.APPROVED, active_award__entry__created_at__gte=lower)
            .annotate(bucket=trunc("active_award__entry__created_at", tzinfo=tz)).values("bucket").annotate(approvals=Count("pk")),
        dated(activities, "activity_start", activity_limits).annotate(bucket=trunc("activity_start"))
            .values("bucket").annotate(activities=Count("pk")),
    )
    buckets = {}
    for rows in datasets:
        for row in rows.order_by("-bucket")[:24]:
            key = row["bucket"].strftime("%Y" if granularity == "years" else "%Y-%m")
            bucket = buckets.setdefault(key, {"label": key, "submissions": 0, "activities": 0, "approvals": 0, "points": "0.00"})
            bucket.update({field: str(row[field]) if field == "points" else row[field]
                           for field in ("submissions", "activities", "approvals", "points") if field in row})
    return [buckets[key] for key in sorted(buckets)[-24:]]


def recent_approvals(rows):
    return list(rows.filter(status=State.APPROVED).order_by("-active_award__entry__created_at", "-pk")
                .values("id", "reference_code", "current_revision__content__title", "active_award__entry__created_at")[:6])
