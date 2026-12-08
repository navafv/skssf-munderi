from datetime import datetime, time

from django.core import signing
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from accounts.security import audit
from activities.models import SubmissionStatus as State
from activity_config.models import ActivityType
from activities.services import DraftConflict, activity_queryset
from zone_events.models import EventStatus
from zone_events.services import zone_timezone

from .models import ActiveAward, ReviewAction as Action, ReviewEntry
from .scoring import calculate_points


REVIEW_DECISIONS = {
    Action.APPROVE: State.APPROVED,
    Action.CORRECTION: State.CORRECTION_REQUESTED,
    Action.REJECT: State.REJECTED,
}
TRANSITIONS = {
    State.SUBMITTED: {**REVIEW_DECISIONS, Action.START: State.UNDER_REVIEW},
    State.RESUBMITTED: {**REVIEW_DECISIONS, Action.START: State.UNDER_REVIEW},
    State.UNDER_REVIEW: REVIEW_DECISIONS,
    State.APPROVED: {Action.REVERSE: State.UNDER_REVIEW},
}


def finalized_scope(actor, *, detail=False):
    return activity_queryset(actor, detail=detail).exclude(status=State.DRAFT)


def read_finalized(actor, pk, *, lock=False, detail=False):
    queryset = finalized_scope(actor, detail=detail).select_related("assignment")
    if lock:
        queryset = queryset.select_for_update(of=("self",))
    return get_object_or_404(queryset, pk=pk)


def can_correct(record):
    settings = record.submission_snapshot["settings"]
    return settings.get("allow_corrections", False) and settings.get("allow_resubmission", False)


def review_entry(record):
    if record.status != State.CORRECTION_REQUESTED:
        raise NotFound()
    return get_object_or_404(ReviewEntry.objects.filter(revision_id=record.current_revision_id, action=Action.CORRECTION))


def correction_unavailable(record, now, deadline=None):
    if not can_correct(record):
        return "The frozen submission policy must allow both corrections and resubmission."
    if deadline and now > deadline:
        return "The correction deadline has passed."
    if record.activity_type == ActivityType.ASSIGNED:
        assignment = record.assignment
        event = record.event
        if (
            assignment is None or assignment.withdrawn_at is not None or event is None
            or assignment.event_id != record.event_id
            or (assignment.cluster_id, assignment.unit_id) != (record.cluster_id, record.unit_id)
            or event.status not in {EventStatus.PUBLISHED, EventStatus.CLOSED}
            or not event.visible_at or event.visible_at > now
        ):
            return "The original assignment is withdrawn or the event no longer accepts corrections."
    return ""


def correction_window(record, entry, now):
    reason = correction_unavailable(record, now, deadline=entry.correction_deadline)
    return {"can_prepare": not reason, "can_submit": not reason, "reason": reason, "late": record.is_late}


def signed_preview(scope, actor, payload):
    return signing.dumps({"actor": actor.pk, "session": actor.session_version, **payload}, salt=scope, compress=True)


def confirmed_payload(scope, actor, token):
    try:
        payload = signing.loads(token, salt=scope, max_age=900)
    except signing.BadSignature as error:
        raise DraftConflict("The preview expired or changed. Prepare a new preview.") from error
    if payload.pop("actor") != actor.pk or payload.pop("session") != actor.session_version:
        raise DraftConflict("Prepare a new preview from this account.")
    return payload


def review_needs_preview(record, action):
    return action == Action.REVERSE or (
        action == Action.APPROVE and (record.scoring_snapshot or {}).get("source") != "reviewer_award"
    )


def review_plan(record, values):
    if values["revision"] != record.current_revision.number or values["version"] != record.version:
        raise DraftConflict("The activity or submitted revision changed. Reload it before deciding.")
    action = values["action"]
    target = TRANSITIONS.get(record.status, {}).get(action)
    if not target:
        raise DraftConflict("This action is no longer available for the current status.")
    deadline = None
    scoring = None
    original = None
    if action == Action.CORRECTION:
        if reason := correction_unavailable(record, timezone.now()):
            raise ValidationError({"detail": reason})
        if values.get("correction_date"):
            deadline = datetime.combine(values["correction_date"], time.max, tzinfo=zone_timezone())
            if deadline <= timezone.now():
                raise ValidationError({"correction_date": "Choose today or a future date in the Zone timezone."})
    elif action == Action.APPROVE:
        scoring = calculate_points(record.scoring_snapshot, late=record.is_late, reviewer_points=values.get("points"))
    elif action == Action.REVERSE:
        active = get_object_or_404(ActiveAward.objects.select_related("entry"), activity=record)
        original = active.entry
    return target, deadline, scoring, original


def activity_audit(actor, record, action, **details):
    audit(f"review.{action}", actor=actor, subject_type="activity", subject_id=record.pk,
          subject_label=record.reference_code, details={"revision": record.current_revision.number, **details})
