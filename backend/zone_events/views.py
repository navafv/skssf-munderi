import re
from calendar import monthrange
from collections.abc import Mapping
from datetime import datetime, timedelta

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Count, Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from rest_framework import status
from rest_framework.exceptions import APIException, NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.account_views import locked_zone_actor
from accounts.models import AuditEvent, User
from accounts.permissions import PortalAccess, ZoneAccess
from activities.eligibility import pending_assignments
from activity_config.models import EventCategory, ReportingPeriod
from activity_config.services import ELIGIBILITY_TYPES, eligible_querysets
from committees.storage import cleanup_private_files, private_file_response
from committees.views import optional_id
from organizations.models import CommitteeTerm, Wing
from organizations.views import activity_row, paginate

from .media import prepare_attachment
from .timing import assigned_views, deadline_filters
from .models import AssetKind, Event, EventAsset, EventStatus
from .output import assignment_row, event_row, media_row
from .serializers import (
    DESCRIPTIVE_FIELDS, AssetInput, AssetMetadata, AssignmentInput, DeadlineInput, DuplicateInput,
    EventInput, PublishInput, ReasonInput,
)
from .services import (
    audit_changes, audit_event, classification_snapshot, create_assignments, editable_values, event_zone, preview_publication,
    recipient_plan, store_event, targets, validate_classification_dates, visible_events, zone_timezone,
)


class ZoneEventView(APIView):
    permission_classes = [ZoneAccess]


class EventReader(APIView):
    permission_classes = [PortalAccess]


class PublicationConflict(APIException):
    status_code = 409
    default_detail = "The event, recipients or policies changed. Review a new preview before confirming."


def zone_event(actor, pk):
    return get_object_or_404(visible_events(actor, detail=True), pk=pk)


def render_event(event, actor, *, detail=False, tz=None, now=None):
    return event_row(event, zone=actor.role == User.Role.ZONE, detail=detail, tz=tz or zone_timezone().key, now=now)


class EventOptions(ZoneEventView):
    def get(self, request):
        return Response({
            "timezone": zone_timezone().key,
            "terms": list(CommitteeTerm.objects.values("id", "name", "start_date", "end_date", "status")),
            "periods": list(ReportingPeriod.objects.values("id", "name", "term_id", "start_date", "end_date", "status")),
            "wings": list(Wing.objects.values("id", "name", "is_active")),
            "categories": list(EventCategory.objects.values("id", "name", "status")),
        })


class EligibleOrganizations(ZoneEventView):
    def get(self, request):
        params = request.query_params
        kind = params.get("kind", "cluster")
        if kind not in {"cluster", "unit"}:
            raise ValidationError({"kind": "Select Cluster or Unit."})
        queryset = eligible_querysets(kind)[kind + "s"]
        search = params.get("search", "").strip()[:150]
        if search:
            queryset = queryset.filter(Q(name__icontains=search) | Q(code__icontains=search))
        fields = ["id", "name", "code"]
        parent_id = optional_id(params.get("cluster"), "cluster")
        if kind == "unit":
            fields += ["cluster_id", "cluster__name"]
            if parent_id:
                queryset = queryset.filter(cluster_id=parent_id)
        elif parent_id:
            raise ValidationError({"cluster": "Parent Cluster filters apply only to Units."})
        return paginate(self, request, queryset.order_by("name", "pk").values(*fields), list)


def filter_events(queryset, params, *, zone, now):
    search = params.get("search", "").strip()[:150]
    if search:
        queryset = queryset.filter(Q(title__icontains=search) | Q(reference_code__icontains=search) | Q(summary__icontains=search))
    for field in ("wing", "category", "term", "reporting_period"):
        raw = params.get(field)
        if field == "wing" and raw == "general":
            queryset = queryset.filter(wing__isnull=True)
            continue
        value = optional_id(raw, field)
        if value is not None:
            queryset = queryset.filter(**{f"{field}_id": value})
    lifecycle = params.get("status", "")
    if lifecycle:
        if lifecycle not in EventStatus.values:
            raise ValidationError({"status": "Select a valid event state."})
        queryset = queryset.filter(status=lifecycle)
    target = params.get("target_type", "")
    if target:
        if not zone or target not in ELIGIBILITY_TYPES:
            raise ValidationError({"target_type": "Select a valid administrative target type."})
        queryset = queryset.filter(target_type=target)
    deadline = params.get("deadline_status", "")
    if deadline:
        choices = deadline_filters(now)
        if deadline not in choices:
            raise ValidationError({"deadline_status": "Select a valid deadline state."})
        queryset = queryset.filter(choices[deadline])
    view = params.get("view", "")
    if view == "pending_submission" and not zone:
        queryset = pending_assignments(queryset, now)
    elif view:
        choices = assigned_views(now)
        if view not in choices:
            raise ValidationError({"view": "Select a valid event view."})
        queryset = queryset.filter(choices[view])
    ordering = params.get("sort", "-start_at")
    if ordering not in {"start_at", "-start_at", "deadline_at", "-deadline_at", "title", "-updated_at"}:
        raise ValidationError({"sort": "Select a valid sort order."})
    return queryset.order_by(ordering, "pk")


class EventList(EventReader):
    def get(self, request):
        now = timezone.now()
        queryset = filter_events(
            visible_events(request.user, now=now), request.query_params,
            zone=request.user.role == User.Role.ZONE, now=now,
        )
        zone_key = zone_timezone().key
        return paginate(self, request, queryset,
                        lambda page: [render_event(row, request.user, tz=zone_key, now=now) for row in page])


class CreateEvent(ZoneEventView):
    @transaction.atomic
    def post(self, request):
        actor = locked_zone_actor(request.user)
        with timezone.override(zone_timezone()):
            serializer = EventInput(data=request.data)
            serializer.is_valid(raise_exception=True)
        record = store_event(serializer.validated_data)
        audit_event(actor, "created", record, reference_code=record.reference_code)
        return Response(render_event(zone_event(actor, record.pk), actor, detail=True), status=status.HTTP_201_CREATED)


class EventDetail(EventReader):
    def get(self, request, pk):
        return Response(render_event(zone_event(request.user, pk), request.user, detail=True))


class EditEvent(ZoneEventView):
    @transaction.atomic
    def patch(self, request, pk):
        actor = locked_zone_actor(request.user)
        record = zone_event(actor, pk)
        if record.status not in {EventStatus.DRAFT, EventStatus.PUBLISHED}:
            raise ValidationError({"detail": "This event is read-only."})
        if record.status == EventStatus.PUBLISHED and isinstance(request.data, Mapping):
            if request.data.keys() - set(DESCRIPTIVE_FIELDS):
                raise ValidationError({"detail": "Published event identity, dates, targeting and rules are frozen."})
        with timezone.override(zone_timezone()):
            serializer = EventInput(record, data=request.data, partial=True)
            serializer.is_valid(raise_exception=True)
        if not serializer.validated_data:
            raise ValidationError({"detail": "Provide at least one editable field."})
        before = dict(EventInput(record).data)
        record = store_event(serializer.validated_data, record)
        changes = audit_changes(record, before, serializer.validated_data)
        if changes:
            audit_event(actor, "edited", record, fields=sorted(changes), changes=changes)
        return Response(render_event(zone_event(actor, pk), actor, detail=True))


class Publication(ZoneEventView):
    def get(self, request, pk):
        event = zone_event(request.user, pk)
        preview, _ = preview_publication(event)
        return Response(preview)

    @transaction.atomic
    def post(self, request, pk):
        actor = locked_zone_actor(request.user)
        event = zone_event(actor, pk)
        serializer = PublishInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        preview, querysets = preview_publication(event)
        if not constant_time_compare(preview["token"], serializer.validated_data["token"]):
            raise PublicationConflict()
        now = timezone.now()
        if event.deadline_at <= now:
            raise ValidationError({"deadline_at": "The deadline has passed. Update it before publishing."})
        event.published_at = now
        event.visible_at = max(now, event.scheduled_at) if event.scheduled_at else now
        event.publication_timezone = preview["timezone"]
        event.scoring_snapshot = preview["policies"]["scoring"]
        event.submission_snapshot = preview["policies"]["submission"]
        event.classification_snapshot = classification_snapshot(event)
        event.status = EventStatus.PUBLISHED
        create_assignments(event, querysets, actor, now)
        event.save(update_fields=("published_at", "visible_at", "publication_timezone", "scoring_snapshot",
                                  "submission_snapshot", "classification_snapshot", "status", "updated_at"))
        audit_event(actor, "published", event, from_status=EventStatus.DRAFT, to_status=EventStatus.PUBLISHED,
                    recipients=preview["counts"], visible_at=event.visible_at.isoformat())
        return Response(render_event(event, actor, detail=True))


LIFECYCLE = {
    "close": ({EventStatus.PUBLISHED}, EventStatus.CLOSED),
    "cancel": ({EventStatus.DRAFT, EventStatus.PUBLISHED}, EventStatus.CANCELLED),
    "archive": ({EventStatus.CLOSED, EventStatus.CANCELLED}, EventStatus.ARCHIVED),
}


class EventLifecycle(ZoneEventView):
    @transaction.atomic
    def post(self, request, pk, action):
        actor = locked_zone_actor(request.user)
        event = zone_event(actor, pk)
        if action not in LIFECYCLE:
            raise NotFound()
        allowed, state = LIFECYCLE[action]
        if event.status not in allowed:
            raise ValidationError({"detail": "This action is unavailable for the current event state."})
        if action == "close" and event.visible_at > timezone.now():
            raise ValidationError({"detail": "Cancel this event if it must be withdrawn before scheduled visibility."})
        supplied = ReasonInput(data=request.data)
        supplied.is_valid(raise_exception=True)
        before = event.status
        event.status = state
        event.save(update_fields=("status", "updated_at"))
        audit_event(actor, state, event, from_status=before, to_status=state, reason=supplied.validated_data["reason"])
        return Response(render_event(event, actor, detail=True))


class ExtendDeadline(ZoneEventView):
    @transaction.atomic
    def post(self, request, pk):
        actor = locked_zone_actor(request.user)
        event = zone_event(actor, pk)
        if event.status != EventStatus.PUBLISHED:
            raise ValidationError({"detail": "Only a published event can have its deadline extended."})
        with timezone.override(event_zone(event)):
            supplied = DeadlineInput(data=request.data)
            supplied.is_valid(raise_exception=True)
        updated = supplied.validated_data["deadline_at"]
        previous = event.deadline_at
        if updated <= max(previous, timezone.now()):
            raise ValidationError({"deadline_at": "Select a future deadline later than the previous deadline."})
        event.deadline_at = updated
        event.save(update_fields=("deadline_at", "updated_at"))
        audit_event(actor, "deadline_extended", event, previous_deadline=previous.isoformat(),
                    deadline=updated.isoformat(), reason=supplied.validated_data["reason"])
        return Response(render_event(event, actor, detail=True))


class DuplicateEvent(ZoneEventView):
    @transaction.atomic
    def post(self, request, pk):
        actor = locked_zone_actor(request.user)
        source = zone_event(actor, pk)
        supplied = DuplicateInput(data=request.data)
        supplied.is_valid(raise_exception=True)
        fields = {**editable_values(source), **supplied.validated_data, "scheduled_at": None}
        # A duplicate may keep historical configuration as a draft, but its linked dates must still fit.
        record = Event(**fields, duplicated_from=source)
        validate_classification_dates(record, zone_timezone())
        record.save()
        EventAsset.objects.bulk_create([
            EventAsset(event=record, kind=asset.kind, file=asset.file.name, thumbnail=asset.thumbnail.name,
                       title=asset.title, caption=asset.caption, display_order=asset.display_order, zone_only=asset.zone_only)
            for asset in source.visible_assets
        ])
        audit_event(actor, "duplicated", record, source_id=source.pk, source_code=source.reference_code)
        return Response(render_event(zone_event(actor, record.pk), actor, detail=True), status=status.HTTP_201_CREATED)


class RecipientDirectory(ZoneEventView):
    def get(self, request, pk):
        event = zone_event(request.user, pk)
        queryset = event.assignments.select_related("assigned_by", "withdrawn_by")
        params = request.query_params
        search = params.get("search", "").strip()[:150]
        kind = params.get("kind", "")
        state = params.get("status", "")
        if search:
            queryset = queryset.filter(Q(organization_name__icontains=search) | Q(organization_code__icontains=search) |
                                       Q(parent_cluster_name__icontains=search))
        if kind:
            if kind not in {"cluster", "unit"}:
                raise ValidationError({"kind": "Select Cluster or Unit."})
            queryset = queryset.filter(**{f"{kind}__isnull": False})
        if state:
            if state not in {"assigned", "withdrawn"}:
                raise ValidationError({"status": "Select a valid assignment state."})
            queryset = queryset.filter(withdrawn_at__isnull=(state == "assigned"))
        return paginate(self, request, queryset, lambda page: [assignment_row(row) for row in page])

    @transaction.atomic
    def post(self, request, pk):
        actor = locked_zone_actor(request.user)
        event = zone_event(actor, pk)
        if event.status != EventStatus.PUBLISHED:
            raise ValidationError({"detail": "Recipient changes require a published event."})
        supplied = AssignmentInput(data=request.data)
        supplied.is_valid(raise_exception=True)
        values = supplied.validated_data
        querysets = targets(event, selected=values)
        assigned = event.assignments.filter(withdrawn_at__isnull=True)
        if assigned.filter(Q(cluster_id__in=values.get("cluster_ids", [])) | Q(unit_id__in=values.get("unit_ids", []))).exists():
            raise ValidationError({"detail": "One or more selected organizations are already assigned."})
        counts, _, _ = recipient_plan(querysets)
        create_assignments(event, querysets, actor, timezone.now())
        audit_event(actor, "recipients_added", event, recipients=counts,
                    cluster_ids=values.get("cluster_ids", []), unit_ids=values.get("unit_ids", []), reason=values["reason"])
        return Response({"counts": counts}, status=status.HTTP_201_CREATED)


class WithdrawRecipient(ZoneEventView):
    @transaction.atomic
    def post(self, request, pk, assignment_id):
        actor = locked_zone_actor(request.user)
        event = zone_event(actor, pk)
        if event.status != EventStatus.PUBLISHED:
            raise ValidationError({"detail": "Recipient changes require a published event."})
        assignment = get_object_or_404(event.assignments, pk=assignment_id, withdrawn_at__isnull=True)
        supplied = ReasonInput(data=request.data)
        supplied.is_valid(raise_exception=True)
        assignment.withdrawn_at = timezone.now()
        assignment.withdrawn_by = actor
        assignment.withdrawal_reason = supplied.validated_data["reason"]
        assignment.save(update_fields=("withdrawn_at", "withdrawn_by", "withdrawal_reason"))
        audit_event(actor, "recipient_withdrawn", event, assignment_id=assignment.pk, organization=assignment.organization_name,
                    code=assignment.organization_code, reason=assignment.withdrawal_reason)
        return Response(assignment_row(assignment))


ASSET_LIMITS = {AssetKind.COVER: 1, AssetKind.IMAGE: 12, AssetKind.DOCUMENT: 10}


def validate_asset_changes(event):
    if event.status not in {EventStatus.DRAFT, EventStatus.PUBLISHED}:
        raise ValidationError({"detail": "Media is read-only in this event state."})


def store_asset(actor, event, values, written, asset=None):
    validate_asset_changes(event)
    kind = asset.kind if asset else values.pop("kind")
    if values.get("zone_only") and kind == AssetKind.COVER:
        raise ValidationError({"zone_only": "The event cover is available to assigned organizations."})
    source = values.pop("file", None)
    before = None
    if asset:
        before = {field: getattr(asset, field) for field in ("title", "caption", "display_order", "zone_only")}
    if asset is None:
        if event.assets.filter(kind=kind, removed_at__isnull=True).count() >= ASSET_LIMITS[kind]:
            raise ValidationError({"file": "The event has reached its limit for this file type. Edit or remove an existing file."})
        asset = EventAsset(event=event, kind=kind)
    if source is not None:
        try:
            content, thumbnail = prepare_attachment(kind, source)
        except DjangoValidationError as error:
            raise ValidationError({"file": error.messages}) from error
        if asset.pk:
            asset.removed_at = timezone.now()
            asset.save(update_fields=("removed_at", "updated_at"))
            replaced = asset.pk
            asset = EventAsset(event=event, kind=kind, **before)
        else:
            replaced = None
        for field, upload in ((asset.file, content), (asset.thumbnail, thumbnail)):
            if upload:
                field.save(upload.name, upload, save=False)
                written.append((field.storage, field.name))
    else:
        replaced = None
    for field, value in values.items():
        setattr(asset, field, value)
    asset.save()
    event.save(update_fields=("updated_at",))
    audit_event(actor, "media_replaced" if replaced else "media_edited" if before else "media_added",
                event, asset_id=asset.pk, kind=kind, title=asset.title, replaced_id=replaced, previous=before)
    return media_row(asset, zone=True)


def mutate_asset(request, pk, asset_id=None):
    written = []
    try:
        with transaction.atomic():
            actor = locked_zone_actor(request.user)
            event = zone_event(actor, pk)
            if asset_id is None:
                asset, supplied = None, AssetInput(data=request.data)
            else:
                asset = get_object_or_404(event.assets, pk=asset_id, removed_at__isnull=True)
                supplied = AssetMetadata(data=request.data, partial=True)
            supplied.is_valid(raise_exception=True)
            if not supplied.validated_data:
                raise ValidationError({"detail": "Provide at least one media change."})
            return store_asset(actor, event, dict(supplied.validated_data), written, asset)
    except Exception:
        cleanup_private_files(written)
        raise


class AddAsset(ZoneEventView):
    def post(self, request, pk):
        return Response(mutate_asset(request, pk), status=status.HTTP_201_CREATED)


class ManageAsset(ZoneEventView):
    def patch(self, request, pk, asset_id):
        return Response(mutate_asset(request, pk, asset_id))

    @transaction.atomic
    def delete(self, request, pk, asset_id):
        actor = locked_zone_actor(request.user)
        event = zone_event(actor, pk)
        validate_asset_changes(event)
        asset = get_object_or_404(event.assets, pk=asset_id, removed_at__isnull=True)
        asset.removed_at = timezone.now()
        asset.save(update_fields=("removed_at", "updated_at"))
        event.save(update_fields=("updated_at",))
        audit_event(actor, "media_removed", event, asset_id=asset.pk, title=asset.title, kind=asset.kind)
        return Response(status=status.HTTP_204_NO_CONTENT)


class AssetDownload(EventReader):
    def get(self, request, pk, asset_id):
        scoped = visible_events(request.user).filter(pk=pk).order_by().values("pk")
        assets = EventAsset.objects.filter(event_id__in=scoped, removed_at__isnull=True)
        if request.user.role != User.Role.ZONE:
            assets = assets.filter(zone_only=False)
        asset = get_object_or_404(assets, pk=asset_id)
        size = request.query_params.get("size", "")
        if size not in {"", "thumbnail"} or size == "thumbnail" and not asset.thumbnail:
            raise Http404
        field = asset.thumbnail if size == "thumbnail" else asset.file
        pdf = asset.kind == AssetKind.DOCUMENT
        return private_file_response(field, mime="application/pdf" if pdf else "image/png", attachment=pdf,
                                     filename=f"event-reference-{asset.pk}.{'pdf' if pdf else 'png'}")


class EventHistory(ZoneEventView):
    def get(self, request, pk):
        event = zone_event(request.user, pk)
        queryset = AuditEvent.objects.filter(subject_type="event", subject_id=event.pk, event__startswith="event.")
        return paginate(self, request, queryset.select_related("actor", "target"), lambda page: [activity_row(row) for row in page])


class EventDashboard(ZoneEventView):
    def get(self, request):
        now = timezone.now()
        stats = Event.objects.aggregate(total=Count("id"), **{
            state: Count("id", filter=Q(status=state)) for state in EventStatus.values
        })
        stats["scheduled"] = Event.objects.filter(status=EventStatus.PUBLISHED, visible_at__gt=now).count()
        pending = visible_events(request.user).filter(
            status=EventStatus.PUBLISHED, deadline_at__gte=now, deadline_at__lte=now + timedelta(days=7),
        ).order_by("deadline_at", "pk")
        tz = zone_timezone().key
        stats["due_soon"] = pending.count()
        return Response({"counts": stats, "next_deadlines": [render_event(row, request.user, tz=tz) for row in pending[:6]]})


class EventCalendar(EventReader):
    def get(self, request):
        tz = zone_timezone()
        value = request.query_params.get("month", timezone.localdate(timezone=tz).strftime("%Y-%m"))
        if not re.fullmatch(r"[0-9]{4}-[0-9]{2}", value):
            raise ValidationError({"month": "Use YYYY-MM."})
        try:
            year, month = (int(part) for part in value.split("-"))
            start = datetime(year, month, 1, tzinfo=tz)
            stop = start + timedelta(days=monthrange(year, month)[1])
        except (ValueError, OverflowError) as error:
            raise ValidationError({"month": "Select a valid calendar month."}) from error
        category = request.query_params.get("category", "events")
        if category != "events":
            from portal_updates.calendar import entries
            response = entries(self, request, category, start, stop, tz)
            response.data.update(month=value, timezone=tz.key, category=category)
            return response
        now = timezone.now()
        queryset = visible_events(request.user, now=now).filter(status__in=(EventStatus.PUBLISHED, EventStatus.CLOSED)).filter(
            Q(start_at__lt=stop, end_at__gte=start) | Q(deadline_at__gte=start, deadline_at__lt=stop)
            | Q(submission_opens_at__gte=start, submission_opens_at__lt=stop),
        ).order_by("start_at", "pk")
        response = paginate(self, request, queryset,
                            lambda page: [render_event(row, request.user, tz=tz.key, now=now) for row in page])
        response.data.update(month=value, timezone=tz.key)
        return response
