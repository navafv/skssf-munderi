from django.urls import path

from .views import ActivityFile, ActivityMember, Directory, Options, Submission, UploadMedia

urlpatterns = [
    path("", Directory.as_view()),
    path("options/", Options.as_view()),
    path("<int:pk>/", ActivityMember.as_view()),
    path("<int:pk>/submit/", Submission.as_view()),
    path("<int:pk>/files/", UploadMedia.as_view()),
    path("<int:pk>/files/<str:source>/<int:media_id>/", ActivityFile.as_view()),
]
