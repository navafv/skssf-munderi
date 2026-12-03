from django.urls import path

from .views import (
    DesignationConfiguration, MemberDetail, MemberDirectory, MemberLifecycle, MemberPhoto, Options,
    TermConfiguration, TermLifecycle, Transition,
)

urlpatterns = [
    path("options/", Options.as_view()),
    path("terms/", TermConfiguration.as_view()),
    path("terms/<int:pk>/", TermConfiguration.as_view()),
    path("terms/<int:pk>/<str:action>/", TermLifecycle.as_view()),
    path("designations/", DesignationConfiguration.as_view()),
    path("designations/<int:pk>/", DesignationConfiguration.as_view()),
    path("members/", MemberDirectory.as_view()),
    path("members/<int:pk>/", MemberDetail.as_view()),
    path("members/<int:pk>/photo/", MemberPhoto.as_view()),
    path("members/<int:pk>/<str:action>/", MemberLifecycle.as_view()),
    path("transition/<str:action>/", Transition.as_view()),
]
