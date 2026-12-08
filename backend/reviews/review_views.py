from collections.abc import Mapping
from decimal import Decimal

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.account_views import locked_zone_actor
from accounts.api import PortalResource
from accounts.models import User
from accounts.permissions import PortalAccess
from activities.media import private_download
from activities.models import SubmissionStatus as State
from activities.output import activity_data
from activities.services import DraftConflict, submission_checks
from organizations.views import paginate

from .models import ActiveAward, CorrectionDraft, PointsKind, PointsTransaction, ReviewAction as Action, ReviewEntry, RevisionAsset
from .points import award_dimensions, points_audit, reversal_values
from .revisions import asset_data, evidence_record
from .serializers import ConfirmInput, ReviewPreviewInput
from .services import (
    TRANSITIONS, activity_audit, confirmed_payload, correction_unavailable, correction_window,
    finalized_scope, read_finalized,
    review_entry, review_needs_preview, review_plan, signed_preview,
)


def decision_row(entry, zone):
    award = getattr(entry, "points_entry", None)
    result = {
        "id": entry.pk, "revision": entry.revision.number, "action": entry.action, "label": entry.get_action_display(),
        "remarks": entry.remarks, "correction_deadline": entry.correction_deadline,
        "created_at": entry.created_at, "scoring": entry.scoring, "transaction": award.pk if award else None,
    }
    if zone:
        result.update(actor=entry.actor.username, internal_notes=entry.internal_notes)
    return result


def revision_row(row, zone):
    result = {"id": row.pk, "number": row.number, "submitted_at": row.submitted_at, "title": row.content.get("title", "")}
    if zone:
        result["submitted_by"] = row.submitted_by.username if row.submitted_by else None
    return result


class Reviews(PortalResource):
    def get(self, request, pk):
        if request.query_params.get("history") == "1":
            return self.history(request, pk)
        record = read_finalized(request.user, pk)
        zone = request.user.role == User.Role.ZONE
        active = ActiveAward.objects.filter(activity=record).select_related("entry__decision").first()
        actions = list(TRANSITIONS.get(record.status, {})) if zone else []
        correction_reason = ""
        if Action.CORRECTION in actions:
            correction_reason = correction_unavailable(record, timezone.now())
            if correction_reason:
                actions.remove(Action.CORRECTION)
        result = {
            "award": {
                "id": active.entry_id, "scoring": active.entry.decision.scoring,
            } if active else None,
            "actions": actions,
        }
        if zone:
            result["correction_unavailable_reason"] = correction_reason
        latest = ReviewEntry.objects.filter(revision=record.current_revision).exclude(action=Action.START).select_related(
            "points_entry", "revision", "actor",
        ).first()
        if latest and latest.action != Action.CORRECTION:
            result["latest_decision"] = decision_row(latest, zone)
        if record.status == State.CORRECTION_REQUESTED:
            entry = review_entry(record)
            result["correction"] = decision_row(entry, zone)
            if not zone:
                result["correction"].update(
                    window=correction_window(record, entry, timezone.now()),
                    draft=CorrectionDraft.objects.filter(activity=record, request=entry).exists(),
                )
        return Response(result)

    def history(self, request, pk):
        record = read_finalized(request.user, pk)
        zone = request.user.role == User.Role.ZONE
        rows = ReviewEntry.objects.filter(revision__activity=record).select_related("revision", "actor", "points_entry")
        return paginate(self, request, rows, lambda page: [decision_row(row, zone) for row in page])

    def post(self, request, pk):
        if request.query_params.get("preview") == "1":
            return self.preview(request, pk)
        return self.decide(request, pk)

    def preview(self, request, pk):
        record = read_finalized(request.user, pk)
        supplied = ReviewPreviewInput(data=request.data)
        supplied.is_valid(raise_exception=True)
        values = supplied.validated_data
        target, deadline, scoring, original = review_plan(record, values)
        payload = {
            **supplied.data, "activity": record.pk, "award": original.pk if original else None,
            "deadline": deadline.isoformat() if deadline else None,
        }
        return Response({
            "token": signed_preview("reviews.decision", request.user, payload),
            "action": values["action"], "status": target, "revision": values["revision"],
            "remarks": values["remarks"], "internal_notes": values["internal_notes"], "correction_deadline": deadline,
            "scoring": scoring, "reversed_amount": str(-original.amount) if original else None,
            "manual_adjustments": record.points_entries.filter(kind__in=(PointsKind.ADD, PointsKind.DEDUCT)).count() if original else 0,
            "timezone": deadline.tzinfo.key if deadline else record.classification_snapshot.get("timezone"),
        })

    @transaction.atomic
    def decide(self, request, pk):
        actor = locked_zone_actor(request.user)
        data = request.data
        signed = isinstance(data, Mapping) and "token" in data
        if signed:
            supplied = ConfirmInput(data=data)
            supplied.is_valid(raise_exception=True)
            data = confirmed_payload("reviews.decision", actor, supplied.validated_data["token"])
            if data.pop("activity") != pk:
                raise NotFound()
            expected_award = data.pop("award")
            expected_deadline = data.pop("deadline")
        supplied = ReviewPreviewInput(data=data)
        supplied.is_valid(raise_exception=True)
        values = supplied.validated_data
        record = read_finalized(actor, pk, lock=True)
        action = values["action"]
        if not signed and review_needs_preview(record, action):
            raise ValidationError({"token": "Review the calculated points before confirming this decision."})
        target, deadline, scoring, original = review_plan(record, values)
        if signed and ((original.pk if original else None) != expected_award
                       or (deadline.isoformat() if deadline else None) != expected_deadline):
            raise DraftConflict("The active award or correction deadline changed. Prepare a new preview.")
        decision = ReviewEntry.objects.create(
            revision=record.current_revision, actor=actor, action=action, remarks=values["remarks"],
            internal_notes=values["internal_notes"], correction_deadline=deadline, scoring=scoring,
        )
        if action == Action.APPROVE:
            award = PointsTransaction.objects.create(
                **award_dimensions(record), decision=decision, kind=PointsKind.AWARD,
                amount=Decimal(scoring["final"]), reason="Activity approval", actor=actor,
            )
            ActiveAward.objects.create(activity=record, entry=award)
            points_audit(actor, award)
        elif action == Action.REVERSE:
            reversal = PointsTransaction.objects.create(**reversal_values(original), decision=decision,
                                                        reason=decision.remarks, actor=actor)
            ActiveAward.objects.filter(activity=record, entry=original).delete()
            points_audit(actor, reversal)
        previous = record.status
        record.status = target
        record.version += 1
        record.save(update_fields=("status", "version", "updated_at"))
        activity_audit(actor, record, action, previous_status=previous, status=target, remarks=decision.remarks,
                       decision_id=decision.pk, correction_deadline=deadline.isoformat() if deadline else None)
        return Response({"status": target, "version": record.version})


class Revisions(APIView):
    permission_classes = [PortalAccess]

    def get(self, request, pk):
        record = read_finalized(request.user, pk)
        zone = request.user.role == User.Role.ZONE
        rows = record.revisions.select_related("submitted_by")
        return paginate(self, request, rows, lambda page: [revision_row(row, zone) for row in page])


class RevisionDetail(APIView):
    permission_classes = [PortalAccess]

    def get(self, request, pk, number):
        record = read_finalized(request.user, pk)
        revision = get_object_or_404(record.revisions.select_related("submitted_by"), number=number)
        assets = list(revision.assets.all())
        evidence = evidence_record(record, revision.content, assets)
        evidence.shown_media = []
        data = activity_data(evidence, request.user, detail=True, current=False)
        window = {"can_submit": True, "reason": "", "late": record.is_late}
        evidence.shown_media = assets
        media = [asset_data(item, record.pk) for item in assets]
        return Response({
            **revision_row(revision, request.user.role == User.Role.ZONE),
            "activity": {**data, "media": media, "cover": next((item for item in media if item["is_cover"]), None)},
            "checks": submission_checks(evidence, record.submission_snapshot, window, frozen=True, historical=True)[1:],
        })


class RevisionDownload(APIView):
    permission_classes = [PortalAccess]

    def get(self, request, pk, media_id):
        scoped = finalized_scope(request.user).filter(pk=pk).order_by().values("pk")
        item = get_object_or_404(RevisionAsset, pk=media_id, revision__activity_id__in=scoped)
        return private_download(item, request.query_params.get("size", ""), activity_id=pk)
