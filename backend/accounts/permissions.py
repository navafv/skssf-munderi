from django.db.models import Q
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission

from .models import User


class ActiveSession(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return (user.is_authenticated and user.is_active and user.role in User.Role.values
                and user.has_active_organization())


class PortalAccess(ActiveSession):
    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        if request.user.must_change_password:
            raise PermissionDenied({
                "detail": "Change your temporary password to continue.",
                "code": "password_change_required",
            })
        return True


class ZoneAccess(PortalAccess):
    message = "Zone access is required."

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role == User.Role.ZONE


def scope_to_organization(queryset, user, *, authorized_shared=None):
    """Scope records with role-named ownership FKs and an optional server-defined sharing predicate."""
    if not user.is_authenticated or not user.is_active or user.must_change_password or not user.has_active_organization():
        return queryset.none()
    if user.role == User.Role.ZONE:
        return queryset
    field = f"{user.role}_id"
    scope = Q(**{field: getattr(user, field)})
    if authorized_shared is not None:
        scope |= authorized_shared
    return queryset.filter(scope).distinct()


class OrganizationAccess(PortalAccess):
    def has_object_permission(self, request, view, obj):
        shared = getattr(view, "get_authorized_shared", None)
        return scope_to_organization(
            obj.__class__._default_manager.filter(pk=obj.pk),
            request.user,
            authorized_shared=shared(request) if shared is not None else None,
        ).exists()
