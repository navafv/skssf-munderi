from django.urls import path

from accounts.account_views import AccountDetail, AccountList, AccountPasswordReset

from .views import (
    ActivityLog, ActivityLogDetail, Branding, BrandingLogo, OrganizationDetail, OrganizationDirectory,
    OrganizationLifecycle, OrganizationLogo, OwnOrganization, ZoneDashboard, ZoneProfile,
)

urlpatterns = [
    path("branding/", Branding.as_view()),
    path("branding/logo/", BrandingLogo.as_view()),
    path("organizations/me/", OwnOrganization.as_view()),
    path("zone/dashboard/", ZoneDashboard.as_view()),
    path("zone/profile/", ZoneProfile.as_view()),
    path("zone/activity/", ActivityLog.as_view()),
    path("zone/activity/<int:pk>/", ActivityLogDetail.as_view()),
]

for kind in ("cluster", "unit"):
    root = f"organizations/{kind}s/"
    detail = root + "<int:pk>/"
    associated = detail.replace("<int:pk>", "<int:organization_pk>") + "accounts/"
    scope = {"kind": kind}
    urlpatterns += [
        path(root, OrganizationDirectory.as_view(), scope),
        path(detail, OrganizationDetail.as_view(), scope),
        path(detail + "activity/", ActivityLog.as_view(), scope),
        path(detail + "logo/", OrganizationLogo.as_view(), scope),
        path(detail + "lifecycle/<str:action>/", OrganizationLifecycle.as_view(), scope),
        path(associated, AccountList.as_view(), scope),
        path(associated + "<int:pk>/", AccountDetail.as_view(), scope),
        path(associated + "<int:pk>/reset-password/", AccountPasswordReset.as_view(), scope),
    ]
