from rest_framework.permissions import SAFE_METHODS
from rest_framework.views import APIView

from .permissions import PortalAccess, ZoneAccess


class PortalResource(APIView):
    """Authenticated reads, with writes checked by an explicit role permission."""

    write_permission = ZoneAccess

    def get_permissions(self):
        permission = PortalAccess if self.request.method in SAFE_METHODS else self.write_permission
        return [permission()]
