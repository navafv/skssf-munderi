from django.urls import path

from .points_views import AdjustmentPreview, Ledger, Options, PostAdjustment, ReversalPreview

urlpatterns = [
    path("", Ledger.as_view()),
    path("options/", Options.as_view()),
    path("preview/", AdjustmentPreview.as_view()),
    path("post/", PostAdjustment.as_view()),
    path("<int:pk>/reverse/preview/", ReversalPreview.as_view()),
]
