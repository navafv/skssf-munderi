import re
from logging import getLogger
from pathlib import Path, PurePosixPath
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, build_opener

from cloudinary import api, uploader
from cloudinary.exceptions import Error as CloudinaryError
from cloudinary.utils import cloudinary_url
from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import FileSystemStorage, Storage
from django.http import FileResponse, Http404
from django.utils.dateparse import parse_datetime


CLOUD_KEY_PREFIX = "cloudinary/"
CLOUD_IMAGE_LIMIT = 8 * 1024 * 1024
logger = getLogger(__name__)


def cloud_options():
    options = {"cloud_name": settings.CLOUDINARY_CLOUD_NAME, "api_key": settings.CLOUDINARY_API_KEY,
               "api_secret": settings.CLOUDINARY_API_SECRET}
    if not all(options.values()):
        raise OSError("Cloudinary media credentials are unavailable.")
    return options


def valid_name(name):
    return "\\" not in name and all(part not in {"", ".", ".."} for part in name.split("/"))


def image_id(name):
    directory, _, filename = name.rpartition("/")
    if directory not in PRIVATE_REFERENCES or not re.fullmatch(r"[a-f0-9]{32}\.png", filename):
        raise ValueError("Invalid Cloudinary image key.")
    return f"{settings.CLOUDINARY_MEDIA_PREFIX}/{name.removesuffix('.png')}"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class PrivateMediaStorage(Storage):
    def url(self, name):
        raise ValueError("Use an authorized portal media endpoint.")

    def get_available_name(self, name, max_length=None):
        # Cleaned images have random UUID names. Cloudinary also rejects overwrites.
        image_id(name)
        if max_length and len(CLOUD_KEY_PREFIX + name) > max_length:
            raise ValueError("Cloudinary image key is too long.")
        return name

    def _save(self, name, content):
        public_id = image_id(name)
        try:
            result = uploader.upload(content, public_id=public_id, resource_type="image", type="authenticated",
                                     overwrite=False, timeout=20, **cloud_options())
        except CloudinaryError:
            raise OSError("Unable to store private image.") from None
        if (result.get("existing") or result.get("public_id") != public_id or
                result.get("type") != "authenticated" or result.get("format") != "png"):
            raise OSError("Cloudinary did not confirm a new authenticated PNG.")
        return CLOUD_KEY_PREFIX + name

    def _open(self, name, mode="rb"):
        if mode != "rb" or not valid_name(name):
            raise ValueError("Private media supports read-only binary access.")
        if not name.startswith(CLOUD_KEY_PREFIX):
            legacy = FileSystemStorage(location=settings.PRIVATE_MEDIA_ROOT)
            path = Path(legacy.path(name))
            if not path.resolve().is_relative_to(Path(legacy.location).resolve()):
                raise FileNotFoundError("Invalid historical media path.")
            return legacy.open(name, mode)

        options = cloud_options()
        url, _ = cloudinary_url(image_id(name.removeprefix(CLOUD_KEY_PREFIX)), format="png",
                                resource_type="image", type="authenticated", sign_url=True,
                                secure=True, private_cdn=False, **options)
        origin = urlsplit(url)
        if (origin.scheme, origin.netloc) != ("https", "res.cloudinary.com"):
            raise OSError("Invalid Cloudinary delivery origin.")
        try:
            with build_opener(NoRedirect()).open(url, timeout=15) as source:
                if source.headers.get_content_type() != "image/png":
                    raise OSError("Unexpected private image response.")
                data = source.read(CLOUD_IMAGE_LIMIT + 1)
            if not data.startswith(b"\x89PNG\r\n\x1a\n") or len(data) > CLOUD_IMAGE_LIMIT:
                raise OSError("Invalid private image response.")
        except (HTTPError, URLError, OSError):
            raise OSError("Unable to retrieve private image.") from None
        return ContentFile(data, name=name)

    def delete(self, name):
        if not name.startswith(CLOUD_KEY_PREFIX):
            return  # Historical media is a read-only archive.
        try:
            result = uploader.destroy(image_id(name.removeprefix(CLOUD_KEY_PREFIX)),
                                      resource_type="image", type="authenticated", invalidate=True,
                                      timeout=20, **cloud_options())
        except CloudinaryError:
            raise OSError("Unable to remove private image.") from None
        if result.get("result") not in {"ok", "not found"}:
            raise OSError("Cloudinary did not confirm removal.")

    def expired_image_batches(self, directory, cutoff):
        prefix = f"{settings.CLOUDINARY_MEDIA_PREFIX}/{directory}/"
        cursor = None
        while True:
            try:
                page = api.resources(resource_type="image", type="authenticated", prefix=prefix,
                                     max_results=250, next_cursor=cursor, timeout=20, **cloud_options())
            except CloudinaryError:
                raise OSError("Unable to list private images.") from None
            names = []
            for row in page["resources"]:
                filename = row["public_id"].removeprefix(prefix)
                created = parse_datetime(row["created_at"])
                if (row["public_id"].startswith(prefix) and re.fullmatch(r"[a-f0-9]{32}", filename)
                        and row.get("format") == "png" and created and created.tzinfo and created < cutoff):
                    names.append(f"{CLOUD_KEY_PREFIX}{directory}/{filename}.png")
            yield names
            cursor = page.get("next_cursor")
            if not cursor:
                break


def private_media_storage():
    return PrivateMediaStorage()


def private_file_response(field, *, mime, filename, attachment=False):
    if not field:
        raise Http404
    name = field.name
    if not valid_name(name):
        raise Http404
    try:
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
}


def referenced_paths(directory, names):
    from django.apps import apps

    existing = set()
    for model, field in PRIVATE_REFERENCES.get(directory, ()):
        rows = apps.get_model(model).objects.filter(**{f"{field}__in": names})
        existing.update(rows.order_by().values_list(field, flat=True))
    return existing


def cleanup_private_files(files):
    for storage, name in files:
        if not name or not name.startswith(CLOUD_KEY_PREFIX) or not valid_name(name):
            continue
        directory = str(PurePosixPath(name.removeprefix(CLOUD_KEY_PREFIX)).parent)
        if directory not in PRIVATE_REFERENCES:
            continue
        try:
            if name not in referenced_paths(directory, [name]):
                storage.delete(name)
        except (OSError, ValueError):
            logger.warning("Unable to remove an unreferenced private image.")
