from collections.abc import Mapping

from django.conf import settings as django_settings
from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils.crypto import constant_time_compare, salted_hmac
from rest_framework import status
from rest_framework.exceptions import APIException, NotFound, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.account_views import AccountListPagination, locked_zone_actor
from accounts.models import AuditEvent, User
from accounts.permissions import PortalAccess, ZoneAccess
from accounts.security import audit, audit_details
from accounts.serializers import account_organization_access

from .logos import logo_response
from .models import Cluster, OrganizationStatus as Status, Unit, Zone, ZoneSettings
from .serializers import ClusterSerializer, UnitSerializer, ZoneSerializer, ZoneSettingsSerializer
from .services import audit_organization, revoke_organization_sessions

ORGANIZATIONS = {"cluster": (Cluster, ClusterSerializer), "unit": (Unit, UnitSerializer)}
TRANSITIONS = {
    "activate": ({Status.SUSPENDED}, Status.ACTIVE, "activated"),
    "suspend": ({Status.ACTIVE}, Status.SUSPENDED, "suspended"),
    "archive": ({Status.ACTIVE, Status.SUSPENDED}, Status.ARCHIVED, "archived"),
    "restore": ({Status.ARCHIVED}, Status.SUSPENDED, "restored"),
}
ADMIN_ACTIVITY = (
    Q(event__startswith="organization.") | Q(event__startswith="zone.") | Q(event__startswith="account.")
    | Q(event__startswith="committee.") | Q(event__startswith="activity_config.") | Q(event__startswith="event.") | Q(event__startswith="activity.")
    | Q(event__startswith="review.") | Q(event__startswith="points.")
    | Q(event__startswith="announcement.") | Q(event__startswith="report.")
    | Q(event__startswith="login.") | Q(event__startswith="password.") | Q(event="logout")
)


class Conflict(APIException):
    status_code = 409
    default_detail = "The affected organizations changed. Review the latest impact before confirming."


def records(kind, zone_id):
    if kind == "cluster":
        return Cluster.objects.filter(zone_id=zone_id)
    return Unit.objects.filter(cluster__zone_id=zone_id).select_related("cluster")


def paginate(view, request, queryset, serialize):
    paginator = AccountListPagination()
    page = paginator.paginate_queryset(queryset, request, view=view)
    return paginator.get_paginated_response(serialize(page))


class ZoneView(APIView):
    permission_classes = [ZoneAccess]


class OrganizationDirectory(ZoneView):
    def get(self, request, kind):
        queryset = records(kind, request.user.zone_id)
        params = request.query_params
        search = params.get("search", "").strip()[:150]
        status_filter = params.get("status", "")
        ordering = params.get("sort", "name")
        parent = params.get("cluster", "")
        if status_filter and status_filter not in Status.values:
            raise ValidationError({"status": "Select a valid status."})
        if ordering not in {"name", "-name", "code", "-code", "-updated_at"}:
            raise ValidationError({"sort": "Select a valid sort order."})
        if search:
            query = Q(name__icontains=search) | Q(code__icontains=search) | Q(contact_name__icontains=search)
            if kind == "unit":
                query |= Q(cluster__name__icontains=search)
            queryset = queryset.filter(query)
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        if parent:
            if kind != "unit" or not parent.isascii() or not parent.isdecimal() or len(parent) > 18:
                raise ValidationError({"cluster": "Select a valid Cluster."})
            queryset = queryset.filter(cluster_id=int(parent))
        serializer = ORGANIZATIONS[kind][1]
        return paginate(self, request, queryset.order_by(ordering, "pk"), lambda page: serializer(page, many=True).data)

    @transaction.atomic
    def post(self, request, kind):
        actor = locked_zone_actor(request.user)
        serializer = ORGANIZATIONS[kind][1](data=request.data)
        serializer.is_valid(raise_exception=True)
        if kind == "unit":
            parent = serializer.validated_data["cluster"]
            if parent.zone_id != actor.zone_id or parent.status != Status.ACTIVE:
                raise ValidationError({"cluster": "Select an active Cluster in this Zone."})
            record = serializer.save()
        else:
            record = serializer.save(zone_id=actor.zone_id)
        audit_organization(actor, record, "created")
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class OrganizationDetail(ZoneView):
    def get(self, request, kind, pk):
        record = get_object_or_404(records(kind, request.user.zone_id), pk=pk)
        data = dict(ORGANIZATIONS[kind][1](record).data)
        data["account_count"] = record.accounts.count()
        data["account_eligibility"] = account_organization_access(record)
        data["lifecycle_actions"] = [action for action in TRANSITIONS if not lifecycle_unavailable(record, action)]
        if record.status == Status.SUSPENDED:
            data["activation_unavailable_reason"] = lifecycle_unavailable(record, "activate")
        from committees.services import committee_summary
        data["committee"] = committee_summary(kind, record)
        if kind == "cluster":
            data["unit_count"] = record.units.count()
        return Response(data)

    @transaction.atomic
    def patch(self, request, kind, pk):
        actor = locked_zone_actor(request.user)
        record = get_object_or_404(records(kind, actor.zone_id), pk=pk)
        old_parent = record.cluster if kind == "unit" else None
        serializer = ORGANIZATIONS[kind][1](record, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        parent = serializer.validated_data.get("cluster", old_parent)
        reassigned = old_parent is not None and parent.pk != old_parent.pk
        if reassigned and (parent.zone_id != actor.zone_id or parent.status != Status.ACTIVE or record.status == Status.ARCHIVED):
            raise ValidationError({"cluster": "Restore archived Units before moving them and select an active Cluster."})
        serializer.save()
        if reassigned:
            revoke_organization_sessions(record)
            audit_organization(
                actor, record, "reassigned",
                from_cluster={"id": old_parent.pk, "name": old_parent.name},
                to_cluster={"id": parent.pk, "name": parent.name},
            )
        audit_organization(actor, record, "updated", fields=sorted(serializer.validated_data))
        return Response(serializer.data)


def lifecycle_unavailable(record, action):
    allowed, _, _ = TRANSITIONS[action]
    if record.status not in allowed:
        return "This action is unavailable for the current status."
    if isinstance(record, Unit) and action == "activate" and record.cluster.status != Status.ACTIVE:
        return "Activate the parent Cluster before activating this Unit."
    return ""


def lifecycle_impact(record, action):
    if action not in TRANSITIONS:
        raise NotFound()
    if reason := lifecycle_unavailable(record, action):
        raise ValidationError({"detail": reason})
    _, target, _ = TRANSITIONS[action]
    affected = [{"id": record.pk, "name": record.name, "code": record.code,
                 "kind": record._meta.model_name, "status": record.status}]
    if isinstance(record, Cluster):
        affected += [
            {"kind": "unit", **row} for row in record.units.order_by("pk").values("id", "name", "code", "status")
        ]
    # Sign the preview. The write must confirm exactly the set and states shown to the operator.
    token = salted_hmac("organizations.lifecycle", repr((action, affected)), algorithm="sha256").hexdigest()
    return {"affected": affected, "target_status": target, "token": token}


class OrganizationLifecycle(ZoneView):
    def get(self, request, kind, pk, action):
        record = get_object_or_404(records(kind, request.user.zone_id), pk=pk)
        return Response(lifecycle_impact(record, action))

    @transaction.atomic
    def post(self, request, kind, pk, action):
        actor = locked_zone_actor(request.user)
        record = get_object_or_404(records(kind, actor.zone_id), pk=pk)
        impact = lifecycle_impact(record, action)
        token = request.data.get("token") if isinstance(request.data, Mapping) else None
        if not isinstance(token, str) or not constant_time_compare(token, impact["token"]):
            raise Conflict()
        reason = request.data.get("reason", "")
        if not isinstance(reason, str) or not reason.strip() or len(reason) > 500:
            raise ValidationError({"reason": "Give a reason of up to 500 characters."})
        previous = record.status
        record.status = impact["target_status"]
        record.save(update_fields=("status", "updated_at"))
        if record.status != Status.ACTIVE:
            revoke_organization_sessions(record)
        audit_organization(actor, record, TRANSITIONS[action][2], from_status=previous, to_status=record.status, reason=reason.strip(),
                           affected_unit_ids=[row["id"] for row in impact["affected"] if row["kind"] == "unit" and kind == "cluster"])
        return Response(ORGANIZATIONS[kind][1](record).data)


def activity_row(entry):
    details = audit_details(entry.details)
    if "changes" in details:
        for field in ("summary", "description", "instructions", "guidelines", "references", "venue"):
            if field in details["changes"]:
                details["changes"][field] = {"redacted": True}
    return {
        "id": entry.pk, "event": entry.event, "created_at": entry.created_at,
        "actor": entry.actor.username if entry.actor else None,
        "account": entry.target.username if entry.target else None,
        "subject_type": entry.subject_type,
        "subject": entry.subject_label or (entry.target.username if entry.target else ""),
        "details": details,
    }


def activity_queryset():
    return AuditEvent.objects.filter(ADMIN_ACTIVITY).select_related("actor", "target")


class ActivityLog(ZoneView):
    def get(self, request, kind=None, pk=None):
        queryset = activity_queryset()
        if kind:
            get_object_or_404(records(kind, request.user.zone_id), pk=pk)
            scope = Q(subject_type=kind, subject_id=pk)
            if kind == "cluster":
                scope |= Q(subject_type="unit", event="organization.reassigned") & (
                    Q(details__contains={"from_cluster": {"id": pk}}) |
                    Q(details__contains={"to_cluster": {"id": pk}})
                )
            queryset = queryset.filter(scope)
        search = request.query_params.get("search", "").strip()[:150]
        category = request.query_params.get("category", "")
        if category:
            prefixes = {"organization": "organization.", "zone": "zone.", "account": "account.",
                        "committee": "committee.", "activity_config": "activity_config.", "event": "event.", "submission": "activity.",
                        "review": "review.", "points": "points.", "announcement": "announcement.", "report": "report."}
            if category == "security":
                queryset = queryset.filter(Q(event__startswith="login.") | Q(event__startswith="password.") | Q(event="logout"))
            elif category not in prefixes:
                raise ValidationError({"category": "Select a valid event category."})
            else:
                queryset = queryset.filter(event__startswith=prefixes[category])
        event = request.query_params.get("event", "").strip()[:32]
        if event:
            queryset = queryset.filter(event=event)
        if search:
            queryset = queryset.filter(Q(event__icontains=search) | Q(subject_label__icontains=search) |
                                       Q(actor__username__icontains=search) | Q(target__username__icontains=search) | Q(details__member_name__icontains=search))
        return paginate(self, request, queryset, lambda page: [activity_row(entry) for entry in page])


class ActivityLogDetail(ZoneView):
    def get(self, request, pk):
        return Response(activity_row(get_object_or_404(activity_queryset(), pk=pk)))


def status_counts(queryset):
    counts = queryset.aggregate(total=Count("pk"), **{
        value: Count("pk", filter=Q(status=value)) for value in Status.values
    })
    return counts


class ZoneDashboard(ZoneView):
    def get(self, request):
        clusters = records("cluster", request.user.zone_id)
        units = records("unit", request.user.zone_id)
        account_rows = User.objects.values("role").annotate(total=Count("pk"), active=Count("pk", filter=Q(is_active=True)))
        distribution = clusters.annotate(unit_count=Count("units"),
                                         accessible_units=Count("units", filter=Q(units__status=Status.ACTIVE, status=Status.ACTIVE)))
        return Response({
            "clusters": status_counts(clusters), "units": status_counts(units),
            "blocked_active_units": units.filter(status=Status.ACTIVE).exclude(cluster__status=Status.ACTIVE).count(),
            "accounts": {row["role"]: {"total": row["total"], "active": row["active"],
                                       "suspended": row["total"] - row["active"]} for row in account_rows},
            "distribution": list(distribution.order_by("-unit_count", "name", "pk")
                                 .values("id", "name", "status", "unit_count", "accessible_units")[:10]),
            "activity": [activity_row(entry) for entry in activity_queryset()[:8]],
        })


def own_organization_identity(user):
    record = user.organization
    serializer = ORGANIZATIONS[user.role][1]()
    return {
        "name": record.name, "code": record.code, "kind": user.role,
        "logo_url": serializer.get_logo_url(record),
        "parent_cluster_name": record.cluster.name if user.role == User.Role.UNIT else None,
    }


class OwnOrganization(APIView):
    permission_classes = [PortalAccess]

    def get(self, request):
        user = request.user
        if user.role not in ORGANIZATIONS:
            raise NotFound()
        data = dict(ORGANIZATIONS[user.role][1](user.organization).data)
        from committees.services import committee_summary
        data["committee"] = committee_summary(user.role, user.organization)
        for field in ("cluster", "cluster_name", "cluster_status"):
            data.pop(field, None)
        data.update(own_organization_identity(user))
        return Response(data)


class OrganizationLogo(APIView):
    permission_classes = [PortalAccess]

    def get(self, request, kind, pk):
        user = request.user
        if user.role == User.Role.ZONE:
            record = get_object_or_404(records(kind, user.zone_id), pk=pk)
        elif user.role == kind and user.organization.pk == pk:
            record = user.organization
        else:
            raise NotFound()
        return logo_response(record)


class ZoneProfile(ZoneView):
    def get(self, request):
        zone = request.user.zone
        settings = ZoneSettings.objects.filter(zone=zone).first() or ZoneSettings(
            zone=zone, timezone=django_settings.TIME_ZONE,
        )
        return Response({"profile": ZoneSerializer(zone).data, "settings": ZoneSettingsSerializer(settings).data})

    @transaction.atomic
    def patch(self, request):
        actor = locked_zone_actor(request.user)
        zone = actor.zone
        settings = ZoneSettings.objects.filter(zone=zone).first() or ZoneSettings(
            zone=zone, timezone=django_settings.TIME_ZONE,
        )
        if not isinstance(request.data, Mapping):
            raise ValidationError("Provide profile or settings fields.")
        fields = ZoneSettingsSerializer.Meta.fields
        profile_input = {key: request.data[key] for key in request.data if key not in fields}
        settings_input = {key: request.data[key] for key in request.data if key in fields}
        profile = ZoneSerializer(zone, data=profile_input, partial=True)
        config = ZoneSettingsSerializer(settings, data=settings_input, partial=True)
        profile.is_valid(raise_exception=True)
        config.is_valid(raise_exception=True)
        if profile_input:
            profile.save()
            audit_organization(actor, zone, "updated", fields=sorted(profile_input))
        if settings_input:
            config.save()
            audit("zone.settings_updated", actor=actor, subject_type="zone", subject_id=zone.pk,
                  subject_label=zone.name, details={"fields": sorted(settings_input)})
        return Response({"profile": profile.data, "settings": config.data})


class Branding(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        zone = Zone.objects.filter(singleton=True).first()
        if zone is None:
            return Response({})
        settings = ZoneSettings.objects.filter(zone=zone).first() or ZoneSettings(
            zone=zone, timezone=django_settings.TIME_ZONE,
        )
        return Response({
            "name": zone.name, "portal_title": settings.portal_title, "portal_description": settings.portal_description,
            "brand_color": settings.brand_color, "timezone": settings.timezone,
            "logo_url": ZoneSerializer(zone).data["logo_url"],
        })


class BrandingLogo(Branding):
    def get(self, request):
        return logo_response(get_object_or_404(Zone, singleton=True), public=True)
