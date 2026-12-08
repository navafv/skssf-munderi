from collections.abc import Mapping

from django.db import transaction
from django.db.models import Count, Q, TextField
from django.db.models.fields.json import KeyTextTransform
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from rest_framework import status
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.fields import DateField
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.api import PortalResource
from accounts.models import User
from accounts.permissions import PortalAccess
from accounts.security import audit
from activity_config.models import ActivityType
from activity_config.services import policy_display
from accounts.security import lock_actor
from config.inputs import optional_id
from organizations.models import Cluster, ReportingYear, Unit, Wing
from organizations.reporting import year_for_dates
from organizations.views import paginate
from reviews.correction_views import Correction, Download, EditMedia, Resubmit, Upload
from reviews.review_views import RevisionDownload
from reviews.revisions import initial_revision
from zone_events.models import Event, EventStatus
from zone_events.organization import OrganizationEventAccess
from zone_events.services import event_zone, visible_events, zone_timezone

from .media import cleanup_after_commit, cleanup_files, private_download, stored_files, update_media
from .models import ActivityMedia, PENDING_REVIEW, SubmissionStatus
from .output import activity_data
from .serializers import AddMediaInput, CreateDraftInput, EditDraftInput, EditMediaInput, SubmitInput, VersionInput
from .services import (
    DraftConflict, active_assignment, activity_queryset, classified_as, draft_audit, draft_record,
    new_draft, preview_submission, require_editable, validate_draft_fields,
)


class OrganizationWrite(APIView):
    permission_classes = [OrganizationEventAccess]


class ActivityRead(APIView):
    permission_classes = [PortalAccess]


def read_activity(user, pk):
    return get_object_or_404(activity_queryset(user, detail=True), pk=pk)


def request_version(data):
    supplied = VersionInput(data=data)
    supplied.is_valid(raise_exception=True)
    return supplied.validated_data["version"]


class Directory(PortalResource):
    write_permission = OrganizationEventAccess

    def get(self, request):
        if request.query_params.get("include") == "event_choices":
            return self.event_choices(request)
        user = request.user
        now = timezone.now()
        queryset = activity_queryset(user).annotate(
            latest_title=Coalesce(KeyTextTransform("title", "current_revision__content"), "title", output_field=TextField()),
        )
        params = request.query_params
        search = params.get("search", "").strip()[:150]
        if search:
            queryset = queryset.filter(Q(latest_title__icontains=search) | Q(reference_code__icontains=search)
                                       | Q(event__title__icontains=search)
                                       | (Q(classification_snapshot__organization_name__icontains=search)
                                          if user.role == User.Role.ZONE else Q()))
        for field in ("wing", "reporting_year", "event"):
            value = params.get(field, "")
            if field == "wing" and value == "general":
                queryset = queryset.filter(wing__isnull=True)
            elif field == "reporting_year" and value == "unassigned":
                queryset = queryset.filter(reporting_year__isnull=True)
            elif value:
                queryset = queryset.filter(**{f"{field}_id": optional_id(value, field)})
        kind = params.get("activity_type", "")
        state = params.get("status", "")
        if kind:
            if kind not in ActivityType.values:
                raise ValidationError({"activity_type": "Select a valid activity type."})
            queryset = queryset.filter(activity_type=kind)
        if user.role != User.Role.ZONE and kind == ActivityType.INDEPENDENT and params.get("event"):
            raise ValidationError({"event": "Independent activities do not have an assigned event."})
        if state == "pending":
            queryset = queryset.filter(status__in=PENDING_REVIEW)
        elif state:
            if state not in SubmissionStatus.values:
                raise ValidationError({"status": "Select a valid status."})
            queryset = queryset.filter(status=state)
        admin_filters = {field: params.get(field, "") for field in ("cluster", "unit", "submitted_from", "submitted_to", "organization_type", "late")}
        if any(admin_filters.values()):
            if user.role != User.Role.ZONE:
                raise NotFound()
            org_type = admin_filters["organization_type"]
            if org_type:
                if org_type not in {"cluster", "unit"}:
                    raise ValidationError({"organization_type": "Select Cluster or Unit."})
                queryset = queryset.filter(**{f"{org_type}__isnull": False})
            if admin_filters["late"]:
                if admin_filters["late"] not in {"yes", "no"}:
                    raise ValidationError({"late": "Select a valid timeliness filter."})
                queryset = queryset.filter(is_late=admin_filters["late"] == "yes")
            cluster_id = optional_id(admin_filters["cluster"], "cluster")
            unit_id = optional_id(admin_filters["unit"], "unit")
            if cluster_id:
                queryset = queryset.filter(Q(cluster_id=cluster_id) | Q(parent_cluster_id=cluster_id))
            if unit_id:
                queryset = queryset.filter(unit_id=unit_id)
            bounds = {key: DateField().run_validation(value) for key, value in admin_filters.items()
                      if key.startswith("submitted_") and value}
            if bounds.get("submitted_to") and bounds.get("submitted_from") and bounds["submitted_to"] < bounds["submitted_from"]:
                raise ValidationError({"submitted_to": "The end date must be on or after the start date."})
            zone = zone_timezone()
            with timezone.override(zone):
                if "submitted_from" in bounds:
                    queryset = queryset.filter(submitted_at__date__gte=bounds["submitted_from"])
                if "submitted_to" in bounds:
                    queryset = queryset.filter(submitted_at__date__lte=bounds["submitted_to"])
                return self.page(request, queryset, now)
        return self.page(request, queryset, now)

    def page(self, request, queryset, now):
        sort = request.query_params.get("sort", "-updated_at")
        if sort not in {"title", "-title", "-updated_at", "-submitted_at", "submitted_at", "-start_date"}:
            raise ValidationError({"sort": "Select a valid sort order."})
        sort = {"title": "latest_title", "-title": "-latest_title"}.get(sort, sort)
        response = paginate(self, request, queryset.order_by(sort, "-pk"),
                        lambda page: [activity_data(row, request.user, now=now) for row in page])
        if request.user.role == User.Role.ZONE and request.query_params.get("include") == "summary":
            response.data["summary"] = self.summary(request)
        return response

    def summary(self, request):
        return activity_queryset(request.user).aggregate(
            total=Count("pk"), submitted=Count("pk"), pending=Count("pk", filter=Q(status__in=PENDING_REVIEW)),
            **{state: Count("pk", filter=Q(status=state)) for state in SubmissionStatus.values
               if state not in {SubmissionStatus.DRAFT, SubmissionStatus.SUBMITTED}},
            assigned=Count("pk", filter=Q(activity_type=ActivityType.ASSIGNED)),
            independent=Count("pk", filter=Q(activity_type=ActivityType.INDEPENDENT)),
            late=Count("pk", filter=Q(is_late=True)),
        )

    def event_choices(self, request):
        actor = request.user
        if actor.role not in {User.Role.CLUSTER, User.Role.UNIT}:
            raise NotFound()
        search = request.query_params.get("search", "").strip()
        if len(search) > 150:
            raise ValidationError({"search": "Enter up to 150 characters."})
        now = timezone.now()
        visible = visible_events(actor, now=now).order_by().values("pk")
        owned = activity_queryset(actor).filter(activity_type=ActivityType.ASSIGNED, event_id__isnull=False)
        history = owned.order_by().values("event_id")
        choices = Event.objects.filter(Q(pk__in=visible) | Q(pk__in=history), visible_at__lte=now)
        choices = choices.exclude(status=EventStatus.DRAFT)
        if search:
            choices = choices.filter(Q(title__icontains=search) | Q(reference_code__icontains=search))
        choices = choices.order_by("title", "pk").values("id", "title", "reference_code")
        return paginate(self, request, choices, lambda page: [
            {"id": row["id"], "name": f'{row["title"]} · {row["reference_code"]}'} for row in page
        ])

    @transaction.atomic
    def post(self, request):
        actor = lock_actor(request)
        assigned = isinstance(request.data, Mapping) and "event_id" in request.data
        supplied = CreateDraftInput(data=request.data, context={"assigned": assigned})
        supplied.is_valid(raise_exception=True)
        values = dict(supplied.validated_data)
        record, created = new_draft(actor, values.pop("event_id", None), values)
        return Response(activity_data(read_activity(actor, record.pk), actor, detail=True),
                        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class Options(ActivityRead):
    def get(self, request):
        actor = request.user
        search = request.query_params.get("search", "").strip()[:150]
        selected = request.query_params.get("filter", "")
        queryset = activity_queryset(actor).order_by()
        sources = {
            key: (model.objects.filter(pk__in=queryset.values(field)), name) for key, model, field, name in (
                ("wings", Wing, "wing_id", "name"), ("years", ReportingYear, "reporting_year_id", "name"),
            )
        }
        if actor.role == User.Role.ZONE:
            sources.update({
                "clusters": (Cluster.objects.filter(Q(pk__in=queryset.values("cluster_id")) |
                                                    Q(pk__in=queryset.values("parent_cluster_id"))), "name"),
                "units": (Unit.objects.filter(pk__in=queryset.values("unit_id")), "name"),
                "events": (Event.objects.filter(pk__in=queryset.values("event_id")), "title"),
            })
        if selected and selected not in sources:
            raise ValidationError({"filter": "Select a valid choice type."})
        result, more = {}, {}
        for key, (choices, name) in sources.items():
            if selected and selected != key:
                continue
            fields = [name]
            rows = list(choices.filter(**{name + "__icontains": search}).order_by(name, "pk").values("id", *fields)[:41])
            result[key] = [{"name": row[name], **row} for row in rows[:40]]
            more[key] = len(rows) > 40
        return Response({**result, "more": more})


def correction_mode(request):
    mode = request.query_params.get("draft", "")
    if mode not in {"", "correction"}:
        raise ValidationError({"draft": "Choose a valid draft type."})
    return mode == "correction"


class LocalDraftResource(PortalResource):
    write_permission = OrganizationEventAccess

    def check_local(self, request):
        if not self.write_permission().has_permission(request, self):
            self.permission_denied(request)


class ActivityMember(LocalDraftResource):

    def get(self, request, pk):
        if correction_mode(request):
            self.check_local(request)
            return Correction().get(request, pk)
        return Response(activity_data(read_activity(request.user, pk), request.user, detail=True))

    def post(self, request, pk):
        if not correction_mode(request):
            raise NotFound()
        return Correction().post(request, pk)

    @transaction.atomic
    def patch(self, request, pk):
        if correction_mode(request):
            return Correction().patch(request, pk)
        actor = lock_actor(request)
        current = read_activity(actor, pk)
        supplied = EditDraftInput(data=request.data, context={"assigned": bool(current.event_id)})
        supplied.is_valid(raise_exception=True)
        values = dict(supplied.validated_data)
        record = draft_record(actor, pk, values.pop("version"))
        require_editable(record)
        if values:
            for key, value in values.items():
                setattr(record, key, value)
            validate_draft_fields(record, values)
            record.version += 1
            record.save()
        return Response(activity_data(record, actor, detail=True))

    @transaction.atomic
    def delete(self, request, pk):
        if correction_mode(request):
            raise NotFound()
        actor = lock_actor(request)
        record = draft_record(actor, pk, request_version(request.data))
        files = [file for item in record.shown_media for file in stored_files(item)]
        draft_audit(actor, "deleted", record)
        record.delete()
        cleanup_after_commit(files)
        return Response(status=status.HTTP_204_NO_CONTENT)


class Submission(OrganizationWrite):
    def get(self, request, pk):
        if correction_mode(request):
            return Resubmit().get(request, pk)
        record = read_activity(request.user, pk)
        if record.status != SubmissionStatus.DRAFT:
            raise ValidationError({"detail": "Submitted activities are read-only."})
        data = preview_submission(record, timezone.now())
        data["policies"] = {name: policy_display(policy) for name, policy in data["policies"].items()}
        return Response({**data, "activity": activity_data(record, request.user, detail=True)})

    @transaction.atomic
    def post(self, request, pk):
        if correction_mode(request):
            return Resubmit().post(request, pk)
        actor = lock_actor(request)
        supplied = SubmitInput(data=request.data)
        supplied.is_valid(raise_exception=True)
        record = draft_record(actor, pk, supplied.validated_data["version"])
        now = timezone.now()
        preview = preview_submission(record, now)
        if not preview["token"]:
            raise ValidationError({"detail": "This draft does not meet all submission requirements. Review the preview."})
        if not constant_time_compare(preview["token"], supplied.validated_data["token"]):
            raise DraftConflict("The deadline, policy or activity changed. Review a new preview.")
        organization = actor.organization
        parent = organization.cluster if actor.role == User.Role.UNIT else None
        parent_name = parent.name if parent else None
        if record.event_id:
            assignment = active_assignment(actor, record.event)
            if assignment is None or assignment.pk != record.current_assignment_id:
                raise DraftConflict("The event assignment is no longer active.")
            record.assignment = assignment
            record.reporting_year = record.event.reporting_year
            record.submitted_deadline_at = record.event.deadline_at
            parent = assignment.parent_cluster
            parent_name = assignment.parent_cluster_name
        else:
            record.reporting_year = year_for_dates(record.start_date, record.end_date, required=True)
        record.parent_cluster = parent
        year = record.reporting_year
        record.classification_snapshot = {
            **classified_as(record),
            "date_ranges": [[year.start_date.isoformat(), year.end_date.isoformat()]] if year else [],
            "organization_name": organization.name, "organization_code": organization.code,
            "parent_cluster_name": parent_name,
            "event_title": record.event.title if record.event_id else None,
            "timezone": (event_zone(record.event) if record.event_id else zone_timezone()).key,
        }
        record.scoring_snapshot = preview["policies"]["scoring"]
        record.submission_snapshot = preview["policies"]["submission"]
        record.submitted_at = now
        record.is_late = preview["window"]["late"]
        record.status = SubmissionStatus.SUBMITTED
        record.current_revision = initial_revision(record, actor)
        record.version += 1
        record.save()
        audit("activity.submitted", actor=actor, subject_type="activity", subject_id=record.pk,
              subject_label=record.reference_code, details={
                  "organization": organization.name, "activity_type": record.activity_type,
                  "event_id": record.event_id, "is_late": record.is_late,
              })
        return Response(activity_data(record, actor, detail=True))


def save_upload(request, pk, media_id=None):
    supplied_cls = AddMediaInput if media_id is None else EditMediaInput
    if not isinstance(request.data, Mapping):
        raise ValidationError("Provide valid media fields.")
    supplied = supplied_cls(data={key: request.data[key] for key in request.data})
    supplied.is_valid(raise_exception=True)
    values = dict(supplied.validated_data)
    written = []
    try:
        with transaction.atomic():
            actor = lock_actor(request)
            record = draft_record(actor, pk, values.pop("version"))
            require_editable(record)
            item = get_object_or_404(record.media, pk=media_id) if media_id is not None else None
            result = update_media(actor, record, values, written, item)
    except Exception:
        cleanup_files(written)
        raise
    return Response(result, status=status.HTTP_201_CREATED if media_id is None else status.HTTP_200_OK)


class UploadMedia(OrganizationWrite):
    def post(self, request, pk):
        if correction_mode(request):
            return Upload().post(request, pk)
        return save_upload(request, pk)


class ActivityFile(LocalDraftResource):

    def get(self, request, pk, source, media_id):
        if source == "revision":
            return RevisionDownload().get(request, pk, media_id)
        if source == "correction":
            self.check_local(request)
            return Download().get(request, pk, media_id)
        if source != "draft":
            raise NotFound()
        scoped = activity_queryset(request.user).order_by().filter(pk=pk).values("pk")
        item = get_object_or_404(ActivityMedia, activity_id__in=scoped, pk=media_id)
        return private_download(item, request.query_params.get("size", ""))

    def patch(self, request, pk, source, media_id):
        if source == "correction":
            return EditMedia().patch(request, pk, media_id)
        if source != "draft":
            raise NotFound()
        return save_upload(request, pk, media_id)

    @transaction.atomic
    def delete(self, request, pk, source, media_id):
        if source == "correction":
            return EditMedia().delete(request, pk, media_id)
        if source != "draft":
            raise NotFound()
        actor = lock_actor(request)
        record = draft_record(actor, pk, request_version(request.data))
        require_editable(record)
        item = get_object_or_404(record.media, pk=media_id)
        paths = stored_files(item)
        draft_audit(actor, "media_removed", record, media_id=item.pk)
        item.delete()
        cleanup_after_commit(paths)
        record.version += 1
        record.save(update_fields=("version", "updated_at"))
        return Response({"version": record.version})
