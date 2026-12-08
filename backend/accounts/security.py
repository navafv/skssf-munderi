from datetime import UTC, datetime, timedelta
from ipaddress import ip_address
from secrets import randbelow, token_urlsafe

from django.conf import settings
from django.contrib.auth import SESSION_KEY, logout
from django.db import transaction
from django.http import JsonResponse
from django.shortcuts import redirect
from django.utils import timezone
from django.utils.crypto import salted_hmac
from django.utils.cache import patch_vary_headers
from django.utils.deprecation import MiddlewareMixin
from django.views.csrf import csrf_failure as django_csrf_failure
from rest_framework.authentication import SessionAuthentication
from rest_framework.exceptions import NotAuthenticated, PermissionDenied

from organizations.models import Zone

from .models import AuditEvent, LoginAttempt, User

WINDOW_SECONDS = settings.LOGIN_ATTEMPT_WINDOW


class PortalSessionAuthentication(SessionAuthentication):
    def authenticate_header(self, request):
        return "Session"

    def enforce_csrf(self, request):
        try:
            super().enforce_csrf(request)
        except PermissionDenied:
            raise PermissionDenied({"detail": "Security token expired. Please try again.", "code": "csrf_failed"}) from None


class PortalSecurityMiddleware(MiddlewareMixin):
    def process_request(self, request):
        if SESSION_KEY in request.session and (
            not request.user.is_authenticated or not request.user.has_active_organization()
        ):
            logout(request)
        if (
            request.path.startswith("/admin/")
            and request.path != "/admin/logout/"
            and request.user.is_authenticated
            and (request.user.must_change_password or request.user.role != User.Role.ZONE)
        ):
            return redirect("/account/password/" if request.user.must_change_password else "/dashboard")

    def process_response(self, request, response):
        if request.path.startswith(("/api/", "/admin/")):
            response["Cache-Control"] = "private, no-store"
            patch_vary_headers(response, ("Cookie",))
            response["Cross-Origin-Resource-Policy"] = "same-origin"
        return response


def csrf_failure(request, reason=""):
    if request.path.startswith("/api/"):
        return JsonResponse({"detail": "Security token expired. Please try again.", "code": "csrf_failed"}, status=403)
    return django_csrf_failure(request, reason=reason)


REDACTED_AUDIT_KEYS = {
    "password", "temporary_password", "new_password", "current_password", "token", "csrf_token",
    "session", "sessionid", "session_key", "secret", "internal_notes", "email", "phone", "contact",
    "organizer", "mobile", "whatsapp", "address", "caption",
}


def audit_details(value):
    if isinstance(value, dict):
        return {key: audit_details(item) for key, item in value.items() if key.casefold() not in REDACTED_AUDIT_KEYS}
    if isinstance(value, list):
        return [audit_details(item) for item in value]
    return value


def audit(event, *, actor=None, target=None, **context):
    if "details" in context:
        context["details"] = audit_details(context["details"])
    entry = AuditEvent.objects.create(event=event, actor=actor, target=target, **context)
    if event.startswith(("event.", "activity.", "review.", "points.")):
        from portal_updates.delivery import deliver_audit
        deliver_audit(entry)


def temporary_password(user):
    password = token_urlsafe(32)
    user.set_password(password)
    user.must_change_password = True
    return password


def client_address(request):
    address = request.META.get("REMOTE_ADDR", "")
    if settings.TRUST_LOOPBACK_PROXY and address in {"127.0.0.1", "::1"}:
        address = request.META.get("HTTP_X_REAL_IP", address)
    try:
        parsed = ip_address(address)
        return (getattr(parsed, "ipv4_mapped", None) or parsed).compressed
    except ValueError:
        return "unknown"


@transaction.atomic
def consume_attempt(subject, limit, window):
    key = salted_hmac("accounts.login-throttle", subject, algorithm="sha256").hexdigest()
    attempt, _ = LoginAttempt.objects.select_for_update().get_or_create(
        key=key, defaults={"window": window}
    )
    if attempt.window < window:
        attempt.window = window
        attempt.count = 0
    if attempt.count >= limit:
        return False
    attempt.count += 1
    attempt.save(update_fields=("window", "count"))
    return True


def throttle_window():
    start = int(timezone.now().timestamp()) // WINDOW_SECONDS * WINDOW_SECONDS
    return datetime.fromtimestamp(start, UTC)


def allow_login(request, username):
    window = throttle_window()
    if not consume_attempt(f"network:{client_address(request)}", settings.LOGIN_NETWORK_LIMIT, window):
        return False
    if randbelow(50) == 0:
        stale = LoginAttempt.objects.filter(window__lt=window - timedelta(days=1)).order_by("window").values("pk")[:250]
        LoginAttempt.objects.filter(pk__in=stale, window__lt=window - timedelta(days=1)).delete()
    return consume_attempt(f"account:{User.normalize_username(username).casefold()}", settings.LOGIN_ACCOUNT_LIMIT, window)


def lock_actor(request):
    # Share the Phase 5 Zone lock with account and organization changes.
    Zone.objects.select_for_update().get(singleton=True)
    previous = request.user
    actor = User.objects.select_for_update().get(pk=previous.pk)
    if (actor.session_version != previous.session_version or not actor.is_active
            or actor.must_change_password or not actor.has_active_organization()):
        raise NotAuthenticated()
    return actor


