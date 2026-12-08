from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import PortalAccess
from organizations.views import ZoneDashboard
from portal_updates.announcements import visible_announcements
from portal_updates.models import Announcement
from reviews.analytics_views import Performance
from zone_events.organization import OrganizationDashboard


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def health(request):
    return Response({"status": "ok"})


class Dashboard(APIView):
    permission_classes = [PortalAccess]

    def get(self, request):
        actor = request.user
        view = ZoneDashboard if actor.role == User.Role.ZONE else OrganizationDashboard
        response = view().get(request)
        response.data["performance"] = Performance().performance(request, dashboard=True).data
        response.data["announcements"] = list(
            visible_announcements(actor).filter(status=Announcement.Status.PUBLISHED)
            .values("id", "title", "status", "visible_at")[:3]
        )
        return response
