import json
from collections.abc import Mapping

from django.db import transaction
from django.db.models import Exists, F, OuterRef, Prefetch, Q, Subquery
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from rest_framework import status
from rest_framework.exceptions import APIException, MethodNotAllowed, NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import PortalAccess, ZoneAccess
from accounts.security import audit
from organizations.models import CommitteeTerm, CommitteeTermStatus as TermStatus, Wing
from organizations.views import paginate

from .storage import private_file_response
from .models import Appointment, CommitteeMember, Designation, MemberStatus
from .serializers import (
    DesignationSerializer, MemberInput, MemberOutput, PositionInput, ScopeInput, TermSerializer, TransitionInput,
)
from .services import (
    INACTIVE_ORGANIZATION, active_term, apply_positions, check_organization_active, committee_audit, end_positions, lock_actor,
    members_for, organization_is_active, plan_positions, remove_unreferenced_photo, require_writable, resolve_organization,
    transition_source_terms, validate_instance, validate_membership,
)


class CommitteeView(APIView):
    permission_classes = [PortalAccess]


class ZoneCommitteeView(APIView):
    permission_classes = [ZoneAccess]


def config_audit(actor, event, record, **details):
    audit(f"committee.{event}", actor=actor, subject_type=record._meta.model_name,
          subject_id=record.pk, subject_label=record.name, details=details)


class Options(CommitteeView):
    def get(self, request):
        current = active_term()
        wings = Wing.objects.all()
        designations = Designation.objects.all()
        zone = request.user.role == "zone"
        if zone:
            designations = designations.annotate(
                _holder_limit_locked=Exists(Appointment.objects.filter(designation_id=OuterRef("pk")))
            )
        else:
            wings = wings.filter(is_active=True)
        scope = {field: request.query_params[field] for field in ("organization_type", "organization_id")
                 if field in request.query_params}
        _, organization = scope_params(scope, request.user)
        allowed = organization_is_active(organization)
        source_ids = list(transition_source_terms(current).values_list("pk", flat=True)) if allowed else []
        reason = ""
        if current is None:
            reason = "Activate a committee term before copying members."
        elif not allowed:
            reason = INACTIVE_ORGANIZATION
        elif not source_ids:
            reason = "Choose a closed or archived term that began before the active term. There are currently none."
        return Response({
            "active_term": current.pk if current else None,
            "today": timezone.localdate(),
            "terms": TermSerializer(CommitteeTerm.objects.all(), many=True).data,
            "designations": DesignationSerializer(designations, many=True, context={"show_holder_limit": zone}).data,
            "transition_source_term_ids": source_ids,
            "transition_unavailable_reason": reason,
            "wings": list(wings.values("id", "name", "is_active")),
        })


class TermConfiguration(ZoneCommitteeView):
    @transaction.atomic
    def post(self, request, pk=None):
        if pk is not None:
            raise MethodNotAllowed("POST")
        actor = lock_actor(request)
        serializer = TermSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        term = CommitteeTerm(**serializer.validated_data)
        validate_instance(term)
        term.save()
        config_audit(actor, "term_created", term)
        return Response(TermSerializer(term).data, status=status.HTTP_201_CREATED)

    @transaction.atomic
    def patch(self, request, pk=None):
        if pk is None:
            raise MethodNotAllowed("PATCH")
        actor = lock_actor(request)
        term = get_object_or_404(CommitteeTerm, pk=pk)
        if term.status in {TermStatus.CLOSED, TermStatus.ARCHIVED}:
            raise ValidationError({"detail": "Closed and archived terms are read-only."})
        serializer = TermSerializer(term, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        for name, value in serializer.validated_data.items():
            setattr(term, name, value)
        validate_instance(term)
        term.save()
        config_audit(actor, "term_updated", term, fields=sorted(serializer.validated_data))
        return Response(TermSerializer(term).data)


TERM_ACTIONS = {
    "activate": ({TermStatus.DRAFT}, TermStatus.ACTIVE, "activated"),
    "close": ({TermStatus.ACTIVE}, TermStatus.CLOSED, "closed"),
    "archive": ({TermStatus.DRAFT, TermStatus.CLOSED}, TermStatus.ARCHIVED, "archived"),
}


class TermLifecycle(ZoneCommitteeView):
    @transaction.atomic
    def post(self, request, pk, action):
        actor = lock_actor(request)
        term = get_object_or_404(CommitteeTerm, pk=pk)
        if action not in TERM_ACTIONS:
            raise NotFound()
        allowed, new, event = TERM_ACTIONS[action]
        if term.status not in allowed:
            raise ValidationError({"detail": "This action is unavailable for the current term status."})
        if new == TermStatus.ACTIVE and active_term():
            raise ValidationError({"detail": "Close the active term before activating another."})
        previous = term.status
        term.status = new
        term.save(update_fields=("status", "updated_at"))
        config_audit(actor, f"term_{event}", term, from_status=previous, to_status=new)
        return Response(TermSerializer(term).data)


class DesignationConfiguration(ZoneCommitteeView):
    @transaction.atomic
    def post(self, request, pk=None):
        if pk is not None:
            raise MethodNotAllowed("POST")
        return self.save(request)

    @transaction.atomic
    def patch(self, request, pk=None):
        if pk is None:
            raise MethodNotAllowed("PATCH")
        return self.save(request, pk)

    def save(self, request, pk=None):
        actor = lock_actor(request)
        record = get_object_or_404(Designation, pk=pk) if pk is not None else Designation()
        serializer = DesignationSerializer(record, data=request.data, partial=pk is not None)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        if pk and values.get("single_holder", record.single_holder) != record.single_holder and record.holder_limit_locked:
            raise ValidationError({"single_holder": "Holder limits can no longer change after a designation has been used."})
        for field, value in values.items():
            setattr(record, field, value)
        validate_instance(record)
        record.save()
        config_audit(actor, "designation_updated" if pk else "designation_created", record, fields=sorted(values))
        return Response(DesignationSerializer(record, context={"show_holder_limit": True}).data,
                        status=status.HTTP_200_OK if pk else status.HTTP_201_CREATED)


def scope_params(data, actor):
    serializer = ScopeInput(data=data)
    serializer.is_valid(raise_exception=True)
    values = serializer.validated_data
    return resolve_organization(actor, values.get("organization_type"), values.get("organization_id"))


def optional_id(value, field):
    if value in (None, ""):
        return None
    if isinstance(value, int) and not isinstance(value, bool):
        number = value
    elif isinstance(value, str) and value.isascii() and value.isdecimal() and len(value) <= 19:
        number = int(value)
    else:
        raise ValidationError({field: "Select a valid identifier."})
    if not 1 <= number <= 2**63 - 1:
        raise ValidationError({field: "Select a valid identifier."})
    return number


def select_term(term_id=None):
    if term_id:
        return get_object_or_404(CommitteeTerm, pk=term_id)
    return active_term()


def position_input(raw):
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except (TypeError, ValueError) as error:
            raise ValidationError({"positions": "Provide a valid list of appointments."}) from error
    serializer = PositionInput(data=raw, many=True, allow_empty=False, max_length=20)
    if not serializer.is_valid():
        raise ValidationError({"positions": "Each appointment requires a designation, optional wing and a primary flag."})
    return serializer.validated_data


class MemberDirectory(CommitteeView):
    def get(self, request):
        params = request.query_params
        kind, organization = scope_params(
            {key: params[key] for key in ("organization_type", "organization_id") if key in params},
            request.user,
        )
        term = select_term(optional_id(params.get("term"), "term"))
        queryset = members_for(request.user).filter(term=term, **{kind: organization})
        search = params.get("search", "").strip()[:150]
        status_filter = params.get("status", "")
        if status_filter and status_filter not in MemberStatus.values:
            raise ValidationError({"status": "Select a valid member status."})
        if search:
            queryset = queryset.filter(Q(full_name__icontains=search) | Q(mobile__icontains=search) |
                                       Q(whatsapp__icontains=search) | Q(email__icontains=search))
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        designation = optional_id(params.get("designation"), "designation")
        wing = optional_id(params.get("wing"), "wing")
        # Inactive and archived rows are searchable by their final appointments.
        latest_end = Appointment.objects.filter(member_id=OuterRef("pk"), ended_at__isnull=False).order_by("-ended_at")
        queryset = queryset.annotate(last_appointment_end=Subquery(latest_end.values("ended_at")[:1]))
        positions = Q()
        if designation:
            positions &= Q(appointments__designation_id=designation)
        if wing:
            positions &= Q(appointments__wing_id=wing)
        if positions:
            relevant = Q(status=MemberStatus.ACTIVE, appointments__ended_at__isnull=True) | Q(
                ~Q(status=MemberStatus.ACTIVE), appointments__ended_at=F("last_appointment_end")
            )
            queryset = queryset.filter(positions & relevant)
        sort = params.get("sort", "designation")
        order = {
            "designation": ("position_order", "position_group", "full_name", "pk"),
            "name": ("full_name", "pk"), "-name": ("-full_name", "pk"),
            "joined": ("joined_on", "pk"), "-joined": ("-joined_on", "pk"),
        }
        if sort not in order:
            raise ValidationError({"sort": "Select a valid sort order."})
        if sort == "designation":
            primary = Appointment.objects.filter(member_id=OuterRef("pk"), is_primary=True).order_by("-created_at", "-pk")
            queryset = queryset.annotate(
                position_order=Subquery(primary.values("designation__display_order")[:1]),
                position_group=Subquery(primary.values("designation_label")[:1]),
            )
        queryset = queryset.order_by(*order[sort]).distinct().prefetch_related(
            Prefetch("appointments", queryset=Appointment.objects.select_related("designation"))
        )
        return paginate(self, request, queryset, lambda page: MemberOutput(page, many=True).data)

    @transaction.atomic
    def post(self, request):
        actor = lock_actor(request)
        if not isinstance(request.data, Mapping):
            raise ValidationError("Provide member fields.")
        data = {key: request.data[key] for key in request.data}
        scope = {key: data.pop(key) for key in ("organization_type", "organization_id") if key in data}
        kind, organization = scope_params(scope, actor)
        check_organization_active(organization)
        term = select_term(optional_id(data.pop("term", None), "term"))
        if not term:
            raise ValidationError({"term": "Activate a committee term first."})
        require_writable(term)
        positions = position_input(data.pop("positions", None))
        serializer = MemberInput(data=data)
        serializer.is_valid(raise_exception=True)
        member = CommitteeMember(term=term, **{kind: organization}, **serializer.validated_data)
        validate_membership(member)
        plan = plan_positions(member, positions)
        member.save()
        committee_audit(actor, "member_created", member=member)
        apply_positions(actor, member, plan)
        return Response(MemberOutput(member).data, status=status.HTTP_201_CREATED)


class MemberDetail(CommitteeView):
    def get(self, request, pk):
        member = get_object_or_404(members_for(request.user).prefetch_related("appointments"), pk=pk)
        return Response(MemberOutput(member, context={"history": True}).data)

    @transaction.atomic
    def patch(self, request, pk):
        actor = lock_actor(request)
        member = get_object_or_404(members_for(actor), pk=pk)
        require_writable(member.term)
        check_organization_active(member.organization)
        if member.status == MemberStatus.ARCHIVED:
            raise ValidationError({"detail": "Archived members are read-only."})
        if not isinstance(request.data, Mapping):
            raise ValidationError("Provide member fields.")
        data = {key: request.data[key] for key in request.data}
        has_positions = "positions" in data
        raw_positions = data.pop("positions", None)
        if has_positions and member.status != MemberStatus.ACTIVE:
            raise ValidationError({"positions": "Inactive members cannot be appointed."})
        serializer = MemberInput(member, data=data, partial=True)
        serializer.is_valid(raise_exception=True)
        previous_photo = member.photo if "photo" in serializer.validated_data else None
        for field, value in serializer.validated_data.items():
            setattr(member, field, value)
        validate_membership(member)
        plan = plan_positions(member, position_input(raw_positions)) if has_positions else None
        member.save()
        if previous_photo:
            remove_unreferenced_photo(previous_photo)
        if plan is not None:
            apply_positions(actor, member, plan)
        committee_audit(actor, "member_updated", member=member, fields=sorted(serializer.validated_data))
        return Response(MemberOutput(member, context={"history": True}).data)


class MemberLifecycle(CommitteeView):
    @transaction.atomic
    def post(self, request, pk, action):
        actor = lock_actor(request)
        member = get_object_or_404(members_for(actor), pk=pk)
        require_writable(member.term)
        actions = {
            "deactivate": ({MemberStatus.ACTIVE}, MemberStatus.INACTIVE),
            "archive": ({MemberStatus.ACTIVE, MemberStatus.INACTIVE}, MemberStatus.ARCHIVED),
        }
        if action not in actions:
            raise NotFound()
        allowed, target = actions[action]
        if member.status not in allowed:
            raise ValidationError({"detail": "This action is unavailable for the current member status."})
        previous = member.status
        end_positions(actor, member, member.appointments.filter(ended_at__isnull=True))
        member.status = target
        member.save(update_fields=("status", "updated_at"))
        committee_audit(actor, "member_deactivated" if target == MemberStatus.INACTIVE else "member_archived",
                        member=member, from_status=previous, to_status=target)
        return Response(MemberOutput(member, context={"history": True}).data)


class MemberPhoto(CommitteeView):
    def get(self, request, pk):
        member = get_object_or_404(members_for(request.user), pk=pk)
        return private_file_response(member.photo, mime="image/png", filename=f"committee-photo-{member.pk}.png")


class TransitionConflict(APIException):
    status_code = 409
    default_detail = "The transition changed. Review a new preview before confirming."


class Transition(CommitteeView):
    @transaction.atomic
    def post(self, request, action):
        if action not in {"preview", "confirm"}:
            raise NotFound()
        actor = lock_actor(request)
        serializer = TransitionInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        kind, organization = resolve_organization(actor, values.get("organization_type"), values.get("organization_id"))
        check_organization_active(organization)
        term = select_term(values["target_term"])
        previous = select_term(values["source_term"])
        require_writable(term)
        if not transition_source_terms(term).filter(pk=previous.pk).exists():
            raise ValidationError({"source_term": "Select a closed or archived term that began before the active term."})
        ids = [row["member"] for row in values["members"]]
        if len(ids) != len(set(ids)):
            raise ValidationError({"members": "Select each source member only once."})
        lookup = members_for(actor).filter(**{kind: organization}, term=previous, status=MemberStatus.ACTIVE)
        sources = lookup.prefetch_related("appointments").in_bulk(ids)
        if len(sources) != len(ids):
            raise NotFound("One or more selected members are unavailable.")
        previews, plans, version = [], [], []
        slots = set()
        today = max(term.start_date, min(term.end_date, timezone.localdate()))
        for row in values["members"]:
            source = sources[row["member"]]
            member = CommitteeMember(
                **{kind: organization}, term=term, copied_from=source, joined_on=today, photo=source.photo.name,
                **{field: getattr(source, field) for field in ("full_name", "mobile", "whatsapp", "email", "address")},
            )
            validate_membership(member)
            positions = row.get("positions") or [
                {"designation": item.designation_id, "wing": item.wing_id, "is_primary": item.is_primary}
                for item in source.appointments.all() if item.ended_at is None
            ]
            plan = plan_positions(member, positions, slots)
            plans.append((member, plan))
            version.append((source.pk, source.updated_at.isoformat(), positions))
            previews.append({
                "member": source.pk, "name": source.full_name, "joined_on": today,
                "positions": [{"designation": item.designation_label, "wing": item.wing_label, "is_primary": item.is_primary}
                              for item in plan[1]],
            })
        token = salted_hmac(
            "committees.transition",
            repr((actor.pk, kind, organization.pk, previous.pk, term.pk, term.updated_at.isoformat(), version, previews)),
            algorithm="sha256",
        ).hexdigest()
        if action == "preview":
            return Response({"token": token, "source": previous.name, "target": term.name,
                             "organization": organization.name, "members": previews})
        if not constant_time_compare(values.get("token", ""), token):
            raise TransitionConflict()
        for member, plan in plans:
            member.save()
            committee_audit(actor, "member_copied", member=member, source_term=previous.name, source_member_id=member.copied_from_id)
            apply_positions(actor, member, plan)
        committee_audit(actor, "transition_completed", kind=kind, organization=organization,
                        from_term=previous.name, to_term=term.name, member_count=len(plans))
        return Response({"copied": len(plans)}, status=status.HTTP_201_CREATED)


