from django.conf import settings
from django.core.files.storage import FileSystemStorage


def member_photo_storage():
    return FileSystemStorage(location=settings.BASE_DIR / "private-media")
