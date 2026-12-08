from django.urls import path

from .analytics_views import Comparison, Options, Performance

urlpatterns = [
    path("options/", Options.as_view()),
    path("summary/", Performance.as_view()),
    path("compare/", Comparison.as_view()),
]
