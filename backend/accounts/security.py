from datetime import UTC, datetime, timedelta
from ipaddress import ip_address
from secrets import token_urlsafe

from django.conf import settings
from django.contrib.auth import SESSION_KEY, logout
from django.db import transaction
from django.http import JsonResponse
from django.shortcuts import redirect
from django.utils import timezone
from django.utils.crypto import salted_hmac
from django.utils.deprecation import MiddlewareMixin
from django.views.csrf import csrf_failure as django_csrf_failure
from rest_framework.authentication import SessionAuthentication

from .models import AuditEvent, LoginAttempt, User

WINDOW_SECONDS = 900


class PortalSessionAuthentication(SessionAuthentication):
    def authenticate_header(self, request):
        return "Session"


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
            and request.user.must_change_password
        ):
            return redirect("/account/password/")

    def process_response(self, request, response):
        if request.path.startswith(("/api/auth/", "/api/accounts/", "/api/organizations/", "/api/zone/", "/api/committees/", "/api/activity-config/", "/api/events/", "/api/activities/")):
            response["Cache-Control"] = "no-store"
        return response


def csrf_failure(request, reason=""):
    if request.path.startswith("/api/"):
        return JsonResponse({"detail": "Security token invalid. Reload the page and try again."}, status=403)
    return django_csrf_failure(request, reason=reason)


def audit(event, *, actor=None, target=None, **context):
    entry = AuditEvent.objects.create(event=event, actor=actor, target=target, **context)
    if event.startswith(("event.", "activity.", "review.", "points.", "committee.term_")):
        from portal_updates.delivery import deliver_audit
        deliver_audit(entry)


def temporary_password(user):
    password = token_urlsafe(24)
    user.set_password(password)
    user.must_change_password = True
    return password


def client_address(request):
    address = request.META.get("REMOTE_ADDR", "")
    if not settings.DEBUG and address in {"127.0.0.1", "::1"}:
        address = request.META.get("HTTP_X_REAL_IP", address)
    try:
        return ip_address(address).compressed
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


def allow_login(request, username):
    start = int(timezone.now().timestamp()) // WINDOW_SECONDS * WINDOW_SECONDS
    window = datetime.fromtimestamp(start, UTC)
    if not consume_attempt(f"network:{client_address(request)}", 50, window):
        return False
    LoginAttempt.objects.filter(window__lt=window - timedelta(days=1)).delete()
    return consume_attempt(f"account:{User.normalize_username(username).casefold()}", 8, window)
