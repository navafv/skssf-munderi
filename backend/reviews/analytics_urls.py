from django.urls import path

from .analytics_views import Comparison, EventPerformance, Options, Performance, RankingLogo, Rankings

urlpatterns = [
    path("rankings/", Rankings.as_view()),
    path("rankings/<str:kind>/<int:pk>/logo/", RankingLogo.as_view()),
    path("options/", Options.as_view()),
    path("performance/", Performance.as_view()),
    path("events/<int:pk>/", EventPerformance.as_view()),
    path("compare/", Comparison.as_view()),
]
