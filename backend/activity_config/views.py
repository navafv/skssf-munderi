from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import APIException, NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.account_views import locked_zone_actor
from accounts.models import User
from accounts.permissions import PortalAccess, ZoneAccess
from accounts.security import audit
from committees.views import optional_id
from organizations.logos import logo_response
from organizations.models import CommitteeTerm, Wing
from organizations.views import paginate

from .models import ActivityType, CategoryStatus, EventCategory, PeriodStatus, PeriodType, Policy, PolicyKind, PolicyRevision, ReportingPeriod
from .serializers import CategorySerializer, PeriodSerializer, PolicyCreateInput, PolicyRevisionInput, WingSerializer
from .services import (
    ELIGIBILITY_TYPES, TARGET_MODES, effective_submission_settings, resolve_scoring,
    resolve_submission, validated_settings, with_current_revision,
)

RECORDS = {
    "wings": (Wing, WingSerializer),
    "categories": (EventCategory, CategorySerializer),
    "periods": (ReportingPeriod, PeriodSerializer),
}
WING_FILTERS = {
    "active": {"is_active": True}, "inactive": {"is_active": False, "is_archived": False},
    "archived": {"is_archived": True},
}
WING_ACTIONS = {
    "activate": ({"inactive"}, "active"), "deactivate": ({"active"}, "inactive"),
    "archive": ({"active", "inactive"}, "archived"),
}
PERIOD_ACTIONS = {"close": ({"open"}, "closed"), "archive": ({"closed"}, "archived")}
POLICIES = {"scoring": PolicyKind.SCORING, "submissions": PolicyKind.SUBMISSION}


class ZoneConfigView(APIView):
    permission_classes = [ZoneAccess]


def config_audit(actor, event, record, label, **details):
    audit(f"activity_config.{event}", actor=actor, subject_type=record._meta.model_name,
          subject_id=record.pk, subject_label=label, details=details)


def records(section):
    queryset = RECORDS[section][0].objects.all()
    return queryset.select_related("term") if section == "periods" else queryset


class RecordList(ZoneConfigView):
    def get(self, request, section):
        queryset = records(section)
        params = request.query_params
        search = params.get("search", "").strip()[:150]
        state = params.get("status", "")
        period = section == "periods"
        if search:
            match = Q(name__icontains=search)
            match |= Q(term__name__icontains=search) if period else Q(code__icontains=search)
            queryset = queryset.filter(match)
        if state:
            choices = PeriodStatus.values if period else CategoryStatus.values
            if state not in choices:
                raise ValidationError({"status": "Select a valid status."})
            queryset = queryset.filter(**(WING_FILTERS[state] if section == "wings" else {"status": state}))
        kind = params.get("period_type", "")
        term_id = optional_id(params.get("term"), "term")
        if kind or term_id is not None:
            if not period or (kind and kind not in PeriodType.values):
                raise ValidationError({"period_type": "Select a valid period filter."})
            if kind:
                queryset = queryset.filter(period_type=kind)
            if term_id is not None:
                queryset = queryset.filter(term_id=term_id)
        default_sort = "-start_date" if period else "display_order"
        ordering = params.get("sort", "") or default_sort
        valid = {"name", "-name", "-updated_at"} | ({"start_date", "-start_date"} if period else {"display_order", "code"})
        if ordering not in valid:
            raise ValidationError({"sort": "Select a valid sort order."})
        serializer = RECORDS[section][1]
        return paginate(self, request, queryset.order_by(ordering, "pk"), lambda page: serializer(page, many=True).data)

    @transaction.atomic
    def post(self, request, section):
        actor = locked_zone_actor(request.user)
        serializer = RECORDS[section][1](data=request.data)
        serializer.is_valid(raise_exception=True)
        record = serializer.save()
        config_audit(actor, "created", record, record.name)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class RecordDetail(ZoneConfigView):
    def get(self, request, section, pk):
        record = get_object_or_404(records(section), pk=pk)
        data = RECORDS[section][1](record).data
        if section == "periods":
            data["term_locked"] = record.term_is_locked()
        return Response(data)

    @transaction.atomic
    def patch(self, request, section, pk):
        actor = locked_zone_actor(request.user)
        record = get_object_or_404(records(section), pk=pk)
        if record.status == "archived" or (section == "periods" and record.status != "open"):
            raise ValidationError({"detail": "This configuration is read-only."})
        serializer = RECORDS[section][1](record, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        if not serializer.validated_data:
            raise ValidationError({"detail": "Provide at least one editable field."})
        record = serializer.save()
        config_audit(actor, "updated", record, record.name, fields=sorted(serializer.validated_data))
        return Response(serializer.data)


class RecordLifecycle(ZoneConfigView):
    @transaction.atomic
    def post(self, request, section, pk, action):
        actor = locked_zone_actor(request.user)
        record = get_object_or_404(records(section), pk=pk)
        transitions = PERIOD_ACTIONS if section == "periods" else WING_ACTIONS
        if action not in transitions:
            raise NotFound()
        allowed, target = transitions[action]
        previous = record.status
        if previous not in allowed:
            raise ValidationError({"detail": "This action is unavailable for the current status."})
        if section == "wings":
            record.is_active = target == "active"
            record.is_archived = target == "archived"
            record.save(update_fields=("is_active", "is_archived", "updated_at"))
        else:
            record.status = target
            record.save(update_fields=("status", "updated_at"))
        config_audit(actor, "status_changed", record, record.name, from_status=previous, to_status=target)
        return Response(RECORDS[section][1](record).data)


class WingLogo(APIView):
    permission_classes = [PortalAccess]

    def get(self, request, pk):
        queryset = Wing.objects.all()
        if request.user.role != User.Role.ZONE:
            queryset = queryset.filter(is_active=True)
        return logo_response(get_object_or_404(queryset, pk=pk))


def revision_data(revision):
    return {
        "id": revision.pk, "version": revision.version, "name": revision.name,
        "settings": revision.settings, "is_active": revision.is_active, "created_at": revision.created_at,
    }


def policy_data(policy, revision):
    current = revision_data(revision)
    current.pop("id")
    if policy.kind == PolicyKind.SUBMISSION:
        current["late_policy_applicable"] = policy.activity_type == ActivityType.ASSIGNED
        current["settings"] = effective_submission_settings(policy.activity_type, revision.settings)
    return {
        "id": policy.pk, "activity_type": policy.activity_type,
        "scope": "wing" if policy.wing_id else "category" if policy.category_id else "general",
        "scope_available": (
            policy.wing.is_active if policy.wing_id else
            policy.category.status == CategoryStatus.ACTIVE if policy.category_id else True
        ),
        "wing": policy.wing_id, "wing_name": policy.wing.name if policy.wing_id else None,
        "category": policy.category_id, "category_name": policy.category.name if policy.category_id else None,
        **current,
    }


def policies(section):
    return Policy.objects.filter(kind=POLICIES[section]).select_related("wing", "category")


class PolicyList(ZoneConfigView):
    def get(self, request, section):
        queryset = with_current_revision(policies(section)).filter(revision_id__isnull=False)
        params = request.query_params
        search = params.get("search", "").strip()[:150]
        if search:
            queryset = queryset.filter(Q(current_name__icontains=search) | Q(wing__name__icontains=search) | Q(category__name__icontains=search))
        activity_type = params.get("activity_type", "")
        state = params.get("status", "")
        scope = params.get("scope", "")
        if activity_type:
            if activity_type not in ActivityType.values:
                raise ValidationError({"activity_type": "Select a valid activity type."})
            queryset = queryset.filter(activity_type=activity_type)
        if state:
            if state not in {"active", "inactive"}:
                raise ValidationError({"status": "Select a valid status."})
            queryset = queryset.filter(current_active=(state == "active"))
        if scope:
            filters = {"general": {"wing__isnull": True, "category__isnull": True},
                       "wing": {"wing__isnull": False}, "category": {"category__isnull": False}}
            if scope not in filters:
                raise ValidationError({"scope": "Select a valid scope."})
            queryset = queryset.filter(**filters[scope])

        def serialize(page):
            revisions = PolicyRevision.objects.in_bulk([policy.revision_id for policy in page])
            return [policy_data(policy, revisions[policy.revision_id]) for policy in page]

        return paginate(self, request, queryset.order_by("current_name", "pk"), serialize)

    @transaction.atomic
    def post(self, request, section):
        actor = locked_zone_actor(request.user)
        serializer = PolicyCreateInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        scope = {key: data.get(key) for key in ("activity_type", "wing", "category")}
        kind = POLICIES[section]
        if kind == PolicyKind.SUBMISSION and (scope["wing"] or scope["category"]):
            raise ValidationError("Submission requirements use general defaults per activity type.")
        values = validated_settings(kind, scope["activity_type"], data["settings"])
        if policies(section).filter(**scope).exists():
            raise ValidationError({"detail": "This default already exists. Edit it to publish a new revision."})
        policy = Policy.objects.create(kind=kind, **scope)
        revision = PolicyRevision.objects.create(
            policy=policy, version=1, name=data["name"], settings=values, is_active=data["is_active"],
        )
        config_audit(actor, "policy_created", policy, revision.name, version=1, policy_kind=kind)
        return Response(policy_data(policy, revision), status=status.HTTP_201_CREATED)


class RevisionConflict(APIException):
    status_code = 409
    default_detail = "This default has a newer revision. Reload it before saving another revision."


class PolicyDetail(ZoneConfigView):
    def get(self, request, section, pk):
        policy = get_object_or_404(policies(section), pk=pk)
        revision = policy.revisions.first()
        if revision is None:
            raise NotFound()
        return Response(policy_data(policy, revision))

    @transaction.atomic
    def patch(self, request, section, pk):
        actor = locked_zone_actor(request.user)
        policy = get_object_or_404(policies(section), pk=pk)
        latest = policy.revisions.first()
        if latest is None:
            raise NotFound()
        serializer = PolicyRevisionInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if latest.version != data["expected_version"]:
            raise RevisionConflict()
        values = validated_settings(policy.kind, policy.activity_type, data["settings"])
        revision = PolicyRevision.objects.create(
            policy=policy, version=latest.version + 1, name=data["name"], settings=values, is_active=data["is_active"],
        )
        config_audit(actor, "revision_created", policy, revision.name, version=revision.version,
                     policy_kind=policy.kind, **({"from_status": "active" if latest.is_active else "inactive",
                     "to_status": "active" if revision.is_active else "inactive"} if latest.is_active != revision.is_active else {}))
        return Response(policy_data(policy, revision))


class PolicyHistory(ZoneConfigView):
    def get(self, request, section, pk):
        policy = get_object_or_404(policies(section), pk=pk)
        applicability = ({"late_policy_applicable": policy.activity_type == ActivityType.ASSIGNED}
                         if policy.kind == PolicyKind.SUBMISSION else {})
        return paginate(self, request, policy.revisions.all(), lambda page: [
            {**revision_data(row), **applicability} for row in page
        ])


class AdminOptions(ZoneConfigView):
    def get(self, request):
        params = request.query_params
        if "eligibility" in params:
            raise ValidationError({"eligibility": "Use the paginated event eligible-organizations endpoint."})
        raw = params.get("families", "terms,wings,categories")
        families = {part.strip() for part in raw.split(",")} if len(raw) <= 100 else set()
        if len(params.getlist("families")) > 1 or not families or families - {"terms", "wings", "categories"}:
            raise ValidationError({"families": "Supply one comma-separated list of terms, wings, or categories."})
        options = {}
        if "terms" in families:
            options["terms"] = list(CommitteeTerm.objects.values("id", "name", "start_date", "end_date", "status"))
        if "wings" in families:
            options["wings"] = list(Wing.objects.filter(is_active=True).values("id", "name", "code"))
        if "categories" in families:
            options["categories"] = list(EventCategory.objects.filter(status=CategoryStatus.ACTIVE).values("id", "name", "code"))
        return Response(options)


class Choices(APIView):
    permission_classes = [PortalAccess]

    def get(self, request):
        active_wings = Wing.objects.filter(is_active=True)
        active_categories = EventCategory.objects.filter(status=CategoryStatus.ACTIVE)
        wing_id = optional_id(request.query_params.get("wing"), "wing")
        category_id = optional_id(request.query_params.get("category"), "category")
        if wing_id is not None:
            get_object_or_404(active_wings, pk=wing_id)
        if category_id is not None:
            get_object_or_404(active_categories, pk=category_id)
        defaults = {}
        for activity_type in ActivityType.values:
            scoring = resolve_scoring(activity_type, wing_id=wing_id, category_id=category_id)
            submission = resolve_submission(activity_type)
            defaults[activity_type] = {
                "scoring": scoring.settings if scoring else None,
                "submission": effective_submission_settings(activity_type, submission.settings) if submission else None,
                "late_policy_applicable": activity_type == ActivityType.ASSIGNED,
            }
        return Response({
            "wings": list(active_wings.values("id", "name", "code", "color")),
            "categories": list(active_categories.values("id", "name", "code", "color")),
            "reporting_periods": list(ReportingPeriod.objects.filter(status=PeriodStatus.OPEN)
                                      .values("id", "name", "term_id", "period_type", "start_date", "end_date")),
            "defaults": defaults, "eligibility_types": ELIGIBILITY_TYPES, "target_modes": TARGET_MODES,
        })
