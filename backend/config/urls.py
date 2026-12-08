from django.contrib import admin
from django.urls import include, path
from django.views.generic import RedirectView

from accounts.auth_views import admin_login, admin_logout

from .views import Dashboard, health
from reviews.analytics_views import Rankings
from zone_events.views import EventCalendar

urlpatterns = [
    path("api/health/", health, name="api-health"),
    path("api/", include("accounts.urls")),
    path("api/", include("organizations.urls")),
    path("api/", include("activity_config.urls")),
    path("api/events/", include("zone_events.urls")),
    path("api/calendar/", EventCalendar.as_view()),
    path("api/dashboard/", Dashboard.as_view()),
    path("api/rankings/", Rankings.as_view()),
    path("api/points/", include("reviews.points_urls")),
    path("api/analytics/", include("reviews.analytics_urls")),
    path("api/", include("portal_updates.urls")),
    path("api/activities/", include("reviews.urls")),
    path("api/activities/", include("activities.urls")),
    path("admin/login/", admin_login),
    path("admin/logout/", admin_logout),
    path("admin/password_change/", RedirectView.as_view(url="/account/password/")),
    path("admin/password_change/done/", RedirectView.as_view(url="/account/password/")),
    path("admin/", admin.site.urls),
]

handler400 = "config.http.invalid_request"
handler403 = "config.http.forbidden"
handler404 = "config.http.not_found"
handler500 = "config.http.failure"
