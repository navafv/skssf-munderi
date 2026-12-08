from django.urls import path

from . import announcements as a, reports as r, views as n

urlpatterns = [
    path("notifications/", n.Inbox.as_view()),
    path("notifications/badge/", n.Badge.as_view()),
    path("notifications/read/", n.ReadNotifications.as_view()),
    path("announcements/", a.Announcements.as_view()),
    path("announcements/<int:pk>/", a.AnnouncementDetail.as_view()),
    path("announcements/<int:pk>/actions/", a.AnnouncementActions.as_view()),
    path("announcements/<int:pk>/recipients/", a.AnnouncementRecipients.as_view()),
    path("announcements/<int:pk>/files/", a.AddAsset.as_view()),
    path("announcements/<int:pk>/files/<int:asset_id>/", a.AnnouncementFile.as_view()),
    path("reports/", r.ReportCatalog.as_view()),
    path("reports/<slug:key>/", r.Report.as_view()),
]
