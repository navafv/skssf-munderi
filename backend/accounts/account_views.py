from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.hashers import UNUSABLE_PASSWORD_PREFIX
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import NotAuthenticated, NotFound, PermissionDenied, ValidationError
from django.views.decorators.debug import sensitive_post_parameters, sensitive_variables
from django.utils.decorators import method_decorator
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from activity_config.services import eligible_querysets
from organizations.models import Cluster, OrganizationStatus, Unit, Zone

from .models import User, organization_access_issue
from .permissions import ZoneAccess
from .security import audit
from .serializers import AccountInput, ManagedAccountOutput, TemporaryPasswordInput, account_organization_access

ORGANIZATIONS = {User.Role.ZONE: Zone, User.Role.CLUSTER: Cluster, User.Role.UNIT: Unit}
ACCOUNT_RELATIONS = ("zone", "cluster__zone", "unit__cluster__zone")


def locked_zone_actor(user):
    # Serialize administrative mutations, including simultaneous attempts to remove the last Zone account.
    Zone.objects.select_for_update().get(pk=user.zone_id)
    actor = User.objects.select_related(*ACCOUNT_RELATIONS).select_for_update(of=("self",)).get(pk=user.pk)
    if (
        actor.session_version != user.session_version
        or not actor.is_active
        or not actor.has_active_organization()
        or actor.must_change_password
    ):
        raise NotAuthenticated()
    if actor.role != User.Role.ZONE:
        raise PermissionDenied("Zone access is required.")
    return actor


def manageable_account(actor, pk):
    target = get_object_or_404(User.objects.select_for_update(), pk=pk)
    if target.has_django_privileges and not actor.is_superuser:
        raise PermissionDenied("Only a Django superuser can manage this account.")
    return target


def active_administrators():
    return User.objects.filter(role=User.Role.ZONE, is_active=True).exclude(
        Q(password="") | Q(password__startswith=UNUSABLE_PASSWORD_PREFIX)
    )


def managed_accounts(instance, actor, scope, *, many=False):
    # Two usable administrator IDs suffice to check every row on a page.
    context = {"actor": actor, "scoped": bool(scope), "admin_ids": list(
        active_administrators().order_by("pk").values_list("pk", flat=True)[:2]
    )}
    return ManagedAccountOutput(instance, many=many, context=context).data


def organization_scope(actor, kind, pk):
    if kind is None:
        return {}
    lookup = {"zone_id": actor.zone_id} if kind == "cluster" else {"cluster__zone_id": actor.zone_id}
    get_object_or_404(ORGANIZATIONS[kind], pk=pk, **lookup)
    return {f"{kind}_id": pk, "role": kind}


def enforce_account_scope(target, fields, scope):
    if not scope:
        return
    role = scope["role"]
    pk = scope[f"{role}_id"]
    if target is not None and (target.role != role or getattr(target, f"{role}_id") != pk):
        raise NotFound()
    if fields.get("role", role) != role or fields.get("organization_id", pk) != pk:
        raise ValidationError({"detail": "This account must belong to the selected organization."})
    fields.update(role=role, organization_id=pk)


def account_context(user):
    return {"subject_type": user.role, "subject_id": user.organization.pk,
            "subject_label": user.organization.name}


def update_account(user, fields):
    role = fields.pop("role", user.role)
    organization_id = fields.pop("organization_id", getattr(user, f"{user.role}_id", None))
    organization = ORGANIZATIONS[role].objects.filter(pk=organization_id).first()
    if organization is None:
        raise ValidationError({"organization_id": "Select a valid organization for this role."})
    for field, value in fields.items():
        setattr(user, field, value)
    user.role = role
    for field in ORGANIZATIONS:
        setattr(user, field, organization if field == role else None)
    if user.is_active and (reason := organization_access_issue(organization)):
        raise ValidationError({"organization_id": reason})


def save_account(user):
    try:
        user.full_clean()
    except DjangoValidationError as error:
        raise ValidationError(error.message_dict) from error
    user.save()


class AccountListPagination(PageNumberPagination):
    page_size = 20


@sensitive_variables()
def set_temporary_password(user, password):
    if not password or len(set(password)) < 12:
        raise ValidationError({"temporary_password": "Generate a strong temporary password before continuing."})
    try:
        validate_password(password, user)
    except DjangoValidationError as error:
        raise ValidationError({"temporary_password": error.messages}) from error
    user.set_password(password)
    user.must_change_password = True


@method_decorator(sensitive_post_parameters(), name="dispatch")
class ZoneAccountsView(APIView):
    permission_classes = [ZoneAccess]


class AccountList(ZoneAccountsView):
    def get(self, request, kind=None, organization_pk=None):
        scope = organization_scope(request.user, kind, organization_pk)
        queryset = User.objects.filter(**scope).select_related(*ACCOUNT_RELATIONS).order_by("username", "pk")
        search = request.query_params.get("search", "").strip()[:150]
        role = request.query_params.get("role", "")
        active = request.query_params.get("active", "")
        if role and role not in User.Role.values:
            raise ValidationError({"role": "Select a valid role."})
        if active and active not in {"true", "false"}:
            raise ValidationError({"active": "Select a valid account status."})
        if search:
            queryset = queryset.filter(
                Q(username__icontains=search) | Q(email__icontains=search)
                | Q(first_name__icontains=search) | Q(last_name__icontains=search)
            )
        if role:
            queryset = queryset.filter(role=role)
        if active:
            queryset = queryset.filter(is_active=(active == "true"))
        paginator = AccountListPagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        return paginator.get_paginated_response(managed_accounts(page, request.user, scope, many=True))

    @transaction.atomic
    @sensitive_variables()
    def post(self, request, kind=None, organization_pk=None):
        actor = locked_zone_actor(request.user)
        scope = organization_scope(actor, kind, organization_pk)
        supplied = AccountInput(data=request.data)
        supplied.is_valid(raise_exception=True)
        user = User()
        fields = dict(supplied.validated_data)
        password = fields.pop("temporary_password", None)
        fields.pop("reason", None)
        enforce_account_scope(None, fields, scope)
        update_account(user, fields)
        set_temporary_password(user, password)
        save_account(user)
        audit("account.created", actor=actor, target=user, **account_context(user))
        return Response(
            {"account": managed_accounts(user, actor, scope)},
            status=status.HTTP_201_CREATED,
        )


class AccountDetail(ZoneAccountsView):
    @transaction.atomic
    def patch(self, request, pk, kind=None, organization_pk=None):
        actor = locked_zone_actor(request.user)
        scope = organization_scope(actor, kind, organization_pk)
        target = manageable_account(actor, pk)
        supplied = AccountInput(data=request.data, partial=True)
        supplied.is_valid(raise_exception=True)
        if not supplied.validated_data:
            raise ValidationError("Provide at least one account field.")
        if "role" in supplied.validated_data and supplied.validated_data["role"] != target.role:
            if target.has_django_privileges:
                raise ValidationError({"role": "Django staff and superuser privileges require the Zone role."})
            if "organization_id" not in supplied.validated_data:
                raise ValidationError({"organization_id": "Select an organization for the new role."})
        before = (target.username, target.email, target.role, target.organization.pk, target.is_active)
        previous_context = account_context(target)
        fields = dict(supplied.validated_data)
        if "temporary_password" in fields:
            raise ValidationError({"temporary_password": "Use the separate password reset action."})
        reason = fields.pop("reason", "")
        if target.is_active and fields.get("is_active") is False and not reason:
            raise ValidationError({"reason": "Give a reason for suspending this account."})
        enforce_account_scope(target, fields, scope)
        update_account(target, fields)
        if before[2] == User.Role.ZONE and before[4] and (target.role != User.Role.ZONE or not target.is_active):
            if not active_administrators().exclude(pk=target.pk).exists():
                raise ValidationError({"detail": "Keep at least one active administrative Zone account."})
        after = (target.username, target.email, target.role, target.organization.pk, target.is_active)
        if before != after:
            target.session_version += 1
        save_account(target)
        event = "account.updated"
        if before[4] != target.is_active:
            event = "account.activated" if target.is_active else "account.suspended"
        context = account_context(target)
        changes = sorted(set(supplied.validated_data) - {"reason"})
        audit(event, actor=actor, target=target, **context,
              details={"fields": changes, **({"reason": reason} if reason else {})})
        if (before[2], before[3]) != (after[2], after[3]):
            audit("account.reassigned", actor=actor, target=target, **previous_context,
                  details={"to_organization": context["subject_label"]})
        return Response(managed_accounts(target, actor, scope))


class AccountPasswordReset(ZoneAccountsView):
    @transaction.atomic
    @sensitive_variables()
    def post(self, request, pk, kind=None, organization_pk=None):
        actor = locked_zone_actor(request.user)
        scope = organization_scope(actor, kind, organization_pk)
        if pk == actor.pk:
            raise ValidationError({"detail": "Use account settings to change your own password."})
        target = manageable_account(actor, pk)
        enforce_account_scope(target, {}, scope)
        supplied = TemporaryPasswordInput(data=request.data)
        supplied.is_valid(raise_exception=True)
        set_temporary_password(target, supplied.validated_data["temporary_password"])
        target.session_version += 1
        target.save(update_fields=("password", "must_change_password", "session_version"))
        audit("account.password_reset", actor=actor, target=target, **account_context(target),
              details={"reason": supplied.validated_data["reason"]})
        return Response(status=status.HTTP_204_NO_CONTENT)


class AccountOrganizations(ZoneAccountsView):
    def get(self, request):
        kind = request.query_params.get("role")
        if kind not in ORGANIZATIONS:
            raise ValidationError({"role": "Choose a role."})
        search = request.query_params.get("search", "").strip()[:150]
        assignment = request.query_params.get("account_assignment", "")
        if assignment not in {"", "active", "inactive"}:
            raise ValidationError({"account_assignment": "Choose active or inactive account assignment."})
        queryset = ORGANIZATIONS[kind].objects.all()
        if assignment == "active":
            queryset = (queryset.filter(status=OrganizationStatus.ACTIVE) if kind == User.Role.ZONE
                        else eligible_querysets(kind)[f"{kind}s"])
        if search:
            queryset = queryset.filter(Q(name__icontains=search) | Q(code__icontains=search))
        queryset = queryset.order_by("name", "pk")
        paginator = AccountListPagination()
        fields = ("id", "name", "code", "status")
        if not assignment:
            return paginator.get_paginated_response(list(
                paginator.paginate_queryset(queryset.values(*fields), request, view=self)
            ))
        if kind == User.Role.UNIT:
            queryset = queryset.select_related("cluster__zone")
        elif kind == User.Role.CLUSTER:
            queryset = queryset.select_related("zone")
        page = paginator.paginate_queryset(queryset, request, view=self)
        return paginator.get_paginated_response([
            {**{field: getattr(org, field) for field in fields}, "role": kind,
             **account_organization_access(org)} for org in page
        ])
