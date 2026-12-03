from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import PortalAccess, ZoneAccess
from committees.views import optional_id
from organizations.logos import logo_response
from zone_events.models import Event, EventStatus
from zone_events.services import zone_timezone

from .analytics import (
    DIMENSIONS, ORGS, WINDOWS, bounds, breakdown, datasets, date_filters, filters, participation, recent_approvals,
    ranking_events, submission_counts, submission_stats, summarize_submissions, trend,
)
from .points import total_expressions, totals
from .rankings import organization_kind, rank_rows, ranking_query


class Rankings(APIView):
    permission_classes = [PortalAccess]

    def get(self, request):
        actor, params = request.user, request.query_params
        kind = organization_kind(actor, params.get("kind"))
        values = filters(actor, params)
        page = optional_id(params.get("page"), "page") or 1
        if page > 1000000:
            raise ValidationError({"page": "Select a valid page."})
        own = (actor.organization.pk,) if actor.role != User.Role.ZONE else ()
        query = ranking_query(kind, values, params, zone_timezone())
        count, rows, pinned = rank_rows(kind, query, search=params.get("search", ""), sort=params.get("sort", "rank"),
                                        offset=(page - 1) * 20, identities=own)
        return Response({"kind": kind, "count": count, "results": rows, "own": pinned[0] if pinned else None,
                         "previous": page > 1, "next": page * 20 < count})


class RankingLogo(APIView):
    permission_classes = [PortalAccess]

    def get(self, request, kind, pk):
        kind = organization_kind(request.user, kind)
        return logo_response(get_object_or_404(ORGS[kind], pk=pk))


class Options(APIView):
    permission_classes = [PortalAccess]

    def get(self, request):
        actor, params = request.user, request.query_params
        sources = {key: model.objects.all() for key, model in DIMENSIONS.items()}
        sources["event"] = ranking_events(actor)
        if actor.role == User.Role.ZONE:
            sources.update({key: model.objects.all() for key, model in ORGS.items()})
        selected = params.get("filter")
        if selected and selected not in sources:
            raise ValidationError({"filter": "Select a valid choice type."})
        if term := optional_id(params.get("term"), "term"):
            sources["reporting_period"] = sources["reporting_period"].filter(term_id=term)
        result, more = {}, {}
        for key, rows in sources.items():
            if selected and key != selected:
                continue
            label = "title" if key == "event" else "name"
            fields = ("term_id",) if key == "reporting_period" else ()
            rows = list(rows.filter(**{f"{label}__icontains": params.get("search", "").strip()[:150]})
                        .order_by(label, "pk").values("id", label, *fields)[:41])
            result[key] = [{**row, "name": row[label]} for row in rows[:40]]
            more[key] = len(rows) > 40
        return Response({**result, "more": more})


def performance_scope(actor, params):
    kind = params.get("scope", "")
    pk = optional_id(params.get("organization"), "organization")
    mode = params.get("parentage", "historical")
    if mode not in {"historical", "current"}:
        raise ValidationError({"parentage": "Select current membership or historical attribution."})
    if actor.role != User.Role.ZONE:
        if kind or pk:
            raise NotFound()
        return (actor.role, actor.organization.pk, None), actor.organization.name
    if kind == "parent" and pk:
        return (kind, pk, mode), get_object_or_404(ORGS["cluster"], pk=pk).name
    if kind in ORGS:
        return (kind, pk, None), get_object_or_404(ORGS[kind], pk=pk).name if pk else None
    if kind or pk:
        raise ValidationError({"scope": "Select a valid organization scope."})
    return ("", None, None), None


class Performance(APIView):
    permission_classes = [PortalAccess]

    def get(self, request):
        actor, params = request.user, request.query_params
        tz, now = zone_timezone(), timezone.now()
        values = filters(actor, params)
        limits = bounds(*date_filters(params), tz)
        scope, name = performance_scope(actor, params)
        granularity = params.get("interval", "months")
        if granularity not in WINDOWS:
            raise ValidationError({"interval": "Select monthly or annual trends."})
        rows, points, assignments = datasets(actor, values, limits, scope)
        summary = submission_stats(rows)
        dashboard = params.get("dashboard") == "1"
        zone = actor.role == User.Role.ZONE
        rankings = {}
        for kind in ORGS:
            if scope[0] == "parent" or scope[0] and scope[0] != kind:
                continue
            base = ranking_query(kind, values, {}, tz)
            if scope[1]:
                _, _, own = rank_rows(kind, base, limit=0, identities=(scope[1],))
                rankings[kind] = {"own": own[0] if own else None}
                if zone and not dashboard:
                    past = ranking_query(kind, values, {"population": "historical"}, tz)
                    _, _, history = rank_rows(kind, past, limit=0, identities=(scope[1],))
                    rankings[kind]["historical"] = history[0] if history else None
            elif dashboard:
                _, top, _ = rank_rows(kind, base, limit=5)
                rankings[kind] = {"top": top}
        kinds = [scope[0]] if scope[0] in ORGS else ["unit"] if scope[0] == "parent" else ORGS
        result = {
            "organization": name, "summary": summary, "points": totals(points), "rankings": rankings,
            "participation": {kind: participation(assignments, rows, kind, now) for kind in kinds},
            "wings": [] if dashboard and zone else breakdown(rows, points, "wing"),
        }
        if scope[0] == "parent":
            unit_rows = points.order_by().values("unit_id", "unit__name").annotate(**total_expressions()).order_by("-net", "unit_id")[:12]
            result["units"] = [{"id": row["unit_id"], "label": row["unit__name"], "value": str(row["net"])} for row in unit_rows]
        if scope[0] == "parent" and scope[2] == "historical":
            _, _, unscoped = datasets(actor, values, limits, ("unit", None, None))
            result["unattributed_assignments"] = unscoped.filter(parent_cluster__isnull=True).count()
        if not dashboard or not zone:
            result["trend"] = trend(rows, points, tz, granularity, limits, now)
        if not dashboard:
            result.update(categories=breakdown(rows, points, "category"),
                          recent=recent_approvals(rows) if scope[1] and scope[0] != "parent" else [])
        if dashboard and zone:
            events = Event.objects.filter(status=EventStatus.PUBLISHED, visible_at__lte=now)
            result["events"] = events.aggregate(published=Count("pk"),
                ongoing=Count("pk", filter=Q(start_at__lte=now, end_at__gte=now)))
            result["deadlines"] = list(events.filter(deadline_at__gte=now).order_by("deadline_at", "pk")
                                       .values("id", "title", "deadline_at")[:6])
        return Response(result)


class EventPerformance(APIView):
    permission_classes = [ZoneAccess]

    def get(self, request, pk):
        event = get_object_or_404(Event, pk=pk)
        result = {}
        for kind in ORGS:
            rows, points, assignments = datasets(request.user, {"event_id": event.pk}, {}, (kind, None, None))
            result[kind] = {**participation(assignments, rows, kind, timezone.now()), **submission_stats(rows),
                            "points": totals(points)}
        return Response(result)


class Comparison(APIView):
    permission_classes = [ZoneAccess]

    def get(self, request):
        params = request.query_params
        kind = organization_kind(request.user, params.get("kind"))
        ids = list(dict.fromkeys(optional_id(item, "organizations") for item in params.getlist("organizations") if item))
        if not 2 <= len(ids) <= 8:
            raise ValidationError({"organizations": "Select between two and eight organizations of the same type."})
        orgs = ORGS[kind].objects.in_bulk(ids)
        if len(orgs) != len(ids):
            raise NotFound()
        tz = zone_timezone()
        limits = bounds(*date_filters(params), tz)
        values = filters(request.user, params)
        rows, points, assignments = datasets(request.user, values, limits, (kind, None, None))
        owner = f"{kind}_id"
        limit = {f"{owner}__in": ids}
        stats = {row.pop(owner): summarize_submissions(row) for row in
                 rows.filter(**limit).order_by().values(owner).annotate(**submission_counts())}
        amounts = {row.pop(owner): {key: str(value) for key, value in row.items()} for row in
                   points.filter(**limit).order_by().values(owner).annotate(**total_expressions())}
        participation_stats = participation(assignments.filter(**limit), rows, kind, timezone.now(), grouped=True)
        empty_stats = submission_stats(rows.none())
        empty_points = totals(points.none())
        empty_participation = participation(assignments.none(), rows, kind, timezone.now())
        result = []
        for pk in ids:
            result.append({"id": pk, "label": orgs[pk].name, **stats.get(pk, empty_stats), **amounts.get(pk, empty_points),
                           "participation": participation_stats.get(pk, empty_participation)})
        return Response({"kind": kind, "results": result})
