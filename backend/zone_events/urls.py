from django.urls import path

from .organization import AssignedEventUpdates
from .views import AddAsset, EventActions, EventDetail, EventFile, EventList, RecipientDirectory, WithdrawRecipient

urlpatterns = [
    path("", EventList.as_view()),
    path("<int:pk>/", EventDetail.as_view()),
    path("<int:pk>/actions/", EventActions.as_view()),
    path("<int:pk>/assignments/", RecipientDirectory.as_view()),
    path("<int:pk>/assignments/<int:assignment_id>/", WithdrawRecipient.as_view()),
    path("<int:pk>/files/", AddAsset.as_view()),
    path("<int:pk>/files/<int:asset_id>/", EventFile.as_view()),
    path("<int:pk>/updates/", AssignedEventUpdates.as_view()),
]
