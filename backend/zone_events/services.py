import hashlib
import json
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db.models import Exists, F, OuterRef, Prefetch
from django.utils import timezone
from django.utils.crypto import salted_hmac
from rest_framework.exceptions import ValidationError

from accounts.models import User
from accounts.security import audit
from activity_config.models import ActivityType, CategoryStatus, PeriodStatus, PolicyKind
from activity_config.services import policy_snapshot, resolve_eligibility, resolve_scoring, resolve_submission, validated_settings
from organizations.models import CommitteeTermStatus, ZoneSettings

from .models import AssetKind, Event, EventAsset, EventAssignment, EventStatus
from .serializers import EDIT_FIELDS, EventInput

SHARED_STATUSES = (EventStatus.PUBLISHED, EventStatus.CLOSED, EventStatus.CANCELLED)


def zone_timezone():
    value = ZoneSettings.objects.values_list("timezone", flat=True).first() or settings.TIME_ZONE
    return ZoneInfo(value)


def event_zone(event):
    return ZoneInfo(event.publication_timezone) if event.publication_timezone else zone_timezone()


def event_dates(event, local_zone):
    return event.start_at.astimezone(local_zone).date(), event.end_at.astimezone(local_zone).date()


def visible_events(actor, *, detail=False, now=None):
    queryset = Event.objects.select_related("wing", "category", "term", "reporting_period")
    assets = EventAsset.objects.filter(removed_at__isnull=True)
    if actor.role != User.Role.ZONE:
        if actor.role not in {User.Role.CLUSTER, User.Role.UNIT} or not actor.has_active_organization():
            return queryset.none()
        belonging = EventAssignment.objects.filter(
            event_id=OuterRef("pk"), withdrawn_at__isnull=True,
            **{f"{actor.role}_id": getattr(actor, f"{actor.role}_id")},
        )
        queryset = queryset.filter(Exists(belonging), status__in=SHARED_STATUSES, visible_at__lte=now or timezone.now())
        queryset = queryset.exclude(status=EventStatus.CANCELLED, updated_at__lt=F("visible_at"))
        from activities.eligibility import with_activity_progress
        queryset = with_activity_progress(queryset, actor)
        assets = assets.filter(zone_only=False)
    if not detail:
        queryset = queryset.defer("description", "instructions", "guidelines", "venue", "organizer", "contact", "references")
        assets = assets.filter(kind=AssetKind.COVER)
    return queryset.prefetch_related(Prefetch("assets", queryset=assets, to_attr="visible_assets"))


def validate_classification_dates(event, local_zone):
    start, end = event_dates(event, local_zone)
    if not event.term.start_date <= start <= end <= event.term.end_date:
        raise ValidationError({"term": "Both event dates must fall inside the committee term in the Zone timezone."})
    period = event.reporting_period
    if period and (period.term_id != event.term_id or not period.start_date <= start <= end <= period.end_date):
        raise ValidationError({"reporting_period": "Select a period of the same term that contains both event dates."})


def validate_dates(event, local_zone, *, publishing=False):
    if event.end_at < event.start_at:
        raise ValidationError({"end_at": "The event cannot end before it starts."})
    if event.deadline_at < max(event.submission_opens_at, event.end_at):
        raise ValidationError({"deadline_at": "The deadline must be on or after both submission opening and event end."})
    if event.scheduled_at and event.scheduled_at > event.submission_opens_at:
        raise ValidationError({"scheduled_at": "Scheduled visibility must be on or before submission opening."})
    validate_classification_dates(event, local_zone)
    if event.term.status in {CommitteeTermStatus.CLOSED, CommitteeTermStatus.ARCHIVED}:
        raise ValidationError({"term": "Select a draft or active committee term."})
    period = event.reporting_period
    if period and period.status != PeriodStatus.OPEN:
        raise ValidationError({"reporting_period": "Select an open reporting period."})
    if event.category.status != CategoryStatus.ACTIVE:
        raise ValidationError({"category": "Select an active event category."})
    if event.wing_id and not event.wing.is_active:
        raise ValidationError({"wing": "Select an active wing or leave it blank for general activity."})
    if publishing and event.deadline_at <= timezone.now():
        raise ValidationError({"deadline_at": "Extend the draft deadline before publishing this event."})


def targets(event, *, selected=None):
    if selected is None:
        mode = event.target_mode
        selected = {"cluster_ids": event.cluster_ids, "unit_ids": event.unit_ids}
    else:
        mode = "selected"
    for key in ("cluster_ids", "unit_ids"):
        ids = selected.get(key, [])
        if len(ids) != len(set(ids)):
            raise ValidationError({key: "Select each organization only once."})
    return resolve_eligibility(
        event.target_type, mode, cluster_ids=selected.get("cluster_ids", []), unit_ids=selected.get("unit_ids", []),
    )


def row_groups(querysets, *, capture_parent=False):
    yield "cluster", querysets["clusters"].order_by("pk").values("id", "name", "code")
    yield "unit", querysets["units"].order_by("pk").values("id", "name", "code", "cluster__name", *(("cluster_id",) if capture_parent else ()))


def recipient_plan(querysets):
    digest = hashlib.sha256()
    counts = {"cluster": 0, "unit": 0}
    samples = {"cluster": [], "unit": []}
    for kind, queryset in row_groups(querysets):
        for row in queryset.iterator(chunk_size=500):
            values = {"kind": kind, **row}
            digest.update(json.dumps(values, sort_keys=True).encode())
            counts[kind] += 1
            if len(samples[kind]) < 10:
                samples[kind].append(values)
    return counts, samples, digest.hexdigest()


def create_assignments(event, querysets, actor, assigned_at):
    def rows():
        for kind, queryset in row_groups(querysets, capture_parent=True):
            for record in queryset.iterator(chunk_size=500):
                yield EventAssignment(
                    event=event, **{f"{kind}_id": record["id"]}, organization_name=record["name"],
                    organization_code=record["code"], parent_cluster_name=record.get("cluster__name", ""),
                    parent_cluster_id=record.get("cluster_id"), assigned_at=assigned_at, assigned_by=actor,
                )

    batch = []
    for assignment in rows():
        batch.append(assignment)
        if len(batch) == 500:
            EventAssignment.objects.bulk_create(batch)
            batch.clear()
    if batch:
        EventAssignment.objects.bulk_create(batch)


def policy_preview(event):
    scoring = policy_snapshot(resolve_scoring(ActivityType.ASSIGNED, wing_id=event.wing_id, category_id=event.category_id))
    submission = policy_snapshot(resolve_submission(ActivityType.ASSIGNED))
    if event.scoring_override is not None:
        scoring = {"source": "event_override", "name": "Event scoring override", "settings": event.scoring_override}
    elif scoring is None:
        scoring = {"source": "built_in", "name": "No scoring default", "settings": {"eligible": False}}
    else:
        scoring["source"] = "configuration"
    if event.submission_override is not None:
        submission = {"source": "event_override", "name": "Event submission override", "settings": event.submission_override}
    elif submission is None:
        submission = {"source": "built_in", "name": "Standard submission requirements",
                      "settings": validated_settings(PolicyKind.SUBMISSION, ActivityType.ASSIGNED, {})}
    else:
        submission["source"] = "configuration"
    return {"scoring": scoring, "submission": submission}


def classification_snapshot(event):
    return {
        "wing_name": event.wing.name if event.wing_id else None,
        "category_name": event.category.name,
        "term_name": event.term.name,
        "reporting_period_name": event.reporting_period.name if event.reporting_period_id else None,
    }


def preview_publication(event):
    if event.status != EventStatus.DRAFT:
        raise ValidationError({"detail": "Only drafts can be published."})
    local_zone = zone_timezone()
    validate_dates(event, local_zone, publishing=True)
    querysets = targets(event)
    counts, samples, checksum = recipient_plan(querysets)
    if not sum(counts.values()):
        raise ValidationError({"detail": "At least one eligible recipient is required."})
    policies = policy_preview(event)
    token = salted_hmac(
        "zone-events.publication",
        json.dumps((event.pk, event.updated_at.isoformat(), local_zone.key, checksum, policies,
                    classification_snapshot(event)), sort_keys=True),
        algorithm="sha256",
    ).hexdigest()
    return {"token": token, "counts": counts, "samples": samples, "policies": policies, "scheduled_at": event.scheduled_at,
            "timezone": local_zone.key}, querysets


def audit_event(actor, action, event, **details):
    audit(f"event.{action}", actor=actor, subject_type="event", subject_id=event.pk,
          subject_label=event.title, details=details)


def store_event(values, existing=None):
    record = existing or Event()
    for field, value in values.items():
        setattr(record, field, value)
    if record.status == EventStatus.DRAFT:
        validate_dates(record, zone_timezone())
        targets(record)
    record.save()
    return record


def editable_values(event):
    return {key: getattr(event, key) for key in EDIT_FIELDS}


def audit_changes(event, before, fields):
    after = EventInput(event).data
    safe_values = {"title", "reference_code", "wing", "category", "term", "reporting_period", "featured",
                   "start_at", "end_at", "submission_opens_at", "deadline_at", "scheduled_at", "target_type", "target_mode"}
    return {key: {"from": before[key], "to": after[key]} if key in safe_values else {"redacted": True}
            for key in fields if before[key] != after[key]}
