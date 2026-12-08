from django.urls import path

from .review_views import Reviews, RevisionDetail, Revisions

urlpatterns = [
    path("<int:pk>/reviews/", Reviews.as_view()),
    path("<int:pk>/revisions/", Revisions.as_view()),
    path("<int:pk>/revisions/<int:number>/", RevisionDetail.as_view()),
]
