from io import BytesIO
from uuid import uuid4

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.http import Http404, HttpResponse
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_UPLOAD_BYTES = 2 * 1024 * 1024


def clean_logo(source, *, max_side=384):
    try:
        source.seek(0)
        data = source.read(MAX_UPLOAD_BYTES + 1)
        if len(data) > MAX_UPLOAD_BYTES:
            raise ValidationError("Upload an image no larger than 2 MB.")
        with Image.open(BytesIO(data), formats=("PNG", "JPEG", "WEBP")) as image:
            if image.width > 2048 or image.height > 2048 or getattr(image, "is_animated", False):
                raise ValidationError("Use a static image up to 2048 × 2048 pixels.")
            corrected = ImageOps.exif_transpose(image)
            corrected.thumbnail((max_side, max_side))
            # Copy pixels into a fresh image to strip metadata and trailing data.
            pixels = corrected.convert("RGBA")
            clean = Image.new("RGBA", pixels.size)
            clean.paste(pixels)
            output = BytesIO()
            clean.save(output, format="PNG")
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError, UnidentifiedImageError) as error:
        raise ValidationError("Upload a valid PNG, JPEG or WebP image.") from error
    return ContentFile(output.getvalue(), name=f"{uuid4().hex}.png")


def logo_response(record, *, public=False):
    if not record.logo:
        raise Http404
    try:
        with record.logo.open("rb") as source:
            logo = clean_logo(source)
    except (OSError, ValidationError) as error:
        raise Http404 from error
    response = HttpResponse(logo.read(), content_type="image/png")
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "public, max-age=300" if public else "private, no-store"
    return response
