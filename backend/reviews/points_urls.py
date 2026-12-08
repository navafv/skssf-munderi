from django.urls import path

from .points_views import Ledger, Options, ReversalPreview

urlpatterns = [
    path("", Ledger.as_view()),
    path("options/", Options.as_view()),
    path("<int:pk>/reverse/", ReversalPreview.as_view()),
]
