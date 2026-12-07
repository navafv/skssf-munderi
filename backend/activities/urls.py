from django.urls import path

from .views import (
    AssignedEventChoices, Detail, Directory, DownloadMedia, ManageDraft, ManageMedia, Options, StartDraft, Submission,
    UploadMedia, ZoneSubmissionStats,
)

urlpatterns = [
    path("", Directory.as_view()),
    path("options/", Options.as_view()),
    path("event-options/", AssignedEventChoices.as_view()),
    path("start/", StartDraft.as_view()),
    path("zone/statistics/", ZoneSubmissionStats.as_view()),
    path("<int:pk>/", Detail.as_view()),
    path("<int:pk>/draft/", ManageDraft.as_view()),
    path("<int:pk>/submit/", Submission.as_view()),
    path("<int:pk>/media/", UploadMedia.as_view()),
    path("<int:pk>/media/<int:media_id>/", ManageMedia.as_view()),
    path("<int:pk>/media/<int:media_id>/download/", DownloadMedia.as_view()),
]
