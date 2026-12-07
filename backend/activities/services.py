import json
from uuid import uuid4

from django.db.models import OuterRef, Prefetch, Subquery
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.crypto import salted_hmac
from rest_framework.exceptions import APIException, NotFound, ValidationError

from accounts.models import User
from accounts.security import audit
from activity_config.models import ActivityType, CategoryStatus, PeriodStatus, PolicyKind
from activity_config.serializers import MAX_ATTACHMENTS, MAX_FILE_MB, MAX_PHOTOS
from activity_config.services import policy_snapshot, resolve_scoring, resolve_submission, validated_settings
from organizations.models import CommitteeTermStatus
from reviews.models import RevisionAsset
from zone_events.models import EventAssignment
from zone_events.services import classification_snapshot, event_zone, visible_events

from .eligibility import submission_window
from .models import Activity, ActivityMedia, MediaKind, SubmissionStatus
from .serializers import CLASSIFICATION_FIELDS

MB = 1024**2


class DraftConflict(APIException):
    status_code = 409
    default_detail = "This draft changed. Reload it before you continue."


def activity_queryset(user, *, detail=False):
    queryset = Activity.objects.select_related("cluster", "unit", "parent_cluster", "event", "wing", "category", "term", "reporting_period", "current_revision")
    media = ActivityMedia.objects.all()
    revisions = RevisionAsset.objects.all()
    if not detail:
        media = media.filter(is_cover=True)
        revisions = revisions.filter(is_cover=True)
    if user.role == User.Role.ZONE:
        queryset = queryset.exclude(status=SubmissionStatus.DRAFT)
    else:
        scope = {f"{user.role}_id": getattr(user, f"{user.role}_id")}
        rows = EventAssignment.objects.filter(event_id=OuterRef("event_id"), withdrawn_at__isnull=True, **scope)
        queryset = queryset.filter(**scope).annotate(current_assignment_id=Subquery(rows.order_by().values("pk")[:1]))
    return queryset.prefetch_related(
        Prefetch("media", queryset=media, to_attr="shown_media"),
        Prefetch("current_revision__assets", queryset=revisions, to_attr="shown_assets"),
    )


def draft_record(actor, pk, version):
    if actor.role not in {User.Role.CLUSTER, User.Role.UNIT}:
        raise NotFound()
    record = get_object_or_404(activity_queryset(actor, detail=True).select_for_update(of=("self",)), pk=pk)
    if record.status != SubmissionStatus.DRAFT:
        raise ValidationError({"detail": "Submitted activities are read-only."})
    if record.version != version:
        raise DraftConflict()
    return record


def active_assignment(actor, event):
    return EventAssignment.objects.filter(event=event, withdrawn_at__isnull=True,
                                          **{f"{actor.role}_id": getattr(actor, f"{actor.role}_id")}).first()


def draft_window(record, now):
    if not record.event_id:
        return {"can_prepare": True, "can_submit": True, "late": False, "reason": ""}
    if not getattr(record, "current_assignment_id", None):
        return {"can_prepare": False, "can_submit": False, "late": False,
                "reason": "The event assignment has been withdrawn."}
    return submission_window(record.event, now)


def require_editable(record):
    window = draft_window(record, timezone.now())
    if not window["can_prepare"]:
        raise ValidationError({"detail": window["reason"]})


def classified_as(record):
    if record.event_id:
        return record.event.classification_snapshot or classification_snapshot(record.event)
    return {f"{key}_name": getattr(record, key).name if getattr(record, f"{key}_id") else None
            for key in CLASSIFICATION_FIELDS}


def new_draft(actor, event_id, values):
    ownership = {f"{actor.role}_id": getattr(actor, f"{actor.role}_id")}
    if event_id is not None:
        if set(values) & set(CLASSIFICATION_FIELDS):
            raise ValidationError({"detail": "This activity inherits classification from its event."})
        existing = Activity.objects.filter(event_id=event_id, **ownership).first()
        if existing:
            return existing, False
        now = timezone.now()
        event = get_object_or_404(visible_events(actor, now=now), pk=event_id)
        assignment = active_assignment(actor, event)
        if assignment is None:
            raise NotFound()
        window = submission_window(event, now)
        if not window["can_prepare"]:
            raise ValidationError({"detail": window["reason"]})
        zone = event_zone(event)
        defaults = {**{field: getattr(event, field) for field in CLASSIFICATION_FIELDS},
                    "title": event.title, "venue": event.venue, "start_date": event.start_at.astimezone(zone).date(),
                    "end_date": event.end_at.astimezone(zone).date(),
                    "scoring_snapshot": event.scoring_snapshot, "submission_snapshot": event.submission_snapshot}
        record = Activity(activity_type=ActivityType.ASSIGNED, event=event, assignment=assignment,
                          **ownership, **{**defaults, **values})
    else:
        record = Activity(activity_type=ActivityType.INDEPENDENT, **ownership, **values)
    record.reference_code = f"ACT-{uuid4().hex[:24].upper()}"
    validate_draft_fields(record, values)
    record.save()
    draft_audit(actor, "created", record)
    return record, True


def classification_issues(record, *, require_selection):
    issues = {}
    if record.wing_id and not record.wing.is_active:
        issues["wing"] = "Select an active wing or leave it blank for a general activity."
    if (require_selection and not record.category_id) or (record.category_id and record.category.status != CategoryStatus.ACTIVE):
        issues["category"] = "Select an active category."
    if (require_selection and not record.term_id) or (record.term_id and record.term.status != CommitteeTermStatus.ACTIVE):
        issues["term"] = "Select an active committee term."
    if record.reporting_period_id and (
        record.reporting_period.term_id != record.term_id or record.reporting_period.status != PeriodStatus.OPEN
    ):
        issues["reporting_period"] = "Select an open reporting period in the chosen term."
    issues.update(activity_date_issues(record))
    return issues


def activity_date_issues(record):
    issues = {}
    for field in ("start_date", "end_date"):
        date = getattr(record, field)
        if not date:
            continue
        if record.term_id and not record.term.start_date <= date <= record.term.end_date:
            issues[field] = "The activity date must fall within the committee term."
        if record.reporting_period_id and not record.reporting_period.start_date <= date <= record.reporting_period.end_date:
            issues[field] = "The activity date must fall within the reporting period."
    return issues


def validate_draft_fields(record, values):
    if record.start_date and record.end_date and record.end_date < record.start_date:
        raise ValidationError({"end_date": "The end date must be on or after the start date."})
    if record.event_id:
        if set(values) & set(CLASSIFICATION_FIELDS):
            raise ValidationError({"detail": "This activity inherits classification from its event."})
        return
    issues = classification_issues(record, require_selection=False)
    changed = set(values)
    if changed & set(CLASSIFICATION_FIELDS):
        changed.update(("start_date", "end_date", "reporting_period"))
    blocking = {field: message for field, message in issues.items() if field in changed}
    if blocking:
        raise ValidationError(blocking)


def policies_for(record):
    if record.event_id or record.status != SubmissionStatus.DRAFT:
        return {"scoring": record.scoring_snapshot, "submission": record.submission_snapshot}
    scoring = policy_snapshot(resolve_scoring(ActivityType.INDEPENDENT, wing_id=record.wing_id, category_id=record.category_id))
    submission = policy_snapshot(resolve_submission(ActivityType.INDEPENDENT))
    return {
        "scoring": scoring or {"name": "No scoring default", "settings": {"eligible": False}},
        "submission": submission or {
            "name": "Standard submission requirements",
            "settings": validated_settings(PolicyKind.SUBMISSION, ActivityType.INDEPENDENT, {}),
        },
    }


def media_limits(settings):
    return {
        MediaKind.PHOTO: (min(settings.get("max_photos", MAX_PHOTOS), MAX_PHOTOS),
                          min(settings.get("max_photo_mb", MAX_FILE_MB), MAX_FILE_MB) * MB),
        MediaKind.DOCUMENT: (min(settings.get("max_attachments", MAX_ATTACHMENTS), MAX_ATTACHMENTS),
                             min(settings.get("max_attachment_mb", MAX_FILE_MB), MAX_FILE_MB) * MB),
    }


def submission_checks(record, policy, window, *, frozen=False):
    settings = policy["settings"]
    checks = []

    def check(label, ready, message=""):
        checks.append({"label": label, "ready": bool(ready), "message": "" if ready else message})

    check("Submission window", window["can_submit"], window["reason"])
    if not record.event_id:
        errors = classification_issues(record, require_selection=True) if not frozen else {}
        check("Activity classification and dates", not errors, " ".join(dict.fromkeys(errors.values())))
    if frozen and not record.event_id:
        dates = [value.isoformat() for value in (record.start_date, record.end_date) if value]
        ranges = record.classification_snapshot["date_ranges"]
        check("Activity date range", all(start <= value <= end for start, end in ranges for value in dates),
              "Activity dates must fall within the original committee term and reporting period.")
    check("Activity dates", (bool(record.start_date) == bool(record.end_date)) and
          (not settings.get("require_activity_date") or bool(record.start_date and record.end_date)),
          "Provide both activity dates.")
    check("Reference links", all(link.get("url") for link in record.references),
          "Complete or remove unfinished reference links.")
    required = (
        ("require_title", "Activity title", record.title), ("require_description", "Activity report", record.report),
        ("require_venue", "Venue", record.venue), ("require_participant_count", "Participant count", record.participant_count is not None),
        ("require_instagram", "Instagram reference",
         any(link["platform"] == "instagram" and link.get("url") for link in record.references)),
    )
    for key, label, value in required:
        if settings.get(key):
            check(label, value, f"Provide {label.lower()}.")
    limits = media_limits(settings)
    for kind, label in ((MediaKind.PHOTO, "Photos"), (MediaKind.DOCUMENT, "Supporting documents")):
        rows = [item for item in record.shown_media if item.kind == kind]
        minimum = max(settings.get("min_photos", 0), int(bool(settings.get("require_photos")))) if kind == MediaKind.PHOTO else int(bool(settings.get("require_documents")))
        maximum, size = limits[kind]
        check(label, minimum <= len(rows) <= maximum and all(item.original_size <= size for item in rows),
              f"Provide {minimum}–{maximum} files within the {size // MB} MB per-file limit.")
    return checks


def preview_submission(record, now):
    policies = policies_for(record)
    window = draft_window(record, now)
    checks = submission_checks(record, policies["submission"], window)
    deadline = record.event.deadline_at.isoformat() if record.event_id else None
    token = salted_hmac(
        "activities.finalize",
        json.dumps((record.pk, record.version, getattr(record, "current_assignment_id", None), deadline, window["late"], policies,
                    classified_as(record)), sort_keys=True),
        algorithm="sha256",
    ).hexdigest()
    return {
        "policies": policies, "checks": checks, "window": window,
        "token": token if all(row["ready"] for row in checks) else None,
    }


def draft_audit(actor, event, record, **details):
    # Unfinished drafts are excluded from the Zone activity-log query.
    audit(f"activity_draft.{event}", actor=actor, subject_type="activity", subject_id=record.pk,
          subject_label=record.reference_code, details=details)
