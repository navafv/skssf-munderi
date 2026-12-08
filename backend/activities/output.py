from django.utils import timezone

from accounts.models import User
from activity_config.services import policy_display
from reviews.revisions import asset_data, evidence_record

from .models import SubmissionStatus
from .services import classified_as, draft_window, submission_checks


def media_data(item):
    url = f"/api/activities/{item.activity_id}/files/draft/{item.pk}/"
    return {
        "id": item.pk, "kind": item.kind, "title": item.title, "caption": item.caption,
        "display_order": item.display_order, "is_cover": item.is_cover, "original_size": item.original_size,
        "url": url, "thumbnail": url + "?size=thumbnail" if item.thumbnail else None,
    }


def activity_data(record, user, *, detail=False, now=None, current=True):
    frozen = record.status != SubmissionStatus.DRAFT
    revision = record.current_revision if frozen and current else None
    media = ([asset_data(item, record.pk) for item in revision.shown_assets] if revision else
             [media_data(item) for item in record.shown_media])
    labels = record.classification_snapshot or classified_as(record)
    owner = record.cluster or record.unit
    result = {
        "id": record.pk, "reference_code": record.reference_code, "activity_type": record.activity_type,
        "status": record.status, "version": record.version, "title": record.title,
        "event": record.event_id, "event_title": labels.get("event_title", record.event.title if record.event_id else None),
        "wing": record.wing_id, "reporting_year": record.reporting_year_id,
        "wing_name": labels.get("wing_name"),
        "reporting_year_name": record.reporting_year.name if record.reporting_year_id else None,
        "start_date": record.start_date, "end_date": record.end_date,
        "submitted_at": record.submitted_at, "updated_at": record.updated_at, "is_late": record.is_late,
        "cover": next((item for item in media if item["is_cover"]), None),
    }
    if user.role == User.Role.ZONE:
        result["organization"] = {
            "id": owner.pk, "kind": "cluster" if record.cluster_id else "unit",
            "name": labels.get("organization_name", owner.name),
            "code": labels.get("organization_code", owner.code),
            "parent_cluster_name": labels.get("parent_cluster_name"),
        }
    elif not frozen:
        result["window"] = draft_window(record, now or timezone.now())
    if detail:
        result.update(
            report=record.report, venue=record.venue, participant_count=record.participant_count,
            references=record.references,
            media=media,
            scoring_policy=policy_display(record.scoring_snapshot) if frozen else None,
            submission_policy=policy_display(record.submission_snapshot) if frozen else None,
            submitted_deadline_at=record.submitted_deadline_at,
            timezone=labels.get("timezone"),
        )
    if revision:
        result.update({key: value for key, value in revision.content.items() if key in result})
        result["revision"] = revision.number
        result["revision_submitted_at"] = revision.submitted_at
        if detail:
            evidence = evidence_record(record, revision.content, revision.shown_assets)
            window = {"can_submit": True, "reason": ""}
            result["checks"] = submission_checks(evidence, record.submission_snapshot, window, frozen=True, historical=True)[1:]
    return result
