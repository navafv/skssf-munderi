from hashlib import sha256
import json

from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.account_views import locked_zone_actor
from accounts.models import User
from accounts.permissions import PortalAccess, ZoneAccess
from activities.models import Activity, SubmissionStatus
from activities.services import DraftConflict
from activity_config.models import EventCategory, ReportingPeriod
from committees.views import optional_id
from organizations.models import Cluster, CommitteeTerm, Unit, Wing
from organizations.views import paginate
from zone_events.models import Event
from zone_events.services import zone_timezone

from .analytics import bounds, date_filters, dated
from .models import PointsKind, PointsTransaction
from .points import award_dimensions, ledger_for, organization_balance, points_audit, reversal_values, totals, validate_related
from .serializers import AdjustmentInput, ConfirmInput, ReversalInput
from .services import confirmed_payload, signed_preview


KINDS = {"cluster": Cluster, "unit": Unit}
LOOKUPS = {
    "clusters": (Cluster, "cluster_id", "name"),
    "units": (Unit, "unit_id", "name"),
    "wings": (Wing, "wing_id", "name"),
    "categories": (EventCategory, "category_id", "name"),
    "activities": (Activity, "activity_id", "reference_code"),
    "events": (Event, "event_id", "title"),
    "terms": (CommitteeTerm, "term_id", "name"),
    "periods": (ReportingPeriod, "reporting_period_id", "name"),
}


def serialize_row(row, zone):
    data = {
        "id": row.pk, "reference": row.reference, "kind": row.kind, "kind_label": row.get_kind_display(),
        "amount": str(row.amount), "reason": row.reason, "created_at": row.created_at,
        "organization_type": "cluster" if row.cluster_id else "unit",
        "organization": row.cluster_id or row.unit_id, "organization_name": row.owner_label,
        "organization_code": row.owner_code, "parent_cluster": row.parent_label,
        "activity": row.activity_id, "activity_reference": row.activity.reference_code if row.activity_id else None,
        "event": row.event_id, "event_title": row.event.title if row.event_id else None,
        "revision": row.revision.number if row.revision_id else None,
        "wing": row.wing.name if row.wing_id else None, "category": row.category.name if row.category_id else None,
        "term": row.term.name, "reporting_period": row.reporting_period.name if row.reporting_period_id else None,
        "original": row.original_id, "original_reference": row.original.reference if row.original_id else None,
        "reversed": row.is_reversed,
    }
    if zone:
        data["actor"] = row.actor.username
    return data


def filtered_ledger(request):
    rows = ledger_for(request.user)
    params = request.query_params
    search = params.get("search", "").strip()[:150]
    if search:
        rows = rows.filter(Q(reference__icontains=search) | Q(reason__icontains=search) | Q(owner_label__icontains=search) |
                           Q(owner_code__icontains=search) | Q(activity__reference_code__icontains=search) |
                           Q(activity__title__icontains=search))
    kind = params.get("kind")
    if kind:
        if kind not in PointsKind.values:
            raise ValidationError({"kind": "Select a valid transaction type."})
        rows = rows.filter(kind=kind)
    for key in ("wing", "category", "activity", "term", "reporting_period", "event", "cluster", "unit", "transaction"):
        value = params.get(key)
        if value:
            if key in {"cluster", "unit"} and request.user.role != User.Role.ZONE:
                raise NotFound()
            if key == "wing" and value == "general":
                rows = rows.filter(wing__isnull=True)
            else:
                rows = rows.filter(**{("pk" if key == "transaction" else f"{key}_id"): optional_id(value, key)})
    org_type = params.get("organization_type")
    if org_type:
        if request.user.role != User.Role.ZONE:
            raise NotFound()
        if org_type not in KINDS:
            raise ValidationError({"organization_type": "Select Cluster or Unit."})
        rows = rows.filter(**{f"{org_type}__isnull": False})
    if params.get("from") or params.get("through"):
        rows = dated(rows, "created_at", bounds(*date_filters(params), zone_timezone()))
    return rows


class Ledger(APIView):
    permission_classes = [PortalAccess]

    def get(self, request):
        rows = filtered_ledger(request)
        sort = request.query_params.get("sort", "-created_at")
        if sort not in {"-created_at", "created_at", "-amount", "amount"}:
            raise ValidationError({"sort": "Select a valid order."})
        summary = totals(rows)
        owner = None
        if request.user.role == User.Role.ZONE:
            cluster, unit = (request.query_params.get(key) for key in ("cluster", "unit"))
            if bool(cluster) ^ bool(unit):
                kind, pk = ("cluster", cluster) if cluster else ("unit", unit)
                selected = get_object_or_404(KINDS[kind], pk=optional_id(pk, kind))
                owner = {"name": selected.name, "code": selected.code, "kind": kind}
        reversals = PointsTransaction.objects.filter(kind=PointsKind.REVERSAL, original_id=OuterRef("pk"))
        rows = rows.select_related("activity", "revision", "event", "wing", "category", "term", "reporting_period", "actor", "original")
        rows = rows.annotate(is_reversed=Exists(reversals)).order_by(sort, "-pk")
        response = paginate(self, request, rows, lambda page: [
            serialize_row(row, request.user.role == User.Role.ZONE) for row in page
        ])
        response.data.update(summary=summary, organization=owner)
        return response


class Options(APIView):
    permission_classes = [PortalAccess]

    def get(self, request):
        admin = request.user.role == User.Role.ZONE
        editor = request.query_params.get("editor") == "1"
        if editor and not admin:
            raise NotFound()
        search = request.query_params.get("search", "").strip()[:150]
        selected = request.query_params.get("filter", "")
        ledger = ledger_for(request.user).order_by()
        sources = {key: val for key, val in LOOKUPS.items() if admin or key not in {"clusters", "units"}}
        if selected and selected not in sources:
            raise ValidationError({"filter": "Select a valid choice type."})
        result, more = {}, {}
        for key, (model, field, label) in sources.items():
            if selected and selected != key:
                continue
            rows = model.objects.all() if editor else model.objects.filter(pk__in=ledger.values(field))
            if key == "periods" and request.query_params.get("term"):
                rows = rows.filter(term_id=optional_id(request.query_params["term"], "term"))
            match = Q(**{f"{label}__icontains": search})
            fields = [label]
            if key == "activities":
                rows = rows.exclude(status=SubmissionStatus.DRAFT)
                match |= Q(title__icontains=search)
                fields.append("title")
                if editor and request.query_params.get("organization_type") in KINDS and request.query_params.get("organization"):
                    kind = request.query_params["organization_type"]
                    rows = rows.filter(**{f"{kind}_id": optional_id(request.query_params["organization"], "organization")})
            if key == "periods":
                fields.append("term_id")
            values = list(rows.filter(match).order_by(label, "pk").values("id", *fields)[:41])
            result[key] = [{**row, "name": f"{row[label]} · {row['title']}" if key == "activities" and row["title"] else row[label]}
                           for row in values[:40]]
            more[key] = len(values) > 40
        return Response({**result, "more": more})


def adjustment_plan(values):
    kind = values["organization_type"]
    model = KINDS[kind]
    organizations = model.objects.select_related("cluster") if kind == "unit" else model.objects.all()
    owner = get_object_or_404(organizations, pk=values["organization"])
    period = get_object_or_404(ReportingPeriod.objects.select_related("term"), pk=values["reporting_period"], term_id=values["term"])
    if period.start_date < period.term.start_date or period.end_date > period.term.end_date:
        raise ValidationError({"reporting_period": "The reporting period must fall within its committee term."})
    parent = owner.cluster if kind == "unit" else None
    dimensions = {
        "cluster_id": owner.pk if kind == "cluster" else None, "unit_id": owner.pk if kind == "unit" else None,
        "parent_cluster_id": parent.pk if parent else None,
        "owner_label": owner.name, "owner_code": owner.code, "parent_label": parent.name if parent else "",
        "term_id": period.term_id, "reporting_period_id": period.pk,
        "wing_id": values.get("wing"), "category_id": values.get("category"), "activity_id": values.get("activity"),
    }
    if dimensions["activity_id"]:
        activity = get_object_or_404(Activity.objects.exclude(status=SubmissionStatus.DRAFT), pk=dimensions["activity_id"],
                                     **{f"{kind}_id": owner.pk})
        frozen = award_dimensions(activity)
        for field in ("wing_id", "category_id"):
            if dimensions[field] is None:
                dimensions[field] = frozen[field]
        validate_related(dimensions, frozen, "activity")
        dimensions = frozen
    if dimensions["wing_id"]:
        get_object_or_404(Wing, pk=dimensions["wing_id"])
    if dimensions["category_id"]:
        get_object_or_404(EventCategory, pk=dimensions["category_id"])
    original = None
    if values.get("original"):
        original = get_object_or_404(PointsTransaction.objects.exclude(kind=PointsKind.REVERSAL), pk=values["original"])
        identity = {key: getattr(original, key) for key in
                    ("cluster_id", "unit_id", "activity_id", "term_id", "reporting_period_id", "wing_id", "category_id")}
        validate_related(dimensions, identity, "original")
    return {
        **dimensions, "original": original, "amount": values["amount"],
        "kind": PointsKind.ADD if values["amount"] > 0 else PointsKind.DEDUCT,
    }


def reversal_plan(pk):
    row = get_object_or_404(PointsTransaction, pk=pk, kind__in=(PointsKind.ADD, PointsKind.DEDUCT))
    if row.related_entries.filter(kind=PointsKind.REVERSAL).exists():
        raise DraftConflict("This transaction has already been reversed.")
    return reversal_values(row)


def already_posted(actor, request_key, fingerprint):
    existing = PointsTransaction.objects.filter(request_key=request_key).first()
    if existing and (existing.actor_id != actor.pk or existing.request_fingerprint != fingerprint):
        raise DraftConflict("This request key was used for a different transaction.")
    return existing


def fingerprint_for(data, original):
    content = json.dumps([data, original], sort_keys=True).encode("utf-8")
    return sha256(content).hexdigest()


def preview_dimensions(plan):
    fields = ("owner_label", "owner_code", "parent_cluster_id", "parent_label", "activity_id", "revision_id", "amount")
    return {field: str(plan.get(field) or "") for field in fields}


def preview_adjustment(request, original=None):
    inputs = (ReversalInput if original is not None else AdjustmentInput)(data=request.data)
    inputs.is_valid(raise_exception=True)
    values = inputs.validated_data
    fingerprint = fingerprint_for(inputs.data, original)
    existing = already_posted(request.user, values["request_key"], fingerprint)
    if existing:
        return Response({"posted": existing.pk, "reference": existing.reference})
    plan = reversal_plan(original) if original is not None else adjustment_plan(values)
    balance = organization_balance(plan)
    payload = {"inputs": inputs.data, "original": original, "balance": str(balance), "dimensions": preview_dimensions(plan)}
    return Response({
        "token": signed_preview("reviews.points", request.user, payload),
        "balance": str(balance), "amount": str(plan["amount"]), "resulting_balance": str(balance + plan["amount"]),
        "organization": plan["owner_label"], "organization_code": plan["owner_code"], "reason": values["reason"],
    })


class AdjustmentPreview(APIView):
    permission_classes = [ZoneAccess]

    def post(self, request):
        return preview_adjustment(request)


class ReversalPreview(APIView):
    permission_classes = [ZoneAccess]

    def post(self, request, pk):
        return preview_adjustment(request, pk)


class PostAdjustment(APIView):
    permission_classes = [ZoneAccess]

    @transaction.atomic
    def post(self, request):
        actor = locked_zone_actor(request.user)
        supplied = ConfirmInput(data=request.data)
        supplied.is_valid(raise_exception=True)
        payload = confirmed_payload("reviews.points", actor, supplied.validated_data["token"])
        original = payload["original"]
        inputs = (ReversalInput if original is not None else AdjustmentInput)(data=payload["inputs"])
        inputs.is_valid(raise_exception=True)
        values = inputs.validated_data
        fingerprint = fingerprint_for(inputs.data, original)
        entry = already_posted(actor, values["request_key"], fingerprint)
        if not entry:
            plan = reversal_plan(original) if original is not None else adjustment_plan(values)
            if str(organization_balance(plan)) != payload["balance"] or preview_dimensions(plan) != payload["dimensions"]:
                raise DraftConflict("The balance or linked records changed. Preview this transaction again.")
            entry = PointsTransaction.objects.create(**plan, reason=values["reason"], actor=actor,
                                                     request_key=values["request_key"], request_fingerprint=fingerprint)
            points_audit(actor, entry)
        return Response({"posted": entry.pk, "reference": entry.reference})
