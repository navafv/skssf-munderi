import re

from django.conf import settings
from django.http import JsonResponse
from django.views.defaults import bad_request, page_not_found, permission_denied, server_error


class ProxyHeaders:
    """Accept the scheme from the configured edge and trust client IPs only on loopback."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if settings.RENDER_WEB:
            request.META.pop("HTTP_X_REAL_IP", None)
            if request.META.get("HTTP_X_FORWARDED_PROTO") != "https":
                request.META.pop("HTTP_X_FORWARDED_PROTO", None)
        elif (not settings.TRUST_LOOPBACK_PROXY
                or request.META.get("REMOTE_ADDR") not in {"127.0.0.1", "::1"}):
            for key in ("HTTP_X_FORWARDED_PROTO", "HTTP_X_REAL_IP"):
                request.META.pop(key, None)
        return self.get_response(request)


def api_error(request, status, detail):
    if request.path.startswith("/api/"):
        response = JsonResponse({"detail": detail}, status=status)
        response["Cache-Control"] = "private, no-store"
        return response


def not_found(request, exception):
    return api_error(request, 404, "Record or endpoint not found.") or page_not_found(request, exception)


def forbidden(request, exception):
    return api_error(request, 403, "Access denied.") or permission_denied(request, exception)


def invalid_request(request, exception):
    return api_error(request, 400, "Invalid request.") or bad_request(request, exception)


def failure(request):
    return api_error(request, 500, "The portal could not complete this request.") or server_error(request)


def portal_exception_handler(exc, context):
    from rest_framework.views import exception_handler

    response = exception_handler(exc, context)
    if response is not None and response.status_code >= 500:
        response.data = {"detail": "The portal could not complete this request."}
    return response


class StatusLoggingFilter:
    """Format operational failures without request bodies, tracebacks or URL parameters."""

    def filter(self, record):
        request = getattr(record, "request", None)
        method = getattr(request, "method", "")
        if not isinstance(method, str) or not re.fullmatch(r"[A-Z]{1,12}", method):
            method = "-"
        match = getattr(request, "resolver_match", None)
        route = getattr(match, "route", None) or "-"
        record.msg = "%s %s %s"
        record.args = (getattr(record, "status_code", "-"), method, route)
        record.exc_info = record.exc_text = record.stack_info = None
        return True
