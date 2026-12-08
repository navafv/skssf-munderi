from django.urls import path

from .views import RecordDetail, RecordList

urlpatterns = [
    path("wings/", RecordList.as_view(), {"section": "wings"}),
    path("wings/<int:pk>/", RecordDetail.as_view(), {"section": "wings"}),
    path("reporting-years/", RecordList.as_view(), {"section": "years"}),
    path("reporting-years/<int:pk>/", RecordDetail.as_view(), {"section": "years"}),
]
