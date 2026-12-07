from copy import deepcopy

from django.db.models import OuterRef, Q, Subquery
from rest_framework.exceptions import ValidationError

from organizations.models import Cluster, OrganizationStatus, Unit

from .models import ActivityType, CategoryStatus, Policy, PolicyKind, PolicyRevision
from .serializers import ScoringSettings, SubmissionSettings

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


def with_current_revision(queryset):
    latest = PolicyRevision.objects.filter(policy_id=OuterRef("pk")).order_by("-version")
    return queryset.annotate(
        revision_id=Subquery(latest.values("id")[:1]),
        current_name=Subquery(latest.values("name")[:1]),
        current_active=Subquery(latest.values("is_active")[:1]),
    )


def effective_submission_settings(activity_type, values):
    if activity_type == ActivityType.INDEPENDENT:
        return {key: value for key, value in values.items() if key not in {"late_policy", "grace_days"}}
    return values


def validated_settings(kind, activity_type, values):
    serializer_cls = ScoringSettings if kind == PolicyKind.SCORING else SubmissionSettings
    if kind == PolicyKind.SUBMISSION:
        values = effective_submission_settings(activity_type, values)
    serializer = serializer_cls(data=values, context={"activity_type": activity_type})
    if not serializer.is_valid():
        raise ValidationError({"settings": serializer.errors})
    return dict(serializer.data)


def resolve_scoring(activity_type, *, wing_id=None, category_id=None):
    """Resolve wing, then category, then general, using only current active revisions."""
    if activity_type not in ActivityType.values:
        raise ValidationError({"activity_type": "Select an activity type."})
    candidates = Q(wing__isnull=True, category__isnull=True)
    precedence = []
    if wing_id is not None:
        candidates |= Q(wing_id=wing_id, wing__is_active=True)
        precedence.append(("wing", wing_id))
    if category_id is not None:
        candidates |= Q(category_id=category_id, category__status=CategoryStatus.ACTIVE)
        precedence.append(("category", category_id))
    precedence.append(("general", None))
    policies = list(with_current_revision(Policy.objects.filter(
        candidates, kind=PolicyKind.SCORING, activity_type=activity_type,
    )).filter(current_active=True))
    indexed = {
        ("wing", row.wing_id) if row.wing_id else
        ("category", row.category_id) if row.category_id else ("general", None): row.revision_id
        for row in policies
    }
    chosen = next((indexed[key] for key in precedence if key in indexed), None)
    return PolicyRevision.objects.filter(pk=chosen).first() if chosen is not None else None


def resolve_submission(activity_type):
    if activity_type not in ActivityType.values:
        raise ValidationError({"activity_type": "Select an activity type."})
    current = PolicyRevision.objects.filter(policy__kind=PolicyKind.SUBMISSION, policy__activity_type=activity_type).first()
    return current if current and current.is_active else None


def policy_snapshot(revision):
    """Build a detached payload to persist at future publication or approval."""
    if revision is None:
        return None
    policy = revision.policy
    values = revision.settings
    if policy.kind == PolicyKind.SUBMISSION:
        values = effective_submission_settings(policy.activity_type, values)
    return {
        "policy_id": policy.pk, "revision_id": revision.pk, "version": revision.version,
        "kind": policy.kind, "activity_type": policy.activity_type, "name": revision.name,
        "wing_id": policy.wing_id, "category_id": policy.category_id,
        "settings": deepcopy(values),
    }
