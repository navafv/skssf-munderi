from pathlib import Path, PurePosixPath

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.http import FileResponse, Http404


class PrivateMediaStorage(FileSystemStorage):
    def url(self, name):
        raise ValueError("Use an authorized portal media endpoint.")


def member_photo_storage():
    return PrivateMediaStorage(location=settings.PRIVATE_MEDIA_ROOT, file_permissions_mode=0o600, directory_permissions_mode=0o700)


def private_file_response(field, *, mime, filename, attachment=False):
    if not field:
        raise Http404
    name = field.name
    if "\\" in name or any(part in {"", ".", ".."} for part in name.split("/")) or PurePosixPath(name).is_absolute():
        raise Http404
    try:
        storage = field.storage
        if isinstance(storage, FileSystemStorage) and not Path(field.path).resolve().is_relative_to(Path(storage.location).resolve()):
            raise Http404
        source = field.open("rb")
    except (OSError, ValueError) as error:
        raise Http404 from error
    response = FileResponse(source, content_type=mime, as_attachment=attachment, filename=filename)
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    response["Cross-Origin-Resource-Policy"] = "same-origin"
    return response


PRIVATE_REFERENCES = {
    "activities/files": (("activities.ActivityMedia", "file"), ("reviews.RevisionAsset", "file")),
    "activities/thumbnails": (("activities.ActivityMedia", "thumbnail"), ("reviews.RevisionAsset", "thumbnail")),
    "events/files": (("zone_events.EventAsset", "file"),),
    "events/thumbnails": (("zone_events.EventAsset", "thumbnail"),),
    "announcements": (("portal_updates.AnnouncementAsset", "file"), ("portal_updates.AnnouncementAsset", "thumbnail")),
    "committee": (("committees.CommitteeMember", "photo"),),
}


def referenced_paths(directory, names):
    from django.apps import apps

    existing = set()
    for model, field in PRIVATE_REFERENCES.get(directory, ()):
        rows = apps.get_model(model).objects.filter(**{f"{field}__in": names})
        existing.update(rows.order_by().values_list(field, flat=True))
    return existing


def cleanup_private_files(files):
    from logging import getLogger

    for storage, name in files:
        if not name:
            continue
        directory = str(PurePosixPath(name).parent)
        if directory not in PRIVATE_REFERENCES or "\\" in name or PurePosixPath(name).name in {"", ".", ".."}:
            continue
        try:
            path = Path(storage.path(name))
            # Do not follow or remove symlinks.
            if path.is_symlink() or not path.resolve().is_relative_to(Path(storage.location).resolve()):
                continue
            if name not in referenced_paths(directory, [name]):
                storage.delete(name)
        except (OSError, ValueError):
            getLogger(__name__).warning("Unable to remove an unreferenced private upload.")
