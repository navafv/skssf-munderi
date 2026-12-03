from django.conf import settings
from django.conf.urls.static import static
from django.urls import path

from .views import health

urlpatterns = [path("api/health/", health, name="api-health")]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
