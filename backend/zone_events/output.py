from django.utils import timezone

from activities.eligibility import event_activity_progress

from .models import AssetKind, EventStatus
from .services import classification_snapshot
from .timing import event_timing


def instant(value):
    return value.isoformat() if value else None


def media_row(asset, *, zone=False):
    endpoint = f"/api/events/{asset.event_id}/assets/{asset.pk}/"
    result = {
        "id": asset.pk, "kind": asset.kind, "title": asset.title, "caption": asset.caption,
        "display_order": asset.display_order, "url": endpoint + "download/",
        "thumbnail": endpoint + "download/?size=thumbnail" if asset.thumbnail else None,
    }
    if zone:
        result["zone_only"] = asset.zone_only
    return result


def event_row(event, *, zone=False, detail=False, tz=None, now=None):
    now = now or timezone.now()
    cover = next((asset for asset in event.visible_assets if asset.kind == AssetKind.COVER), None)
    scoring = event.scoring_snapshot
    settings = scoring["settings"] if scoring else {}
    result = {
        "id": event.pk, "title": event.title, "reference_code": event.reference_code,
        "summary": event.summary, "status": event.status, **event_timing(event, now),
        "featured": event.featured, "wing": event.wing_id, "category": event.category_id,
        "term": event.term_id, "reporting_period": event.reporting_period_id,
        "start_at": instant(event.start_at), "end_at": instant(event.end_at), "deadline_at": instant(event.deadline_at),
        "submission_opens_at": instant(event.submission_opens_at), "visible_at": instant(event.visible_at),
        "timezone": event.publication_timezone or tz,
        "cover": media_row(cover, zone=zone) if cover else None,
        "maximum_points": (settings.get("fixed_points") if settings.get("mode") == "fixed" else settings.get("max_points")) if settings.get("eligible") else None,
    }
    result.update(event.classification_snapshot or classification_snapshot(event))
    if zone:
        result.update(target_type=event.target_type, target_mode=event.target_mode, scheduled_at=instant(event.scheduled_at),
                      published_at=instant(event.published_at), scheduled=bool(event.visible_at and event.visible_at > now))
    elif hasattr(event, "activity_status"):
        result["activity_submission"] = event_activity_progress(event, now)
    if detail:
        def policy_view(snapshot):
            if not snapshot or zone:
                return snapshot
            return {"name": snapshot["name"], "settings": snapshot["settings"]}

        result.update(
            description=event.description, instructions=event.instructions, guidelines=event.guidelines,
            venue=event.venue, organizer=event.organizer, contact=event.contact, references=event.references,
            assets=[media_row(asset, zone=zone) for asset in event.visible_assets],
            scoring_policy=policy_view(event.scoring_snapshot), submission_policy=policy_view(event.submission_snapshot),
        )
        if zone:
            result.update(
                cluster_ids=event.cluster_ids, unit_ids=event.unit_ids, scoring_override=event.scoring_override,
                submission_override=event.submission_override, duplicated_from=event.duplicated_from_id,
            )
    return result


def assignment_row(item):
    return {
        "id": item.pk, "kind": "cluster" if item.cluster_id else "unit",
        "organization_id": item.cluster_id or item.unit_id, "organization_name": item.organization_name,
        "organization_code": item.organization_code, "parent_cluster_name": item.parent_cluster_name,
        "assigned_at": instant(item.assigned_at), "assigned_by": item.assigned_by.username if item.assigned_by else None,
        "withdrawn_at": instant(item.withdrawn_at), "withdrawn_by": item.withdrawn_by.username if item.withdrawn_by else None,
        "withdrawal_reason": item.withdrawal_reason,
    }
