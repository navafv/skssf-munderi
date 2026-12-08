from io import BytesIO
from uuid import uuid4

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError

def clean_image_variants(source, sides, *, max_bytes=None):
    limit = max_bytes if max_bytes is not None else settings.PORTAL_UPLOAD_MAX_BYTES
    try:
        source.seek(0)
        data = source.read(limit + 1)
        if len(data) > limit:
            raise ValidationError("Upload an image within the server’s file-size limit.")
        with Image.open(BytesIO(data), formats=("PNG", "JPEG", "WEBP")) as image:
            if image.width > 2048 or image.height > 2048 or getattr(image, "is_animated", False):
                raise ValidationError("Use a static image up to 2048 × 2048 pixels.")
            corrected = ImageOps.exif_transpose(image)
            variants = []
            for side in sides:
                pixels = corrected.copy()
                pixels.thumbnail((side, side))
                pixels = pixels.convert("RGBA")
                clean = Image.new("RGBA", pixels.size)
                clean.paste(pixels)
                output = BytesIO()
                clean.save(output, format="PNG")
                variants.append(ContentFile(output.getvalue(), name=f"{uuid4().hex}.png"))
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError, UnidentifiedImageError) as error:
        raise ValidationError("Upload a valid PNG, JPEG or WebP image.") from error
    return variants
