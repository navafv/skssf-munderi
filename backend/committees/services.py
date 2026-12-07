from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import NotAuthenticated, NotFound, ValidationError

from accounts.models import User
from accounts.permissions import scope_to_organization
from accounts.security import audit
from organizations.models import Cluster, CommitteeTerm, CommitteeTermStatus, OrganizationStatus, Unit, Wing, Zone

from .models import Appointment, CommitteeMember, Designation, MemberStatus

MODELS = {"zone": Zone, "cluster": Cluster, "unit": Unit}


def lock_actor(request):
    # Share the Phase 5 Zone lock with account and organization changes.
    Zone.objects.select_for_update().get(singleton=True)
    previous = request.user
    actor = User.objects.select_for_update().get(pk=previous.pk)
    if (actor.session_version != previous.session_version or not actor.is_active
            or actor.must_change_password or not actor.has_active_organization()):
        raise NotAuthenticated()
    return actor


def resolve_organization(actor, kind=None, pk=None):
    if kind is None and pk is None:
        return actor.role, actor.organization
    if kind not in MODELS or pk is None:
        raise ValidationError({"organization": "Select both an organization type and organization."})
    if actor.role != User.Role.ZONE and (kind != actor.role or pk != actor.organization.pk):
        raise NotFound()
    return kind, get_object_or_404(MODELS[kind], pk=pk)


INACTIVE_ORGANIZATION = "Choose an active organization with an active parent."


def organization_is_active(record):
    active = OrganizationStatus.ACTIVE
    return record.status == active and (not isinstance(record, Unit) or record.cluster.status == active)


def check_organization_active(record):
    if not organization_is_active(record):
        raise ValidationError({"organization": INACTIVE_ORGANIZATION})


def active_term():
    return CommitteeTerm.objects.filter(status=CommitteeTermStatus.ACTIVE).first()


def transition_source_terms(target):
    if target is None or target.status != CommitteeTermStatus.ACTIVE:
        return CommitteeTerm.objects.none()
    return CommitteeTerm.objects.filter(
        status__in=(CommitteeTermStatus.CLOSED, CommitteeTermStatus.ARCHIVED),
        start_date__lt=target.start_date,
    )


def committee_summary(kind, record):
    term = active_term()
    if not term:
        return {"term": None, "active": 0, "total": 0}
    queryset = CommitteeMember.objects.filter(term=term, **{kind: record})
    counts = queryset.aggregate(active=Count("pk", filter=Q(status=MemberStatus.ACTIVE)), total=Count("pk"))
    return {"term": term.name, **counts}


def require_writable(term):
    if term.status != CommitteeTermStatus.ACTIVE:
        raise ValidationError({"term": "Only the active committee term can be changed."})


def members_for(actor):
    queryset = CommitteeMember.objects.select_related("term", "zone", "cluster", "unit", "copied_from__term")
    return scope_to_organization(queryset, actor)


def committee_audit(actor, event, *, member=None, kind=None, organization=None, **details):
    if member is not None:
        kind, organization = member.organization_kind, member.organization
        details = {"member_name": member.full_name, "member_id": member.pk, "term": member.term.name, **details}
    audit(f"committee.{event}", actor=actor, subject_type=kind, subject_id=organization.pk,
          subject_label=organization.name, details=details)


def validate_instance(instance):
    try:
        instance.full_clean()
    except DjangoValidationError as error:
        raise ValidationError(error.message_dict) from error


def validate_membership(member):
    if not member.term.start_date <= member.joined_on <= member.term.end_date:
        raise ValidationError({"joined_on": "The joining date must be inside the committee term."})
    group = {f"{member.organization_kind}_id": member.organization.pk}
    duplicate = CommitteeMember.objects.filter(term=member.term, mobile=member.mobile, **group)
    if duplicate.exclude(pk=member.pk).exists():
        raise ValidationError({"mobile": "This mobile number already belongs to a member in this organization and term."})


def position_key(position):
    return position.designation_id, position.wing_id, position.is_primary


def plan_positions(member, positions, occupied=None):
    ids = [item["designation"] for item in positions]
    if len(ids) != len(set(ids)) or sum(item.get("is_primary", False) for item in positions) != 1:
        raise ValidationError({"positions": "Select distinct designations and mark exactly one as primary."})
    designations = Designation.objects.in_bulk(ids)
    wings = Wing.objects.in_bulk({item["wing"] for item in positions if item.get("wing") is not None})
    current = member.appointments.filter(ended_at__isnull=True) if member.pk else Appointment.objects.none()
    existing = {position_key(position): position for position in current}
    desired = []
    used_slots = occupied if occupied is not None else set()
    for item in positions:
        designation = designations.get(item["designation"])
        wing_id = item.get("wing")
        wing = wings.get(wing_id)
        primary = item.get("is_primary", False)
        key = item["designation"], wing_id, primary
        if key in existing:
            desired.append(existing[key])
            continue
        if not designation or not designation.is_active or not getattr(designation, f"for_{member.organization_kind}"):
            raise ValidationError({"positions": "Select an active designation available to this organization type."})
        if wing_id is not None and (not wing or not wing.is_active):
            raise ValidationError({"positions": "Select an active wing or leave it blank."})
        slot = None
        if designation.single_holder:
            slot = f"{member.term_id}:{member.organization_kind}:{member.organization.pk}:{designation.pk}"
            conflicts = Appointment.objects.filter(exclusive_slot=slot)
            if slot in used_slots or conflicts.exclude(member_id=member.pk).exists():
                raise ValidationError({"positions": f"{designation.name} already has a holder in this organization and term."})
            used_slots.add(slot)
        desired.append(Appointment(
            designation=designation, designation_label=designation.name, wing=wing,
            wing_label=wing.name if wing else "", is_primary=primary, exclusive_slot=slot,
        ))
    return current, desired


def end_positions(actor, member, positions):
    rows = list(positions)
    if rows:
        Appointment.objects.filter(pk__in=[item.pk for item in rows]).update(
            ended_at=timezone.now(), updated_at=timezone.now(), exclusive_slot=None,
        )
        for position in rows:
            committee_audit(actor, "appointment_ended", member=member, designation=position.designation_label,
                            wing=position.wing_label, appointment_id=position.pk)


def apply_positions(actor, member, plan):
    current, desired = plan
    retained_ids = {position.pk for position in desired if position.pk}
    end_positions(actor, member, current.exclude(pk__in=retained_ids))
    for position in desired:
        if not position.pk:
            position.member = member
            position.save()
            committee_audit(actor, "appointment_created", member=member, designation=position.designation_label,
                            wing=position.wing_label, appointment_id=position.pk)


def remove_unreferenced_photo(previous):
    if not previous:
        return

    def cleanup():
        if not CommitteeMember.objects.filter(photo=previous.name).exists():
            previous.storage.delete(previous.name)

    transaction.on_commit(cleanup, robust=True)
