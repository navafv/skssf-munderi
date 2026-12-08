from django.urls import path

from .views import ActivityLog, ActivityLogDetail, Branding, OrganizationDetail, OrganizationDirectory, OrganizationLifecycle, Settings

urlpatterns = [
    path("branding/", Branding.as_view()),
    path("settings/", Settings.as_view()),
    path("audit/", ActivityLog.as_view()),
    path("audit/<int:pk>/", ActivityLogDetail.as_view()),
    path("organizations/<str:kind>/", OrganizationDirectory.as_view()),
    path("organizations/<str:kind>/<int:pk>/", OrganizationDetail.as_view()),
    path("organizations/<str:kind>/<int:pk>/lifecycle/", OrganizationLifecycle.as_view()),
]
