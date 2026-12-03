from datetime import date

from activities.models import Activity

from .models import RevisionAsset, SubmissionRevision


CONTENT_FIELDS = (
    "title", "summary", "report", "start_date", "end_date", "venue",
    "participant_count", "organizer", "contact", "references",
)
MEDIA_FIELDS = ("kind", "title", "caption", "display_order", "is_cover", "original_size")


def json_content(values):
    return {key: value.isoformat() if isinstance(value, date) else value for key, value in values.items()}


def copy_assets(rows, **owner):
    assets = [
        RevisionAsset(file=item.file.name, thumbnail=item.thumbnail.name or "", **owner,
                      **{key: getattr(item, key) for key in MEDIA_FIELDS}) for item in rows
    ]
    return RevisionAsset.objects.bulk_create(assets)


def initial_revision(record, actor):
    revision = SubmissionRevision.objects.create(
        activity=record, number=1, submitted_at=record.submitted_at, submitted_by=actor,
        content=json_content({field: getattr(record, field) for field in CONTENT_FIELDS}),
    )
    revision.shown_assets = copy_assets(record.shown_media, revision=revision)
    return revision


def evidence_record(activity, content, assets):
    record = Activity(**{field.attname: getattr(activity, field.attname) for field in activity._meta.concrete_fields})
    record._state.fields_cache.update(activity._state.fields_cache)
    for key, value in content.items():
        if key in {"start_date", "end_date"} and isinstance(value, str):
            value = date.fromisoformat(value)
        setattr(record, key, value)
    record.shown_media = assets
    return record


def asset_data(item, activity_id):
    base = "correction/media" if item.draft_id else "revisions/media"
    url = f"/api/activities/{activity_id}/{base}/{item.pk}/download/"
    return {
        "id": item.pk, "kind": item.kind, "title": item.title, "caption": item.caption,
        "display_order": item.display_order, "is_cover": item.is_cover, "original_size": item.original_size,
        "url": url, "thumbnail": url + "?size=thumbnail" if item.thumbnail else None,
    }
