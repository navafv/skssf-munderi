
from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.account_views import locked_zone_actor
from accounts.models import User
from accounts.permissions import PortalAccess, ZoneAccess
from accounts.security import audit
from activities.media import private_download
from activities.services import DraftConflict
from activity_config.services import ELIGIBILITY_TYPES, TARGET_MODES, eligible_querysets, resolve_eligibility
from committees.serializers import StrictInput
from committees.storage import cleanup_private_files
from organizations.models import Cluster, Unit
from organizations.views import paginate
from reviews.services import confirmed_payload, signed_preview
from zone_events.media import prepare_attachment
from zone_events.serializers import ReferenceInput, ZoneDateTimeField, format_text
from zone_events.services import recipient_plan, row_groups, zone_timezone

from .delivery import recipients, send
from .models import Announcement, AnnouncementAsset, AnnouncementRecipient, Notification


RECIPIENT_FIELDS = ("cluster_ids", "unit_ids")
AUDIENCE_FIELDS = ("target_type", "target_mode", *RECIPIENT_FIELDS)
MAX_RECIPIENT_IDS = 1000


def visible_announcements(actor, now=None):
    rows = Announcement.objects.all()
    if actor.role == User.Role.ZONE:
        return rows
    now = now or timezone.now()
    audience = AnnouncementRecipient.objects.filter(
        announcement_id=OuterRef("pk"), **{f"{actor.role}_id": getattr(actor, f"{actor.role}_id")},
    )
    return rows.filter(Exists(audience), status=Announcement.Status.PUBLISHED, visible_at__lte=now).filter(
        Q(expires_at__isnull=True) | Q(expires_at__gt=now),
    )


def announcement_row(row, detail=False):
    data = {name: getattr(row, name) for name in (
        "id", "title", "status", "priority", "featured", "visible_at", "scheduled_at", "expires_at", "created_at", "version",
    )}
    if detail:
        data.update(message=row.message, references=row.references, assets=[asset_row(item) for item in row.assets.all()])
    return data


def asset_row(item):
    url = f"/api/office/announcements/{item.announcement_id}/assets/{item.pk}/"
    return {"id": item.pk, "title": item.title, "kind": item.kind, "url": url,
            "thumbnail": url + "?size=thumbnail" if item.thumbnail else None}


class Input(StrictInput, serializers.Serializer):
    title = serializers.CharField(max_length=150)
    message = serializers.CharField(max_length=16000, validators=[format_text])
    priority = serializers.ChoiceField(choices=("normal", "high", "urgent"), default="normal")
    featured = serializers.BooleanField(default=False)
    target_type = serializers.ChoiceField(choices=ELIGIBILITY_TYPES, default="both")
    target_mode = serializers.ChoiceField(choices=TARGET_MODES, default="all")
    cluster_ids = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=2**63 - 1),
                                       max_length=MAX_RECIPIENT_IDS, default=list)
    unit_ids = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=2**63 - 1),
                                    max_length=MAX_RECIPIENT_IDS, default=list)
    references = ReferenceInput(many=True, max_length=20, default=list)
    scheduled_at = ZoneDateTimeField(allow_null=True, default=None)
    expires_at = ZoneDateTimeField(allow_null=True, default=None)
    version = serializers.IntegerField(required=False, min_value=1)

    def validate(self, values):
        if values["expires_at"] and values["expires_at"] <= (values["scheduled_at"] or timezone.now()):
            raise serializers.ValidationError({"expires_at": "Expiry must follow visibility."})
        settings = normalize_audience(values)
        audience(settings)
        values.update(settings)
        return values


class EditInput(Input):
    target_type = serializers.ChoiceField(choices=ELIGIBILITY_TYPES)
    target_mode = serializers.ChoiceField(choices=TARGET_MODES)
    cluster_ids = serializers.JSONField()
    unit_ids = serializers.JSONField()
    confirm_audience_change = serializers.JSONField(default=False)

    def validate_confirm_audience_change(self, value):
        if not isinstance(value, bool):
            raise serializers.ValidationError("Provide a boolean confirmation.")
        return value


def saved_audience(row):
    return {name: getattr(row, name) for name in AUDIENCE_FIELDS}


def normalize_audience(values):
    settings = {name: values[name] for name in AUDIENCE_FIELDS}
    for field in RECIPIENT_FIELDS:
        ids = settings[field]
        if (not isinstance(ids, list) or len(ids) > MAX_RECIPIENT_IDS
                or any(type(pk) is not int or not 1 <= pk <= 2**63 - 1 for pk in ids)):
            raise ValidationError({field: "Provide an array of up to 1,000 positive integer organization IDs."})
        settings[field] = sorted(set(ids))
    return settings


def audience(values):
    return resolve_eligibility(values["target_type"], values["target_mode"],
                               cluster_ids=values["cluster_ids"], unit_ids=values["unit_ids"])


def plan(row):
    pools = audience(normalize_audience(saved_audience(row)))
    counts, samples, digest = recipient_plan(pools)
    if not sum(counts.values()):
        raise ValidationError({"detail": "There are no eligible recipients."})
    return pools, counts, samples, digest


def admin_audit(actor, row, action, **details):
    audit(f"announcement.{action}", actor=actor, subject_type="announcement", subject_id=row.pk,
          subject_label=row.title, details=details)


def zone_input(data, serializer_class=Input):
    with timezone.override(zone_timezone()):
        serializer = serializer_class(data=data)
        serializer.is_valid(raise_exception=True)
        return dict(serializer.validated_data)


class Announcements(APIView):
    permission_classes = [PortalAccess]

    def get(self, request):
        rows = visible_announcements(request.user)
        state = request.query_params.get("status")
        if state:
            if state not in Announcement.Status.values:
                raise ValidationError({"status": "Select a valid announcement status."})
            rows = rows.filter(status=state)
        if search := request.query_params.get("search", "").strip()[:150]:
            rows = rows.filter(Q(title__icontains=search) | Q(message__icontains=search))
        return paginate(self, request, rows, lambda page: [announcement_row(row) for row in page])


class CreateAnnouncement(APIView):
    permission_classes = [ZoneAccess]

    @transaction.atomic
    def post(self, request):
        actor = locked_zone_actor(request.user)
        values = zone_input(request.data)
        values.pop("version", None)
        row = Announcement.objects.create(author=actor, **values)
        admin_audit(actor, row, "created")
        return Response(announcement_row(row, True), status=status.HTTP_201_CREATED)


class AnnouncementDetail(APIView):
    permission_classes = [PortalAccess]

    def get(self, request, pk):
        row = get_object_or_404(visible_announcements(request.user), pk=pk)
        data = announcement_row(row, True)
        if request.user.role == User.Role.ZONE:
            data.update(saved_audience(row))
            if row.status == Announcement.Status.DRAFT:
                data["selected_targets"] = {}
                try:
                    settings = normalize_audience(data)
                except ValidationError:
                    return Response(data)
                for kind, model in (("cluster", Cluster), ("unit", Unit)):
                    ids = settings[f"{kind}_ids"]
                    data["selected_targets"][kind] = list(model.objects.filter(pk__in=ids).values("id", "name", "code"))
                if request.query_params.get("media_refresh") == "1" and not Announcement.objects.filter(
                    pk=pk, status=Announcement.Status.DRAFT, version=row.version,
                ).exists():
                    raise DraftConflict("The announcement changed during refresh. Try again.")
        return Response(data)


def draft(pk, version=None):
    row = get_object_or_404(Announcement, pk=pk, status=Announcement.Status.DRAFT)
    if version is not None and version != row.version:
        raise DraftConflict("The announcement changed. Reload before continuing.")
    return row


class EditAnnouncement(APIView):
    permission_classes = [ZoneAccess]

    @transaction.atomic
    def put(self, request, pk):
        actor = locked_zone_actor(request.user)
        values = zone_input(request.data, EditInput)
        if "version" not in values:
            raise ValidationError({"version": "Reload the draft first."})
        row = draft(pk, values.pop("version"))
        confirmed = values.pop("confirm_audience_change")
        previous = normalize_audience(saved_audience(row))
        changed = any(values[name] != previous[name] for name in AUDIENCE_FIELDS)
        if changed and not confirmed:
            raise ValidationError({"confirm_audience_change": "Confirm the audience change before saving this draft."})
        for key, value in values.items():
            setattr(row, key, value)
        row.version += 1
        row.save()
        admin_audit(actor, row, "edited", audience_changed=changed)
        return Response(announcement_row(row, True))


class PublishAnnouncement(APIView):
    permission_classes = [ZoneAccess]

    def get(self, request, pk):
        row = draft(pk)
        _, counts, samples, digest = plan(row)
        token = signed_preview("announcement.publish", request.user, {"pk": pk, "version": row.version, "digest": digest})
        return Response({"token": token, "counts": counts, "samples": samples, "scheduled_at": row.scheduled_at,
                         "version": row.version, **saved_audience(row)})

    @transaction.atomic
    def post(self, request, pk):
        actor = locked_zone_actor(request.user)
        token = serializers.CharField(max_length=4000).run_validation(request.data.get("token"))
        payload = confirmed_payload("announcement.publish", actor, token)
        row = draft(pk, payload["version"])
        pools, counts, _, digest = plan(row)
        if payload["pk"] != pk or payload["digest"] != digest:
            raise ValidationError({"detail": "The recipient list changed. Preview it again."})
        now = timezone.now()
        visibility = max(now, row.scheduled_at) if row.scheduled_at else now
        if row.expires_at and row.expires_at <= visibility:
            raise ValidationError({"expires_at": "Expiry must follow visibility."})
        row.status = Announcement.Status.PUBLISHED
        row.published_at, row.visible_at = now, visibility
        row.save(update_fields=("status", "published_at", "visible_at", "updated_at"))
        for kind, choices in row_groups(pools):
            batch = []
            for item in choices.iterator(chunk_size=500):
                batch.append(AnnouncementRecipient(announcement=row, **{f"{kind}_id": item["id"]},
                    name=item["name"], code=item["code"], parent_cluster_name=item.get("cluster__name", "")))
                if len(batch) == 500:
                    AnnouncementRecipient.objects.bulk_create(batch)
                    batch.clear()
            if batch:
                AnnouncementRecipient.objects.bulk_create(batch)
        send(recipients(zone=True, clusters=row.recipients.order_by().values("cluster_id"),
                        units=row.recipients.order_by().values("unit_id")), f"announcement:{pk}", "Zone announcement", row.title, "announcement",
             "announcement", pk, visible_at=visibility, expires_at=row.expires_at, priority=row.priority)
        admin_audit(actor, row, "published", recipients=counts, visible_at=visibility.isoformat())
        return Response(announcement_row(row, True))


class ArchiveAnnouncement(APIView):
    permission_classes = [ZoneAccess]

    @transaction.atomic
    def post(self, request, pk):
        actor = locked_zone_actor(request.user)
        row = get_object_or_404(Announcement, pk=pk, status=Announcement.Status.PUBLISHED)
        row.status = Announcement.Status.ARCHIVED
        row.save(update_fields=("status", "updated_at"))
        Notification.objects.filter(resource="announcement", resource_id=pk).update(expires_at=timezone.now())
        admin_audit(actor, row, "archived")
        return Response(announcement_row(row, True))


class AnnouncementRecipients(APIView):
    permission_classes = [ZoneAccess]

    def get(self, request, pk):
        row = get_object_or_404(Announcement, pk=pk)
        return paginate(self, request, row.recipients.all(), lambda page: [
            {"id": item.pk, "name": item.name, "code": item.code, "parent": item.parent_cluster_name,
             "kind": "Cluster" if item.cluster_id else "Unit"} for item in page
        ])


class TargetChoices(APIView):
    permission_classes = [ZoneAccess]

    def get(self, request):
        kind = request.query_params.get("kind", "cluster")
        if kind not in ("cluster", "unit"):
            raise ValidationError({"kind": "Select Cluster or Unit."})
        search = request.query_params.get("search", "").strip()[:150]
        rows = eligible_querysets(kind)[kind + "s"].filter(Q(name__icontains=search) | Q(code__icontains=search))
        return paginate(self, request, rows, lambda page: [{"id": row.pk, "name": row.name, "code": row.code} for row in page])


def media_version(data):
    if "version" not in data:
        return None
    try:
        return serializers.IntegerField(min_value=1).run_validation(data["version"])
    except ValidationError as error:
        raise ValidationError({"version": error.detail}) from error


def draft_media(row):
    return {"id": row.pk, "version": row.version, "assets": [asset_row(item) for item in row.assets.all()],
            **saved_audience(row)}


class AddAsset(APIView):
    permission_classes = [ZoneAccess]

    def post(self, request, pk):
        from django.core.exceptions import ValidationError as DjangoValidationError
        version = media_version(request.data)
        written = []
        try:
            with transaction.atomic():
                actor = locked_zone_actor(request.user)
                row = draft(pk, version)
                kind = serializers.ChoiceField(choices=("cover", "document")).run_validation(request.data.get("kind"))
                title = serializers.CharField(max_length=120, allow_blank=True).run_validation(request.data.get("title", ""))
                source = request.FILES.get("file")
                if source is None:
                    raise ValidationError({"file": "Select a file."})
                if row.assets.filter(kind=kind).count() >= (1 if kind == "cover" else 8):
                    raise ValidationError({"file": "The announcement has reached its attachment limit."})
                try:
                    content, thumbnail = prepare_attachment("cover" if kind == "cover" else "document", source)
                except DjangoValidationError as error:
                    raise ValidationError({"file": error.messages}) from error
                item = AnnouncementAsset(announcement=row, kind=kind, title=title)
                for field, upload in ((item.file, content), (item.thumbnail, thumbnail)):
                    if upload:
                        field.save(upload.name, upload, save=False)
                        written.append((field.storage, field.name))
                item.save()
                row.version += 1
                row.save(update_fields=("version", "updated_at"))
                admin_audit(actor, row, "asset_added", asset=item.pk)
                result = asset_row(item)
                if version is not None:
                    result["draft"] = draft_media(row)
        except Exception:
            cleanup_private_files(written)
            raise
        return Response(result, status=status.HTTP_201_CREATED)


class AnnouncementFile(APIView):
    permission_classes = [PortalAccess]

    def get(self, request, pk, asset_id):
        item = get_object_or_404(AnnouncementAsset, pk=asset_id,
                                 announcement_id__in=visible_announcements(request.user).filter(pk=pk).values("pk"))
        return private_download(item, request.query_params.get("size", ""), activity_id=pk)

    @transaction.atomic
    def delete(self, request, pk, asset_id):
        if request.user.role != User.Role.ZONE:
            from rest_framework.exceptions import NotFound
            raise NotFound()
        actor = locked_zone_actor(request.user)
        version = media_version(request.query_params)
        row = draft(pk, version)
        item = get_object_or_404(row.assets, pk=asset_id)
        from activities.media import stored_files
        paths = stored_files(item)
        item.delete()
        row.version += 1
        row.save(update_fields=("version", "updated_at"))
        transaction.on_commit(lambda: cleanup_private_files(paths), robust=True)
        admin_audit(actor, row, "asset_removed", asset=asset_id)
        if version is not None:
            return Response({"draft": draft_media(row)})
        return Response(status=status.HTTP_204_NO_CONTENT)
