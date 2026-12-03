from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from django.views.generic import RedirectView

from accounts.auth_views import admin_login, admin_logout

from .views import health

urlpatterns = [
    path("api/health/", health, name="api-health"),
    path("api/", include("accounts.urls")),
    path("api/", include("organizations.urls")),
    path("api/committees/", include("committees.urls")),
    path("api/activity-config/", include("activity_config.urls")),
    path("api/events/", include("zone_events.urls")),
    path("api/points/", include("reviews.points_urls")),
    path("api/analytics/", include("reviews.analytics_urls")),
    path("api/office/", include("portal_updates.urls")),
    path("api/activities/", include("reviews.urls")),
    path("api/activities/", include("activities.urls")),
    path("admin/login/", admin_login),
    path("admin/logout/", admin_logout),
    path("admin/password_change/", RedirectView.as_view(url="/account/password/")),
    path("admin/password_change/done/", RedirectView.as_view(url="/account/password/")),
    path("admin/", admin.site.urls),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
