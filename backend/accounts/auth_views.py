from django.views.decorators.debug import sensitive_post_parameters, sensitive_variables
from django.conf import settings
from django.contrib.auth import login, logout, update_session_auth_hash
from django.contrib.auth.hashers import make_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import PermissionDenied, ValidationError as DjangoValidationError
from django.db import transaction
from django.middleware.csrf import get_token
from django.shortcuts import redirect
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_POST, require_safe
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.exceptions import NotAuthenticated, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .account_views import ACCOUNT_RELATIONS
from .models import User
from .permissions import ActiveSession
from .security import WINDOW_SECONDS, allow_login, audit, consume_attempt, throttle_window
from .serializers import AccountOutput, LoginInput, PasswordChangeInput


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def csrf(request):
    get_token(request._request)
    return Response(status=status.HTTP_204_NO_CONTENT)


@method_decorator(sensitive_post_parameters(), name="dispatch")
@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    @sensitive_variables()
    def post(self, request):
        supplied = LoginInput(data=request.data)
        supplied.is_valid(raise_exception=True)
        username = User.normalize_username(supplied.validated_data["username"])
        password = supplied.validated_data["password"]
        http_request = request._request
        if not allow_login(http_request, username):
            return Response(
                {"detail": "Too many sign-in attempts. Try again later."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
                headers={"Retry-After": str(WINDOW_SECONDS)},
            )
        with transaction.atomic():
            user = User.objects.select_related(*ACCOUNT_RELATIONS).select_for_update(of=("self",)).filter(username=username).first()
            if user is None:
                make_password(password)
            elif user.check_password(password) and user.is_active and user.has_active_organization():
                login(http_request, user, backend="django.contrib.auth.backends.ModelBackend")
                audit("login.succeeded", actor=user)
                return Response(AccountOutput(user).data)
            audit("login.failed")
        return Response(
            {"detail": "Invalid username or password."},
            status=status.HTTP_401_UNAUTHORIZED,
        )


@api_view(["GET"])
@permission_classes([ActiveSession])
def current_user(request):
    return Response(AccountOutput(request.user).data)


@api_view(["POST"])
@permission_classes([ActiveSession])
def logout_view(request):
    audit("logout", actor=request.user)
    logout(request._request)
    return Response(status=status.HTTP_204_NO_CONTENT)


@sensitive_post_parameters()
@api_view(["POST"])
@permission_classes([ActiveSession])
def change_password(request):
    supplied = PasswordChangeInput(data=request.data)
    supplied.is_valid(raise_exception=True)
    if not consume_attempt(f"password-change:{request.user.pk}", settings.PASSWORD_CHECK_LIMIT, throttle_window()):
        return Response({"detail": "Too many password checks. Try again later."},
                        status=429, headers={"Retry-After": str(WINDOW_SECONDS)})
    return save_password(request, supplied.validated_data)


@transaction.atomic
@sensitive_variables()
def save_password(request, values):
    user = User.objects.select_related(*ACCOUNT_RELATIONS).select_for_update(of=("self",)).get(pk=request.user.pk)
    if (
        not user.is_active
        or not user.has_active_organization()
        or user.session_version != request.user.session_version
    ):
        raise NotAuthenticated()
    current = values["current_password"]
    new = values["new_password"]
    if not user.check_password(current):
        audit("password.check_failed", actor=user)
        return Response({"current_password": ["The current password is incorrect."]}, status=status.HTTP_400_BAD_REQUEST)
    if current == new:
        raise ValidationError({"new_password": "Choose a different password."})
    try:
        validate_password(new, user)
    except DjangoValidationError as error:
        raise ValidationError({"new_password": error.messages}) from error
    user.set_password(new)
    user.must_change_password = False
    user.session_version += 1
    user.save(update_fields=("password", "must_change_password", "session_version"))
    update_session_auth_hash(request._request, user)
    audit("password.changed", actor=user)
    return Response(AccountOutput(user).data)


@require_safe
def admin_login(request):
    if request.user.is_authenticated:
        if request.user.is_staff and request.user.role == User.Role.ZONE:
            return redirect("/admin/")
        raise PermissionDenied
    return redirect("/login?admin=1")


@require_POST
def admin_logout(request):
    if request.user.is_authenticated:
        audit("logout", actor=request.user)
    logout(request)
    return redirect("/login")
