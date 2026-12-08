from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.http import Http404
from rest_framework.exceptions import ValidationError

from config.private_media import cleanup_private_files as cleanup_files, private_file_response
from zone_events.media import prepare_attachment

from .models import MediaKind
from .output import media_data
from .services import draft_audit, media_limits, policies_for

def stored_files(asset):
    return [(field.storage, field.name) for field in (asset.file, asset.thumbnail) if field]


def cleanup_after_commit(files):
    transaction.on_commit(lambda: cleanup_files(files), robust=True)


def update_media(actor, record, values, written, item=None, *, settings=None, serialize=None):
    source = values.pop("file", None)
    kind = item.kind if item else values.pop("kind")
    old_paths = stored_files(item) if item and source is not None else []
    new_record = item is None
    if item is None:
        item = record.media.model(kind=kind, **{record.media.field.name: record})
    if values.get("is_cover") and kind != MediaKind.PHOTO:
        raise ValidationError({"is_cover": "Choose a photo for the cover."})
    if source is not None:
        if kind != MediaKind.PHOTO:
            raise ValidationError({"file": "Historical PDFs cannot be replaced."})
        policy_settings = settings if settings is not None else policies_for(record)["submission"]["settings"]
        maximum, byte_limit = media_limits(policy_settings)
        siblings = record.media.filter(kind=kind).exclude(pk=item.pk)
        if siblings.count() >= maximum:
            raise ValidationError({"file": "The draft has reached the allowed number of files of this type."})
        if not 0 < source.size <= byte_limit:
            raise ValidationError({"file": f"Upload a file no larger than {byte_limit // (1024**2)} MB."})
        try:
            content, thumbnail = prepare_attachment(source)
        except DjangoValidationError as error:
            raise ValidationError({"file": error.messages}) from error
        item.original_size = source.size
        for field, upload in ((item.file, content), (item.thumbnail, thumbnail)):
            if upload:
                field.save(upload.name, upload, save=False)
                written.append((field.storage, field.name))
            else:
                item.thumbnail = ""
    if values.get("is_cover"):
        record.media.filter(is_cover=True).exclude(pk=item.pk).update(is_cover=False)
    for field, value in values.items():
        setattr(item, field, value)
    item.save()
    if old_paths:
        cleanup_after_commit(old_paths)
    record.version += 1
    record.save(update_fields=("version", "updated_at"))
    if serialize is None:
        draft_audit(actor, "media_added" if new_record else "media_updated", record, media_id=item.pk)
    return {"asset": (serialize or media_data)(item), "version": record.version}


def private_download(item, size, *, activity_id=None):
    if size not in {"", "thumbnail"} or size == "thumbnail" and not item.thumbnail:
        raise Http404
    file = item.thumbnail if size == "thumbnail" else item.file
    pdf = item.kind == MediaKind.DOCUMENT
    return private_file_response(file, mime="application/pdf" if pdf else "image/png", attachment=pdf,
                                 filename=f"activity-{activity_id or item.activity_id}-{item.pk}.{'pdf' if pdf else 'png'}")
