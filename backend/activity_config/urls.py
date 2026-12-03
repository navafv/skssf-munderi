from django.urls import path

from .views import (
    AdminOptions, Choices, PolicyDetail, PolicyHistory, PolicyList, RecordDetail,
    RecordLifecycle, RecordList, WingLogo,
)

urlpatterns = [
    path("choices/", Choices.as_view()),
    path("options/", AdminOptions.as_view()),
    path("wing-logos/<int:pk>/", WingLogo.as_view()),
]

for section in ("wings", "categories", "periods"):
    urls = {"section": section}
    urlpatterns += [
        path(f"{section}/", RecordList.as_view(), urls),
        path(f"{section}/<int:pk>/", RecordDetail.as_view(), urls),
        path(f"{section}/<int:pk>/status/<str:action>/", RecordLifecycle.as_view(), urls),
    ]

for section in ("scoring", "submissions"):
    urls = {"section": section}
    urlpatterns += [
        path(f"{section}/", PolicyList.as_view(), urls),
        path(f"{section}/<int:pk>/", PolicyDetail.as_view(), urls),
        path(f"{section}/<int:pk>/revisions/", PolicyHistory.as_view(), urls),
    ]
