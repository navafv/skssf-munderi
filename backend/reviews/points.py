from django.db.models import DecimalField, Q, Sum
from django.db.models.fields.json import KeyTextTransform
from django.db.models.functions import Cast
from rest_framework.exceptions import ValidationError

from accounts.models import User
from accounts.security import audit

from .models import PointsKind, PointsTransaction
from .scoring import ZERO


RELATIONS = ("cluster", "unit", "parent_cluster", "activity", "revision", "event", "wing", "category", "term", "reporting_period")
LABELS = ("owner_label", "owner_code", "parent_label")


def ledger_for(actor):
    rows = PointsTransaction.objects.all()
    if actor.role != User.Role.ZONE:
        rows = rows.filter(**ownership(actor))
    return rows


def ownership(actor):
    return {f"{actor.role}_id": getattr(actor, f"{actor.role}_id")}


def organization_balance(dimensions):
    return PointsTransaction.objects.filter(cluster_id=dimensions["cluster_id"], unit_id=dimensions["unit_id"]).aggregate(
        total=Sum("amount", default=ZERO),
    )["total"]


def total_expressions():
    return dict(
        late_deductions=Sum(Cast(KeyTextTransform("deduction", "decision__scoring"),
                                  DecimalField(max_digits=11, decimal_places=2)), filter=Q(kind=PointsKind.AWARD), default=ZERO),
        awards=Sum("amount", filter=Q(kind=PointsKind.AWARD), default=ZERO),
        deductions=Sum("amount", filter=Q(kind=PointsKind.DEDUCT), default=ZERO),
        additions=Sum("amount", filter=Q(kind=PointsKind.ADD), default=ZERO),
        reversals=Sum("amount", filter=Q(kind=PointsKind.REVERSAL), default=ZERO),
        net=Sum("amount", default=ZERO),
    )


def totals(rows):
    return {key: str(value) for key, value in rows.aggregate(**total_expressions()).items()}


def award_dimensions(activity):
    return {
        **{f"{key}_id": getattr(activity, f"{key}_id") for key in RELATIONS if key not in {"activity", "revision"}},
        "activity_id": activity.pk, "revision_id": activity.current_revision_id,
        "owner_label": activity.classification_snapshot["organization_name"],
        "owner_code": activity.classification_snapshot["organization_code"],
        "parent_label": activity.classification_snapshot.get("parent_cluster_name") or "",
    }


def reversal_values(original):
    return {
        **{f"{key}_id": getattr(original, f"{key}_id") for key in RELATIONS},
        **{key: getattr(original, key) for key in LABELS}, "original": original,
        "kind": PointsKind.REVERSAL, "amount": -original.amount,
    }


def points_audit(actor, entry):
    audit(f"points.{entry.kind}", actor=actor, subject_type="points", subject_id=entry.pk,
          subject_label=str(entry.reference), details={
              "organization": entry.owner_label, "amount": str(entry.amount), "activity_id": entry.activity_id,
              "reason": entry.reason, "original_id": entry.original_id,
          })


def validate_related(values, dimensions, field):
    for key in ("cluster", "unit", "activity", "term", "reporting_period", "wing", "category"):
        supplied = values.get(f"{key}_id")
        required = dimensions[f"{key}_id"]
        if supplied != required:
            raise ValidationError({field: "The linked record must match the organization and selected classification."})
