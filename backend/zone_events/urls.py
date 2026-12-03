from django.urls import path
from .organization import AssignedEventOptions, AssignedEventUpdates, OrganizationDashboard

from .views import (
    AddAsset, AssetDownload, CreateEvent, DuplicateEvent, EditEvent, EligibleOrganizations, EventCalendar,
    EventDashboard, EventDetail, EventHistory, EventLifecycle, EventList, EventOptions, ExtendDeadline,
    ManageAsset, Publication, RecipientDirectory, WithdrawRecipient,
)

urlpatterns = [
    path("", EventList.as_view()),
    path("create/", CreateEvent.as_view()),
    path("options/", EventOptions.as_view()),
    path("assigned/options/", AssignedEventOptions.as_view()),
    path("assigned/dashboard/", OrganizationDashboard.as_view()),
    path("eligible-organizations/", EligibleOrganizations.as_view()),
    path("dashboard/", EventDashboard.as_view()),
    path("calendar/", EventCalendar.as_view()),
    path("<int:pk>/", EventDetail.as_view()),
    path("<int:pk>/updates/", AssignedEventUpdates.as_view()),
    path("<int:pk>/edit/", EditEvent.as_view()),
    path("<int:pk>/duplicate/", DuplicateEvent.as_view()),
    path("<int:pk>/publication/", Publication.as_view()),
    path("<int:pk>/lifecycle/<str:action>/", EventLifecycle.as_view()),
    path("<int:pk>/extend-deadline/", ExtendDeadline.as_view()),
    path("<int:pk>/recipients/", RecipientDirectory.as_view()),
    path("<int:pk>/recipients/<int:assignment_id>/withdraw/", WithdrawRecipient.as_view()),
    path("<int:pk>/assets/", AddAsset.as_view()),
    path("<int:pk>/assets/<int:asset_id>/", ManageAsset.as_view()),
    path("<int:pk>/assets/<int:asset_id>/download/", AssetDownload.as_view()),
    path("<int:pk>/history/", EventHistory.as_view()),
]
