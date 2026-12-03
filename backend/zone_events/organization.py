from django.db.models import Case, Count, F, OuterRef, Q, Subquery, When
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import AuditEvent, User
from accounts.permissions import PortalAccess
from activities.eligibility import pending_assignments
from activities.models import Activity, PENDING_REVIEW, SubmissionStatus
from activity_config.models import EventCategory, ReportingPeriod
from committees.services import committee_summary
from organizations.models import CommitteeTerm, Wing
from organizations.views import own_organization_identity, paginate
from reviews.points import ledger_for, totals

from .output import event_row
from .services import visible_events, zone_timezone
from .timing import assigned_views

SHARED_UPDATES = {
    "event.published": "published",
    "event.edited": "updated",
    "event.deadline_extended": "deadline_extended",
    "event.closed": "closed",
    "event.cancelled": "cancelled",
}


class OrganizationEventAccess(PortalAccess):
    message = "A Cluster or Unit account is required."

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role in {User.Role.CLUSTER, User.Role.UNIT}


class OrganizationEventView(APIView):
    permission_classes = [OrganizationEventAccess]


def public_updates(queryset):
    scoped = queryset.order_by()
    visibility = scoped.filter(pk=OuterRef("subject_id")).values("visible_at")[:1]
    return AuditEvent.objects.filter(
        subject_type="event", subject_id__in=scoped.values("pk"), event__in=SHARED_UPDATES,
    ).annotate(visible_since=Subquery(visibility)).filter(
        Q(event="event.published") | Q(created_at__gte=F("visible_since")),
    ).annotate(public_at=Case(
        When(event="event.published", then=F("visible_since")), default=F("created_at"),
    )).order_by("-public_at", "-pk")


def update_row(entry):
    # This is an allowlist. Administrative reasons, actors and raw changes stay with Zone.
    result = {
        "id": entry.pk, "event_id": entry.subject_id, "title": entry.subject_label,
        "type": SHARED_UPDATES[entry.event], "created_at": entry.public_at,
    }
    if entry.event == "event.deadline_extended":
        result["previous_deadline"] = entry.details.get("previous_deadline")
        result["deadline"] = entry.details.get("deadline")
    return result


class AssignedEventOptions(OrganizationEventView):
    def get(self, request):
        queryset = visible_events(request.user).order_by()
        references = {
            "wings": (Wing, "wing_id"), "categories": (EventCategory, "category_id"),
            "terms": (CommitteeTerm, "term_id"), "periods": (ReportingPeriod, "reporting_period_id"),
        }
        selected = request.query_params.get("filter", "")
        if selected and selected not in references:
            raise ValidationError({"filter": "Select a valid filter type."})
        search = request.query_params.get("search", "").strip()[:150]
        choices, more = {}, {}
        for key, (model, field) in references.items():
            if selected and key != selected:
                continue
            rows = list(model.objects.filter(pk__in=queryset.values(field), name__icontains=search)
                        .order_by("name", "pk").values("id", "name")[:41])
            choices[key] = rows[:40]
            more[key] = len(rows) > 40
        return Response({**choices, "more": more})


class OrganizationDashboard(OrganizationEventView):
    def get(self, request):
        actor = request.user
        now = timezone.now()
        zone_key = zone_timezone().key
        queryset = visible_events(actor, now=now)
        views = assigned_views(now)
        counts = queryset.aggregate(total=Count("pk"), **{
            key: Count("pk", filter=condition) for key, condition in views.items()
        })
        featured = queryset.filter(views["featured"]).order_by("-start_at", "-pk")[:6]
        deadlines = queryset.filter(views["approaching"]).order_by("deadline_at", "pk")[:6]
        activity_counts = Activity.objects.filter(**{f"{actor.role}_id": getattr(actor, f"{actor.role}_id")}).aggregate(
            total=Count("pk"), draft=Count("pk", filter=Q(status=SubmissionStatus.DRAFT)),
            submitted=Count("pk", filter=~Q(status=SubmissionStatus.DRAFT)),
            pending=Count("pk", filter=Q(status__in=PENDING_REVIEW)),
            correction_requested=Count("pk", filter=Q(status=SubmissionStatus.CORRECTION_REQUESTED)),
            approved=Count("pk", filter=Q(status=SubmissionStatus.APPROVED)),
            rejected=Count("pk", filter=Q(status=SubmissionStatus.REJECTED)),
        )
        activity_counts["pending_assigned"] = pending_assignments(queryset, now).count()
        return Response({
            "organization": own_organization_identity(actor),
            "committee": committee_summary(actor.role, actor.organization),
            "counts": counts,
            "timezone": zone_key,
            "featured_events": [event_row(event, tz=zone_key, now=now) for event in featured],
            "next_deadlines": [event_row(event, tz=zone_key, now=now) for event in deadlines],
            "updates": [update_row(entry) for entry in public_updates(queryset)[:8]],
            "activities": activity_counts,
            "points": totals(ledger_for(actor)),
        })


class AssignedEventUpdates(OrganizationEventView):
    def get(self, request, pk):
        queryset = visible_events(request.user).filter(pk=pk)
        get_object_or_404(queryset.values("pk"))
        return paginate(self, request, public_updates(queryset), lambda page: [update_row(entry) for entry in page])
