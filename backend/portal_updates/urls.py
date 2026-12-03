from django.urls import path

from . import announcements as a, reports as r, views as n

urlpatterns = [
    path("notifications/", n.Inbox.as_view()),
    path("notifications/badge/", n.Badge.as_view()),
    path("notifications/read-all/", n.ReadAll.as_view()),
    path("notifications/<int:pk>/read/", n.ReadNotice.as_view()),
    path("reminders/", n.ReminderSettings.as_view()),
    path("announcements/", a.Announcements.as_view()),
    path("announcements/new/", a.CreateAnnouncement.as_view()),
    path("announcements/targets/", a.TargetChoices.as_view()),
    path("announcements/<int:pk>/", a.AnnouncementDetail.as_view()),
    path("announcements/<int:pk>/edit/", a.EditAnnouncement.as_view()),
    path("announcements/<int:pk>/publish/", a.PublishAnnouncement.as_view()),
    path("announcements/<int:pk>/archive/", a.ArchiveAnnouncement.as_view()),
    path("announcements/<int:pk>/recipients/", a.AnnouncementRecipients.as_view()),
    path("announcements/<int:pk>/assets/", a.AddAsset.as_view()),
    path("announcements/<int:pk>/assets/<int:asset_id>/", a.AnnouncementFile.as_view()),
    path("reports/", r.ReportCatalog.as_view()),
    path("reports/<slug:key>/", r.Report.as_view()),
    path("reports/<slug:key>/<str:export>/", r.Report.as_view()),
]
