from django.db import connection
from django.db.models import Count, DecimalField, Exists, OuterRef, Subquery, Sum, Value, Window
from django.db.models.functions import Coalesce, Rank
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from accounts.models import User
from activities.models import Activity, SubmissionStatus as State
from activity_config.models import ReportingPeriod
from organizations.models import CommitteeTerm
from zone_events.models import EventAssignment, EventStatus

from .analytics import ORGS, active, bounds, calendar_filters, dated
from .models import PointsTransaction
from .scoring import ZERO


ORDERS = {"rank": "standing, lower(name), id", "name": "lower(name), id", "points_asc": "score, lower(name), id"}


def organization_kind(actor, supplied):
    if actor.role == User.Role.ZONE:
        kind = supplied or "cluster"
    else:
        kind = actor.role
        if supplied and supplied != kind:
            raise NotFound()
    if kind not in ORGS:
        raise ValidationError({"kind": "Select Cluster or Unit."})
    return kind


def ranking_query(kind, values, params, tz):
    start, end = calendar_filters(params)
    limits = bounds(start, end, tz)
    historical = params.get("population") == "historical"
    if params.get("population", "") not in {"", "current", "historical"}:
        raise ValidationError({"population": "Select an eligible population."})
    cutoff = end
    if values.get("term_id"):
        cutoff = CommitteeTerm.objects.values_list("end_date", flat=True).get(pk=values["term_id"])
    if values.get("reporting_period_id"):
        cutoff = ReportingPeriod.objects.values_list("end_date", flat=True).get(pk=values["reporting_period_id"])
    if end and cutoff:
        cutoff = min(end, cutoff)
    owner = f"{kind}_id"
    organizations = ORGS[kind].objects.order_by()
    if historical:
        cutoff = cutoff or timezone.localdate(timezone=tz)
        organizations = dated(organizations, "created_at", bounds(None, cutoff, tz))
    else:
        organizations = organizations.filter(active(kind))
    if event := values.get("event_id"):
        assigned = EventAssignment.objects.filter(event_id=event, **{owner: OuterRef("pk")})
        if not historical:
            assigned = assigned.filter(withdrawn_at__isnull=True, event__visible_at__lte=timezone.now(),
                                       event__status__in=(EventStatus.PUBLISHED, EventStatus.CLOSED))
        organizations = organizations.filter(Exists(assigned))
    ownership = {owner: OuterRef("pk")}
    ledger = dated(PointsTransaction.objects.filter(**values, **ownership), "created_at", limits)
    score = ledger.order_by().values(owner).annotate(total=Sum("amount")).values("total")
    activities = dated(Activity.objects.filter(**values, **ownership).exclude(status=State.DRAFT), "submitted_at", limits)
    reports = activities.order_by().values(owner).annotate(total=Count("pk")).values("total")
    approvals = activities.filter(status=State.APPROVED).order_by().values(owner).annotate(total=Count("pk")).values("total")
    points = Coalesce(Subquery(score), Value(ZERO), output_field=DecimalField(max_digits=20, decimal_places=2))
    return organizations.annotate(
        score=points, standing=Window(Rank(), order_by=points.desc()),
        approved=Coalesce(Subquery(approvals), Value(0)), reports=Coalesce(Subquery(reports), Value(0)),
    ).values("pk", "name", "code", "logo", "score", "standing", "approved", "reports")


def rank_rows(kind, query, *, search="", sort="rank", offset=0, limit=20, identities=()):
    if sort not in ORDERS:
        raise ValidationError({"sort": "Select a valid ordering."})
    query_sql, query_params = query.query.sql_with_params()
    cte = f"WITH ranked(id, name, code, logo, score, standing, approved, reports) AS ({query_sql})"
    selected = "id, name, code, logo, score, standing, approved, reports"
    search = search.strip()[:150]
    pattern = "%" + connection.ops.prep_for_like_query(search) + "%"
    predicate = "WHERE (name ILIKE %s OR code ILIKE %s)" if search else ""
    conditions = (pattern, pattern) if search else ()
    with connection.cursor() as cursor:
        raw, total = [], 0
        if limit:
            cursor.execute(f"{cte} SELECT {selected}, COUNT(*) OVER () FROM ranked {predicate} "
                           f"ORDER BY {ORDERS[sort]} LIMIT %s OFFSET %s", (*query_params, *conditions, limit, offset))
            raw = cursor.fetchall()
            total = raw[0][-1] if raw else 0
            if not raw and offset:
                cursor.execute(f"{cte} SELECT COUNT(*) FROM ranked {predicate}", (*query_params, *conditions))
                total = cursor.fetchone()[0]
        pinned = []
        if identities:
            cursor.execute(f"{cte} SELECT {selected} FROM ranked WHERE id = ANY(%s) ORDER BY {ORDERS['rank']}",
                           (*query_params, list(identities)))
            pinned = cursor.fetchall()
    return total, [rank_row(kind, row) for row in raw], [rank_row(kind, row) for row in pinned]


def rank_row(kind, row):
    pk, name, code, logo, score, standing, approved, reports = row[:8]
    return {
        "id": pk, "name": name, "code": code, "rank": standing, "points": str(score),
        "approved": approved, "reports": reports,
        "logo_url": f"/api/analytics/rankings/{kind}/{pk}/logo/" if logo else None,
    }
