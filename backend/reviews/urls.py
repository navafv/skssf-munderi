from django.urls import path

from . import correction_views as correction
from . import review_views as review

urlpatterns = [
    path("<int:pk>/review/", review.ReviewSummary.as_view()),
    path("<int:pk>/review/history/", review.DecisionHistory.as_view()),
    path("<int:pk>/review/preview/", review.DecisionPreview.as_view()),
    path("<int:pk>/review/decide/", review.Decide.as_view()),
    path("<int:pk>/revisions/", review.Revisions.as_view()),
    path("<int:pk>/revisions/<int:number>/", review.RevisionDetail.as_view()),
    path("<int:pk>/revisions/media/<int:media_id>/download/", review.RevisionDownload.as_view()),
    path("<int:pk>/correction/", correction.Correction.as_view()),
    path("<int:pk>/correction/submit/", correction.Resubmit.as_view()),
    path("<int:pk>/correction/media/", correction.Upload.as_view()),
    path("<int:pk>/correction/media/<int:media_id>/", correction.EditMedia.as_view()),
    path("<int:pk>/correction/media/<int:media_id>/download/", correction.Download.as_view()),
]
