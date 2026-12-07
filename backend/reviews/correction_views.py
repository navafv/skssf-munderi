from collections.abc import Mapping

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from activities.media import cleanup_after_commit, cleanup_files, private_download, stored_files, update_media
from activities.models import SubmissionStatus as State
from activities.output import activity_data
from activities.serializers import AddMediaInput, EditMediaInput, VersionInput
from activities.services import DraftConflict, activity_date_issues, submission_checks
from committees.services import lock_actor
from zone_events.organization import OrganizationEventAccess

from .models import CorrectionDraft, RevisionAsset, SubmissionRevision
from .revisions import asset_data, copy_assets, evidence_record, json_content
from .serializers import ConfirmInput, CorrectionInput
from .services import activity_audit, confirmed_payload, correction_window, read_finalized, review_entry, signed_preview


class Local(APIView):
    permission_classes = [OrganizationEventAccess]


def draft_data(record, draft, actor, window, assets):
    temp = evidence_record(record, draft.content, [])
    result = activity_data(temp, actor, detail=True, current=False)
    media = [asset_data(item, record.pk) for item in assets]
    return {**result, "status": "draft", "version": draft.version, "window": window,
            "media": media, "cover": next((item for item in media if item["is_cover"]), None),
            "correction_remarks": draft.request.remarks, "correction_deadline": draft.request.correction_deadline}


def correction_context(actor, pk, *, lock=False, reopen=False, version=None):
    record = read_finalized(actor, pk, lock=lock, detail=reopen)
    entry = review_entry(record)
    window = correction_window(record, entry, timezone.now())
    if lock and not window["can_prepare"]:
        raise ValidationError({"detail": window["reason"]})
    if reopen:
        draft, created = CorrectionDraft.objects.get_or_create(activity=record, request=entry,
                                                               defaults={"content": record.current_revision.content})
        if created:
            copy_assets(record.current_revision.shown_assets, draft=draft)
    else:
        rows = CorrectionDraft.objects.select_related("request").filter(activity=record, request=entry)
        draft = get_object_or_404(rows.select_for_update(of=("self",)) if lock else rows)
    if version is not None and draft.version != version:
        raise DraftConflict()
    return record, draft, window


class Correction(Local):
    def get(self, request, pk):
        record, draft, window = correction_context(request.user, pk)
        return Response(draft_data(record, draft, request.user, window, list(draft.media.all())))

    @transaction.atomic
    def post(self, request, pk):
        actor = lock_actor(request)
        record, draft, window = correction_context(actor, pk, lock=True, reopen=True)
        return Response(draft_data(record, draft, actor, window, list(draft.media.all())))

    @transaction.atomic
    def patch(self, request, pk):
        actor = lock_actor(request)
        supplied = CorrectionInput(data=request.data)
        supplied.is_valid(raise_exception=True)
        values = dict(supplied.validated_data)
        record, draft, window = correction_context(actor, pk, lock=True, version=values.pop("version"))
        content = {**draft.content, **json_content(values)}
        if content["start_date"] and content["end_date"] and content["end_date"] < content["start_date"]:
            raise ValidationError({"end_date": "The end date must be on or after the start date."})
        draft.content = content
        draft.version += 1
        draft.save(update_fields=("content", "version", "updated_at"))
        return Response(draft_data(record, draft, actor, window, list(draft.media.all())))


def correction_preview(record, draft, window, assets):
    evidence = evidence_record(record, draft.content, assets)
    checks = submission_checks(evidence, record.submission_snapshot, window, frozen=True)
    if not record.event_id:
        issues = activity_date_issues(evidence)
        if record.reporting_period_id and record.reporting_period.term_id != record.term_id:
            issues["reporting_period"] = "The reporting period no longer belongs to the activity's committee term."
        checks.append({"label": "Current committee term and reporting period", "ready": not issues,
                       "message": " ".join(dict.fromkeys(issues.values()))})
    return checks, all(item["ready"] for item in checks)


class Resubmit(Local):
    def get(self, request, pk):
        record, draft, window = correction_context(request.user, pk)
        assets = list(draft.media.all())
        checks, ready = correction_preview(record, draft, window, assets)
        payload = {"activity": record.pk, "draft": draft.pk, "version": draft.version, "revision": record.current_revision_id}
        return Response({
            "activity": draft_data(record, draft, request.user, window, assets),
            "checks": checks, "window": window,
            "policies": {"scoring": record.scoring_snapshot, "submission": record.submission_snapshot},
            "token": signed_preview("reviews.correction", request.user, payload) if ready else None,
        })

    @transaction.atomic
    def post(self, request, pk):
        actor = lock_actor(request)
        supplied = ConfirmInput(data=request.data)
        supplied.is_valid(raise_exception=True)
        payload = confirmed_payload("reviews.correction", actor, supplied.validated_data["token"])
        record, draft, window = correction_context(actor, pk, lock=True)
        if payload != {"activity": record.pk, "draft": draft.pk, "version": draft.version, "revision": record.current_revision_id}:
            raise DraftConflict("The draft or requested correction changed. Prepare a new preview.")
        assets = list(draft.media.all())
        _, ready = correction_preview(record, draft, window, assets)
        if not ready:
            raise ValidationError({"detail": "Complete the submission checklist before resubmitting."})
        revision = SubmissionRevision.objects.create(
            activity=record, number=record.current_revision.number + 1, content=draft.content,
            submitted_at=timezone.now(), submitted_by=actor, correction_request=draft.request,
        )
        draft.media.update(draft=None, revision=revision)
        draft.delete()
        record.current_revision = revision
        record.status = State.RESUBMITTED
        record.version += 1
        record.save(update_fields=("current_revision", "status", "version", "updated_at"))
        activity_audit(actor, record, "resubmitted", correction_request=revision.correction_request_id, is_late=record.is_late)
        return Response({"status": record.status, "revision": revision.number})


def change_media(request, pk, media_id=None):
    serializer = EditMediaInput if media_id is not None else AddMediaInput
    if not isinstance(request.data, Mapping):
        raise ValidationError("Provide valid media fields.")
    supplied = serializer(data={key: request.data[key] for key in request.data})
    supplied.is_valid(raise_exception=True)
    values = dict(supplied.validated_data)
    written = []
    try:
        with transaction.atomic():
            actor = lock_actor(request)
            record, draft, _ = correction_context(actor, pk, lock=True, version=values.pop("version"))
            item = get_object_or_404(draft.media, pk=media_id) if media_id is not None else None
            result = update_media(actor, draft, values, written, item, settings=record.submission_snapshot["settings"],
                                  serialize=lambda asset: asset_data(asset, pk))
    except Exception:
        cleanup_files(written)
        raise
    return Response(result, status=status.HTTP_200_OK if media_id is not None else status.HTTP_201_CREATED)


class Upload(Local):
    def post(self, request, pk):
        return change_media(request, pk)


class EditMedia(Local):
    def patch(self, request, pk, media_id):
        return change_media(request, pk, media_id)

    @transaction.atomic
    def delete(self, request, pk, media_id):
        actor = lock_actor(request)
        supplied = VersionInput(data=request.data)
        supplied.is_valid(raise_exception=True)
        _, draft, _ = correction_context(actor, pk, lock=True, version=supplied.validated_data["version"])
        item = get_object_or_404(draft.media, pk=media_id)
        paths = stored_files(item)
        item.delete()
        cleanup_after_commit(paths)
        draft.version += 1
        draft.save(update_fields=("version", "updated_at"))
        return Response({"version": draft.version})


class Download(Local):
    def get(self, request, pk, media_id):
        record, draft, _ = correction_context(request.user, pk)
        item = get_object_or_404(RevisionAsset, pk=media_id, draft=draft)
        return private_download(item, request.query_params.get("size", ""), activity_id=record.pk)
