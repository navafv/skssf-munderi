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
from accounts.api import PortalResource
from accounts.models import AuditEvent, User
from accounts.permissions import ZoneAccess
from accounts.security import audit_details
from accounts.serializers import account_organization_access
from activity_config.services import eligible_querysets
from config.inputs import optional_id

from .models import Cluster, OrganizationStatus as Status, Unit, Zone
from .serializers import ClusterSerializer, UnitSerializer, ZoneSerializer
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
        return Cluster.objects.filter(zone_id=zone_id).select_related("zone")
    if kind == "unit":
        return Unit.objects.filter(cluster__zone_id=zone_id).select_related("cluster__zone")
    raise NotFound()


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
        picker = params.get("choice", "")
        if picker not in {"", "eligible", "all"}:
            raise ValidationError({"choice": "Select eligible or all organizations."})
        if picker == "eligible":
            queryset = queryset.filter(pk__in=eligible_querysets(kind)[f"{kind}s"].values("pk"))
        ordering = params.get("sort", "name")
        parent = params.get("cluster", "")
        if status_filter and status_filter not in Status.values:
            raise ValidationError({"status": "Select a valid status."})
        if ordering not in {"name", "-name", "code", "-code", "-updated_at"}:
            raise ValidationError({"sort": "Select a valid sort order."})
        if search:
            query = Q(name__icontains=search) | Q(code__icontains=search)
            if kind == "unit":
                query |= Q(cluster__name__icontains=search)
            queryset = queryset.filter(query)
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        if parent:
            if kind != "unit" or not parent.isascii() or not parent.isdecimal() or len(parent) > 18:
                raise ValidationError({"cluster": "Select a valid Cluster."})
            queryset = queryset.filter(cluster_id=int(parent))
        queryset = queryset.order_by(ordering, "pk")
        if picker:
            return paginate(self, request, queryset, lambda page: [
                {"id": row.pk, "name": row.name, "code": row.code, "status": row.status,
                 **({"cluster_id": row.cluster_id, "cluster__name": row.cluster.name} if kind == "unit" else {}),
                 **account_organization_access(row)}
                for row in page
            ])
        serializer = ORGANIZATIONS[kind][1]
        return paginate(self, request, queryset, lambda page: serializer(page, many=True).data)

    @transaction.atomic
    def post(self, request, kind):
        actor = locked_zone_actor(request.user)
        records(kind, actor.zone_id)  # Validate the organization kind even on writes.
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
    def get(self, request, kind, pk):
        action = request.query_params.get("action")
        record = get_object_or_404(records(kind, request.user.zone_id), pk=pk)
        return Response(lifecycle_impact(record, action))

    @transaction.atomic
    def post(self, request, kind, pk):
        action = request.data.get("action") if isinstance(request.data, Mapping) else None
        if not isinstance(action, str):
            raise ValidationError({"action": "Select a lifecycle action."})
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
    retired = entry.event.startswith("committee.")
    details = {} if retired else audit_details(entry.details)
    if "changes" in details:
        for field in ("summary", "description", "instructions", "guidelines", "references", "venue"):
            if field in details["changes"]:
                details["changes"][field] = {"redacted": True}
    return {
        "id": entry.pk, "event": entry.event, "created_at": entry.created_at,
        "actor": entry.actor.username if entry.actor else None,
        "account": entry.target.username if entry.target else None,
        "subject_type": entry.subject_type,
        "subject": "Historical committee action" if retired else entry.subject_label or (entry.target.username if entry.target else ""),
        "details": details,
    }


def activity_queryset():
    return AuditEvent.objects.filter(ADMIN_ACTIVITY).select_related("actor", "target")


class ActivityLog(ZoneView):
    def get(self, request):
        queryset = activity_queryset()
        kind = request.query_params.get("subject_type")
        pk = optional_id(request.query_params.get("subject"), "subject")
        if bool(kind) != bool(pk):
            raise ValidationError({"subject": "Select both the subject type and record."})
        if kind == "event":
            from zone_events.models import Event
            get_object_or_404(Event, pk=pk)
            queryset = queryset.filter(subject_type="event", subject_id=pk, event__startswith="event.")
        elif kind:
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
                raise ValidationError({"category": "Select a valid audit group."})
            else:
                queryset = queryset.filter(event__startswith=prefixes[category])
        event = request.query_params.get("event", "").strip()[:32]
        if event:
            queryset = queryset.filter(event=event)
        if search:
            queryset = queryset.filter(Q(event__icontains=search) | (~Q(event__startswith="committee.") & Q(subject_label__icontains=search)) |
                                       Q(actor__username__icontains=search) | Q(target__username__icontains=search))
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
    return {
        "name": record.name, "code": record.code, "kind": user.role,
        "parent_cluster_name": record.cluster.name if user.role == User.Role.UNIT else None,
    }


class Settings(PortalResource):
    def get(self, request):
        user = request.user
        if user.role == User.Role.ZONE:
            return Response({"profile": ZoneSerializer(user.zone).data, "settings": {"timezone": user.zone.timezone}})
        profile = dict(ORGANIZATIONS[user.role][1](user.organization).data)
        for field in ("cluster", "cluster_name", "cluster_status"):
            profile.pop(field, None)
        profile.update(own_organization_identity(user))
        return Response({"profile": profile})

    @transaction.atomic
    def patch(self, request):
        actor = locked_zone_actor(request.user)
        profile = ZoneSerializer(actor.zone, data=request.data, partial=True)
        profile.is_valid(raise_exception=True)
        if profile.validated_data:
            profile.save()
            audit_organization(actor, actor.zone, "updated", fields=sorted(profile.validated_data))
        return Response({"profile": profile.data, "settings": {"timezone": actor.zone.timezone}})


class Branding(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        zone = Zone.objects.filter(singleton=True).values("name", "timezone").first()
        return Response(zone or {"timezone": django_settings.TIME_ZONE})
