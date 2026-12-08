from django.urls import path

from .views import Choices, RecordDetail, RecordList, WingLifecycle

urlpatterns = [
    path("choices/", Choices.as_view()),
    path("wings/<int:pk>/status/<str:action>/", WingLifecycle.as_view()),
]
for section in ("wings", "years"):
    urlpatterns += [
        path(f"{section}/", RecordList.as_view(), {"section": section}),
        path(f"{section}/<int:pk>/", RecordDetail.as_view(), {"section": section}),
    ]
