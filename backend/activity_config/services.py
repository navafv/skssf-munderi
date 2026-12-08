from rest_framework.exceptions import ValidationError

from organizations.models import Cluster, OrganizationStatus, Unit

from .models import ActivityType
from .serializers import MAX_PHOTOS

ELIGIBILITY_TYPES = ("cluster", "unit", "both")
TARGET_MODES = ("all", "selected")


def eligible_querysets(eligibility):
    """Return only effectively active organizations. This query grants no permissions."""
    if eligibility not in ELIGIBILITY_TYPES:
        raise ValidationError({"eligibility": "Select Cluster, Unit or both."})
    active = OrganizationStatus.ACTIVE
    return {
        "clusters": Cluster.objects.filter(status=active, zone__status=active)
        if eligibility in {"cluster", "both"} else Cluster.objects.none(),
        "units": Unit.objects.filter(status=active, cluster__status=active, cluster__zone__status=active)
        if eligibility in {"unit", "both"} else Unit.objects.none(),
    }


def resolve_eligibility(eligibility, mode, *, cluster_ids=(), unit_ids=()):
    """Validate new targeting and return one queryset per organization type."""
    querysets = eligible_querysets(eligibility)
    selections = {"clusters": cluster_ids, "units": unit_ids}
    if mode not in TARGET_MODES:
        raise ValidationError({"target_mode": "Select all eligible organizations or selected organizations."})
    if mode == "all":
        if any(selections.values()):
            raise ValidationError({"organizations": "Remove explicit selections when targeting all."})
        return querysets
    if not any(selections.values()):
        raise ValidationError({"organizations": "Select at least one organization."})
    resolved = {}
    for name, ids in selections.items():
        if not isinstance(ids, (list, tuple)) or any(type(pk) is not int or not 1 <= pk <= 2**63 - 1 for pk in ids):
            raise ValidationError({name: "Provide valid organization identifiers."})
        queryset = querysets[name].filter(pk__in=ids)
        if queryset.count() != len(set(ids)):
            raise ValidationError({name: "One or more selections are inactive or ineligible."})
        resolved[name] = queryset
    return resolved


def standard_submission(activity_type):
    settings = {
        "require_title": True,
        "require_description": True,
        "require_activity_date": True,
        "max_photos": MAX_PHOTOS,
        "max_photo_mb": 2,
        "allow_corrections": True,
        "allow_resubmission": True,
    }
    if activity_type == ActivityType.ASSIGNED:
        settings["late_policy"] = "reject"
    return {"source": "standard", "name": "Standard submission requirements", "settings": settings}


def reviewer_scoring(default_points=None):
    return {"source": "reviewer_award", "name": "Reviewer award", "settings": {
        "eligible": True, "mode": "reviewer", "default_points": (
            str(default_points) if default_points is not None else None
        ),
    }}


POLICY_DISPLAY_FIELDS = frozenset((
    "eligible", "mode", "default_points", "fixed_points", "max_points", "late_deduction",
    "require_title", "require_description", "require_activity_date", "require_venue",
    "require_participant_count", "require_photos", "require_instagram",
    "min_photos", "max_photos", "max_photo_mb",
    "allow_corrections", "allow_resubmission", "late_policy", "grace_days",
))


def policy_display(snapshot):
    if not snapshot:
        return None
    values = {key: value for key, value in snapshot.get("settings", {}).items() if key in POLICY_DISPLAY_FIELDS}
    if "max_photos" in values:
        values["max_photos"] = min(values["max_photos"], MAX_PHOTOS)
    if "min_photos" in values:
        values["min_photos"] = min(values["min_photos"], values.get("max_photos", MAX_PHOTOS))
    return {"name": snapshot.get("name"), "source": snapshot.get("source"), "settings": values}
