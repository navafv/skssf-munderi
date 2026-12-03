import logging

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Q
from django.http import FileResponse, Http404
from rest_framework.exceptions import ValidationError

from reviews.models import RevisionAsset
from zone_events.media import prepare_attachment

from .models import ActivityMedia, MediaKind
from .output import media_data
from .services import draft_audit, media_limits, policies_for

logger = logging.getLogger(__name__)


def stored_files(asset):
    return [(field.storage, field.name) for field in (asset.file, asset.thumbnail) if field]


def file_is_referenced(name):
    paths = Q(file=name) | Q(thumbnail=name)
    return ActivityMedia.objects.filter(paths).exists() or RevisionAsset.objects.filter(paths).exists()


def cleanup_files(files):
    for storage, name in files:
        try:
            if name and not file_is_referenced(name):
                storage.delete(name)
        except Exception:
            logger.exception("Could not clean up a private activity upload.")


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
        policy_settings = settings if settings is not None else policies_for(record)["submission"]["settings"]
        maximum, byte_limit = media_limits(policy_settings)[kind]
        siblings = record.media.filter(kind=kind).exclude(pk=item.pk)
        if siblings.count() >= maximum:
            raise ValidationError({"file": "The draft has reached the allowed number of files of this type."})
        if not 0 < source.size <= byte_limit:
            raise ValidationError({"file": f"Upload a file no larger than {byte_limit // (1024**2)} MB."})
        try:
            content, thumbnail = prepare_attachment("document" if kind == MediaKind.DOCUMENT else "image", source)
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
    try:
        handle = file.open("rb")
    except OSError as error:
        raise Http404 from error
    pdf = item.kind == MediaKind.DOCUMENT
    response = FileResponse(handle, content_type="application/pdf" if pdf else "image/png", as_attachment=pdf,
                            filename=f"activity-{activity_id or item.activity_id}-{item.pk}.{'pdf' if pdf else 'png'}")
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "private, no-store"
    return response
