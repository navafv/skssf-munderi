from datetime import datetime
from decimal import Decimal

from django.db.models import Count, Exists, F, OuterRef, Q, Subquery, Sum
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import NotAuthenticated, NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.account_views import ACCOUNT_RELATIONS
from accounts.models import User
from accounts.permissions import PortalAccess
from accounts.security import audit
from activities.models import SubmissionStatus
from activity_config.models import ActivityType
from config.inputs import optional_id
from config.pagination import page_links
from organizations.models import ReportingYear, Zone
from reviews.analytics import (
    DIMENSIONS, ORGS, available_assignments, bounds, date_filters, dated, eligible_places, event_outcomes, filters,
    participation, submission_stats, submissions, with_receipt,
)
from reviews.models import PointsKind
from reviews.points import ledger_for, totals
from reviews.rankings import organization_kind, rank_rows, ranking_query, ranking_scope
from zone_events.models import EventStatus
from zone_events.services import zone_timezone

from .exporters import pdf, workbook

LIMIT = 2000
PAGE = 25
CATALOG = {
    "clusters": "Cluster directory", "units": "Unit directory", "profile": "Organization profile",
    "org_status": "Organization status summary", "unit_distribution": "Unit distribution by Cluster",
    "events": "Published event register",
    "recipients": "Event recipient and participation register", "outstanding": "Outstanding event submissions",
    "completion": "Event completion and approval",
    "activities": "Activity submission history",
    "activity_groups": "Wing activity distribution",
    "statuses": "Submission and review status summary",
    "points": "Organization points statement",
    "points_groups": "Wing points and net totals",
    "event_points": "Event-specific points", "wing_performance": "Wing-wise performance",
    "rankings": "Same-type leaderboard", "annual_summary": "Annual summary",
}
FAMILIES = {
    "Organizations": ("clusters", "units", "profile", "org_status", "unit_distribution"),
    "Events and participation": ("events", "recipients", "outstanding", "completion"),
    "Activities": ("activities", "activity_groups", "statuses"),
    "Points": ("points", "points_groups", "event_points"),
    "Rankings": ("rankings",),
    "Annual summary": ("annual_summary", "wing_performance"),
}
LOCAL = {"profile", "recipients", "completion", "activities",
         "statuses", "points", "points_groups", "wing_performance", "rankings", "annual_summary"}
DETAIL = ("Organization", "Units or Clusters", "Code", "Status")
DEFINITIONS = [
    "Reports count logical activities once, regardless of revisions.",
    "Completion is reports from eligible event–organization places divided by eligible places. Withdrawn and cancelled places are excluded.",
    "Approval is approved divided by approved and rejected. A zero denominator has no rate.",
    "Net points sum signed transactions, including adjustments and reversals. Dates use the configured Zone timezone.",
    "Selecting a named year excludes unassigned history. Use Unassigned or leave the year blank to include it.",
]
EVENT_DEFINITIONS = {
    "recipients": ["The date filter uses event start dates. Receipt means a finalized assigned-event report for that organization and event, regardless of when it was first submitted."],
    "outstanding": ["The date filter uses event start dates. This list shows eligible assignments with a visible published event, an opened submission window and no finalized assigned-event report."],
    "completion": ["The date filter uses event start dates. Completion, approval, rejection and lateness use the same eligible assignment cohort and its finalized assigned-event reports."],
}


def scope_rows(rows, actor, params, *, has_parent=False):
    if actor.role != User.Role.ZONE:
        if any(params.get(key) for key in ("cluster", "unit")):
            raise NotFound()
        return rows.filter(**{f"{actor.role}_id": actor.organization.pk})
    kind = params.get("kind")
    if kind and kind not in ORGS:
        raise ValidationError({"kind": "Select Cluster or Unit."})
    if kind:
        rows = rows.filter(**{kind + "__isnull": False})
    if unit := optional_id(params.get("unit"), "unit"):
        get_object_or_404(ORGS["unit"], pk=unit)
        rows = rows.filter(unit_id=unit)
    if cluster := optional_id(params.get("cluster"), "cluster"):
        get_object_or_404(ORGS["cluster"], pk=cluster)
        clause = Q(cluster_id=cluster)
        if has_parent:
            clause |= Q(parent_cluster_id=cluster)
        rows = rows.filter(clause)
    return rows


def population(params, kind):
    rows = ORGS[kind].objects.all()
    if pk := optional_id(params.get(kind), kind):
        get_object_or_404(rows, pk=pk)
        rows = rows.filter(pk=pk)
    if kind == "cluster" and params.get("unit"):
        raise ValidationError({"unit": "Choose Unit organization type to filter by Unit."})
    if kind == "unit" and (parent := optional_id(params.get("cluster"), "cluster")):
        get_object_or_404(ORGS["cluster"], pk=parent)
        rows = rows.filter(cluster_id=parent)
    return rows


def dataset(actor, key, params):
    tz = zone_timezone()
    values = filters(actor, params)
    limits = bounds(*date_filters(params), tz)
    if key == "profile":
        org = actor.organization
        return ("Organization", "Type", "Code", "Status", "Current parent"), [(org.name, actor.role, org.code, org.status, org.cluster.name if actor.role == User.Role.UNIT else "")], {}, None
    if key in {"clusters", "units", "org_status", "unit_distribution"}:
        kind = "cluster" if key in {"clusters", "unit_distribution"} else "unit" if key == "units" else organization_kind(actor, params.get("kind"))
        rows = population(params, kind)
        if key == "org_status":
            rows = rows.values("status").annotate(count=Count("pk")).order_by("status")
            return ("Status", "Organizations"), rows, {}, lambda row: (row["status"], row["count"])
        if key == "unit_distribution":
            rows = rows.annotate(unit_count=Count("units")).order_by("name", "pk")
            return ("Cluster", "Code", "Units"), rows, {}, lambda row: (row.name, row.code, row.unit_count)
        rows = rows.select_related("cluster") if kind == "unit" else rows
        return (*DETAIL, "Current parent"), rows, {}, lambda row: (
            row.name, kind, row.code, row.status, row.cluster.name if kind == "unit" else "",
        )
    if key == "rankings":
        kind = organization_kind(actor, params.get("kind"))
        scope = ranking_scope(values, params, tz)
        query = ranking_query(kind, values, scope, tz)
        return ("Rank", "Organization", "Code", "Net points", "Reports", "Approved"), query, {"Organization type": kind}, (kind, scope)
    reports = scope_rows(submissions(actor).filter(**values), actor, params, has_parent=True)
    reports = dated(reports, "submitted_at", limits)
    event_cohort = dated(available_assignments(actor, values), "event__start_at", limits)
    assignments = scope_rows(event_cohort, actor, params, has_parent=True)
    points = dated(scope_rows(ledger_for(actor).filter(**values), actor, params, has_parent=True), "created_at", limits)
    if key == "annual_summary":
        kinds = [organization_kind(actor, params.get("kind"))] if params.get("kind") or actor.role != User.Role.ZONE else ORGS
        year_ids = (
            set(reports.order_by().values_list("reporting_year_id", flat=True).distinct())
            | set(points.order_by().values_list("reporting_year_id", flat=True).distinct())
            | set(assignments.order_by().values_list("event__reporting_year_id", flat=True).distinct())
        )
        if selected_year := values.get("reporting_year_id"):
            year_ids.add(selected_year)
        years = ReportingYear.objects.in_bulk(set(year_ids) - {None})
        ordered_years = sorted(years.values(), key=lambda year: year.start_date, reverse=True)
        slices = [(year.pk, year.name) for year in ordered_years]
        if None in year_ids:
            slices.append((None, "Unassigned historical records"))
        result = []
        now = timezone.now()
        for year_id, label in slices:
            for kind in kinds:
                year_reports = reports.filter(reporting_year_id=year_id, **{f"{kind}__isnull": False})
                year_points = points.filter(reporting_year_id=year_id, **{f"{kind}__isnull": False})
                cohort = participation(assignments.filter(event__reporting_year_id=year_id), actor, kind, now)
                stats = submission_stats(year_reports)
                net = year_points.aggregate(value=Sum("amount", default=Decimal("0.00")))["value"]
                result.append((label, kind, cohort["eligible"], cohort["completed"], cohort["completion_rate"],
                               stats["reports"], stats["approved"], stats["rejected"], stats["late"], net))
        return ("Reporting year", "Organization type", "Eligible places", "Completed places", "Completion %",
                "Reports", "Approved", "Rejected", "Late", "Net points"), result, {}, None
    if key == "wing_performance":
        from organizations.models import Wing
        from reviews.scoring import ZERO
        report_groups = reports.order_by().values("wing_id").annotate(
            reports=Count("pk"), approved=Count("pk", filter=Q(status=SubmissionStatus.APPROVED)),
        )
        point_groups = points.order_by().values("wing_id").annotate(net=Sum("amount"))
        report_for_wing = report_groups.filter(wing_id=OuterRef("pk"))
        points_for_wing = point_groups.filter(wing_id=OuterRef("pk"))
        named = Wing.objects.filter(Exists(report_for_wing) | Exists(points_for_wing)).annotate(
            label=F("name"),
            reports=Subquery(report_for_wing.values("reports")), approved=Subquery(report_for_wing.values("approved")),
            net=Subquery(points_for_wing.values("net")),
        ).values_list("label", "reports", "approved", "net").order_by()
        general_report = report_groups.filter(wing__isnull=True).order_by("wing_id").first()
        general_points = point_groups.filter(wing__isnull=True).order_by("wing_id").first()
        # General is reported explicitly in the summary. Configured wings remain paginated.
        columns = ("Wing", "Reports", "Approved", "Net points")
        summary = {
            **({"General reports": general_report["reports"], "General approved": general_report["approved"]}
               if general_report else {}),
            **({"General net points": general_points["net"]} if general_points else {}),
        }
        return columns, named.order_by("label"), summary, lambda row: (row[0], row[1] or 0, row[2] or 0, row[3] or ZERO)
    state, activity_type = params.get("status"), params.get("activity_type")
    if state:
        if state not in SubmissionStatus.values or state == SubmissionStatus.DRAFT:
            raise ValidationError({"status": "Select a finalized submission status."})
        reports = reports.filter(status=state)
    if activity_type:
        if activity_type not in ActivityType.values:
            raise ValidationError({"activity_type": "Select a valid activity type."})
        reports = reports.filter(activity_type=activity_type)
    if timing := params.get("timing"):
        if timing not in {"on_time", "late"}:
            raise ValidationError({"timing": "Select on time or late submissions."})
        reports = reports.filter(is_late=timing == "late")
    if key == "events":
        from zone_events.models import Event
        rows = Event.objects.filter(pk__in=assignments.order_by().values("event_id")).order_by("-start_at", "pk")
        return ("Event", "Code", "Status", "Start", "End", "Submission deadline"), rows, {}, lambda row: (
            row.title, row.reference_code, row.status, row.start_at, row.end_at, row.deadline_at,
        )
    if key in EVENT_DEFINITIONS:
        now = timezone.now()
        kinds = ORGS if actor.role == User.Role.ZONE else [actor.role]
        summary = {}
        if actor.role == User.Role.ZONE:
            parent_filter = params.get("cluster")
            matching_filters = {name: value for name, value in params.items() if name != "cluster"}
            unknown = scope_rows(event_cohort, actor, matching_filters).filter(unit__isnull=False, parent_cluster__isnull=True)
            label = ("Event cohort Unit assignments with unverified parent excluded by Cluster filter" if parent_filter
                     else "Legacy Unit assignments with unverified parent")
            if key == "outstanding":
                label = "Legacy Unit assignments with unverified parent in the event cohort"
                if parent_filter:
                    label += " before Cluster filtering"
            summary[label] = unknown.count()
        elif key == "recipients":
            summary["Legacy Unit assignments with unverified parent"] = assignments.filter(
                unit__isnull=False, parent_cluster__isnull=True,
            ).count()
        if key == "completion":
            entries = []
            for kind in kinds:
                p = participation(assignments, actor, kind, now)
                s = event_outcomes(assignments, actor, kind, now)
                entries.append((kind, p["assigned"], p["eligible"], p["completed"], p["outstanding"], p["completion_rate"],
                                s["approved"], s["rejected"], s["approval_rate"], s["late"]))
            return ("Type", "Assigned places", "Eligible", "Completed", "Outstanding", "Completion %", "Approved",
                    "Rejected", "Approval %", "Late"), entries, summary, None
        assignments = with_receipt(assignments, actor)
        if key == "outstanding":
            assignments = assignments.filter(eligible_places(now), event__status=EventStatus.PUBLISHED,
                                              event__submission_opens_at__lte=now, has_report=False)
        return ("Event", "Organization", "Code", "Historical parent", "Assigned", "Withdrawn", "Report received"), (
            assignments.select_related("event").order_by("-assigned_at", "pk")
        ), summary, lambda row: (
            row.event.title, row.organization_name, row.organization_code,
            row.parent_cluster_name if row.parent_cluster_id else
                f"Unverified ({row.parent_cluster_name or 'unknown'})" if row.unit_id else "",
            row.assigned_at, row.withdrawn_at, "Yes" if row.has_report else "No",
        )
    if key in {"points", "points_groups", "event_points"}:
        tx_kind = params.get("transaction_type")
        if tx_kind == "manual":
            points = points.filter(kind__in=(PointsKind.ADD, PointsKind.DEDUCT))
        elif tx_kind:
            if tx_kind not in PointsKind.values:
                raise ValidationError({"transaction_type": "Select a valid transaction type."})
            points = points.filter(kind=tx_kind)
        if key == "event_points":
            points = points.filter(event__isnull=False)
        summary = {key: Decimal(value) for key, value in totals(points).items()}
        if key == "points_groups":
            rows = points.values("wing__name").annotate(net=Sum("amount"), count=Count("pk")).order_by("wing__name")
            return ("Wing", "Net points", "Transactions"), rows, summary, lambda row: (
                row["wing__name"] or "General", row["net"], row["count"],
            )
        points = points.select_related("reporting_year", "event", "wing")
        return ("Reference", "Organization", "Code", "Historical parent", "Type", "Points", "Event", "Wing", "Reporting year", "Posted"), points, summary, lambda row: (
            str(row.reference), row.owner_label, row.owner_code, row.parent_label, row.get_kind_display(), row.amount,
            row.event.title if row.event_id else "", row.wing.name if row.wing_id else "General",
            row.reporting_year.name if row.reporting_year_id else "Unassigned", row.created_at,
        )
    summary = submission_stats(reports)
    if key == "statuses":
        rows = reports.values("status").annotate(count=Count("pk")).order_by("status")
        return ("Status", "Reports"), rows, summary, lambda row: (row["status"], row["count"])
    if key == "activity_groups":
        rows = reports.values("wing__name").annotate(count=Count("pk")).order_by("wing__name")
        return ("Wing", "Reports"), rows, summary, lambda row: (row["wing__name"] or "General", row["count"])
    reports = reports.select_related("current_revision", "event", "wing", "reporting_year").order_by("-submitted_at", "-pk")
    return ("Reference", "Title", "Type", "Organization", "Code", "Historical parent", "Event", "Wing", "Reporting year", "Status", "Timing", "First submitted"), reports, summary, lambda row: (
        row.reference_code, row.current_revision.content.get("title") or row.title, row.activity_type,
        row.classification_snapshot["organization_name"], row.classification_snapshot["organization_code"],
        row.classification_snapshot.get("parent_cluster_name") or "", row.event.title if row.event_id else "",
        row.wing.name if row.wing_id else "General",
        row.reporting_year.name if row.reporting_year_id else "Unassigned", row.get_status_display(),
        "Late" if row.is_late else "On time", row.submitted_at,
    )


def report_filters(key, params):
    orgs = {"clusters", "units", "org_status", "unit_distribution", "profile"}
    ledger = {"points", "points_groups", "event_points"}
    events = {"events", "recipients", "outstanding", "completion"}
    allowed = {"page"}
    if key != "profile":
        allowed |= {"kind", "cluster", "unit"}
    if key in orgs:
        if key in {"clusters", "unit_distribution"}:
            allowed -= {"unit", "kind"}
        elif key == "units":
            allowed.discard("kind")
    else:
        allowed |= {*DIMENSIONS, "event"}
        if key == "rankings":
            allowed |= {"population", "year", "month", "from", "through", "search"}
            allowed -= {"cluster", "unit"}
        else:
            allowed |= {"from", "through"}
            if key in ledger:
                allowed.add("transaction_type")
            elif key not in events and key not in {"wing_performance", "annual_summary"}:
                allowed |= {"activity_type", "status", "timing"}
    unknown = {field for field in params if params.get(field) and field not in allowed}
    if unknown:
        raise ValidationError({"detail": "Filters do not apply to this report: " + ", ".join(sorted(unknown))})


def selected_labels(selected):
    from zone_events.models import Event
    sources = {**ORGS, **DIMENSIONS, "event": Event}
    output = {}
    for name, value in selected.items():
        if name == "reporting_year" and value == "unassigned":
            output[name] = "Unassigned historical records"
        elif name in sources and value != "general":
            item = get_object_or_404(sources[name], pk=optional_id(value, name))
            output[name] = item.title if name == "event" else item.name
        else:
            output[name] = value
    return output


def normalize(row, tz, preview):
    return tuple(value.astimezone(tz).replace(tzinfo=None) if isinstance(value, datetime) and timezone.is_aware(value)
                 else str(value) if preview and isinstance(value, Decimal) else value for value in row)


class ReportCatalog(APIView):
    permission_classes = [PortalAccess]

    def get(self, request):
        zone = request.user.role == User.Role.ZONE
        families = [
            {"name": name, "reports": [{"key": key, "name": CATALOG[key]}
                                       for key in keys if zone or key in LOCAL]}
            for name, keys in FAMILIES.items()
        ]
        return Response({"families": [family for family in families if family["reports"]]})


class Report(APIView):
    permission_classes = [PortalAccess]

    def get(self, request, key):
        export = request.query_params.get("export")
        if key not in CATALOG or request.user.role != User.Role.ZONE and key not in LOCAL:
            raise NotFound()
        if export and export not in {"pdf", "xlsx"}:
            raise NotFound()
        params = request.query_params.copy()
        params.pop("export", None)
        if request.user.role != User.Role.ZONE and (params.get("cluster") or params.get("unit") or
                                                   params.get("kind") not in (None, "", request.user.role)):
            raise NotFound()
        report_filters(key, params)
        columns, rows, summary, render = dataset(request.user, key, params)
        page = optional_id(params.get("page"), "page") or 1
        if page > 1000000:
            raise ValidationError({"page": "Select a valid report page."})
        cap = LIMIT + 1 if export else PAGE
        start = 0 if export else (page - 1) * PAGE
        definitions = [*DEFINITIONS, *EVENT_DEFINITIONS.get(key, [])]
        rank_scope = None
        if key == "rankings":
            kind, rank_scope = render
            count, data, _ = rank_rows(kind, rows, offset=start, limit=cap, search=params.get("search", ""))
            data = [(item["rank"], item["name"], item["code"], Decimal(item["points"]), item["reports"], item["approved"]) for item in data]
            summary["Ranking population"] = rank_scope["label"]
            if rank_scope["from"] or rank_scope["through"]:
                summary.update({"Transaction date from": rank_scope["from"], "Transaction date through": rank_scope["through"]})
            else:
                summary["Transaction dates"] = "All dates within the selected classifications"
            if rank_scope["cutoff"]:
                summary["Creation cutoff"] = rank_scope["cutoff"]
            definitions.extend((rank_scope["definition"], "Net points use the transaction date. Report and approval counts use the first-submission date."))
        else:
            count = len(rows) if isinstance(rows, list) else rows.count()
            data = rows[start:start + cap]
            if render:
                data = [render(row) for row in data]
        tz = zone_timezone()
        now = timezone.now().astimezone(tz)
        data = [normalize(row, tz, not export) for row in data]
        selected = {name: params[name] for name in (
            "kind", "cluster", "unit", "reporting_year", "wing", "event", "from", "through",
            "activity_type", "status", "timing", "transaction_type", "population", "year", "month", "search",
        ) if params.get(name)}
        if not export:
            summary = {key: str(value) if isinstance(value, Decimal) else value for key, value in summary.items()}
        filter_labels = selected_labels(selected)
        if rank_scope and "population" in filter_labels:
            filter_labels["population"] = rank_scope["label"]
        metadata = {"title": CATALOG[key], "filters": filter_labels, "summary": summary, "timezone": tz.key,
                    "generated": now.isoformat(timespec="seconds"), "definitions": definitions, "count": count,
                    "limit": LIMIT}
        if rank_scope:
            metadata["rank_scope"] = rank_scope
        if not export:
            return Response({**metadata, "columns": columns, "results": data, **page_links(request, page, PAGE, count)})
        if count > LIMIT or len(data) > LIMIT:
            raise ValidationError({"detail": f"This export exceeds {LIMIT} rows. Narrow the report filters and try again."})
        zone = Zone.objects.get(singleton=True)
        content = pdf(zone, metadata, columns, data) if export == "pdf" else workbook(zone, metadata, columns, data)
        actor = User.objects.select_related(*ACCOUNT_RELATIONS).filter(pk=request.user.pk, is_active=True,
            session_version=request.user.session_version, must_change_password=False).first()
        if not actor or not actor.has_active_organization():
            raise NotAuthenticated()
        audit("report.export", actor=actor, subject_type="report", subject_label=CATALOG[key],
              details={"format": export, "rows": count, "filters": {key: value for key, value in selected.items() if key != "search"}})
        response = HttpResponse(content, content_type="application/pdf" if export == "pdf" else
                                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        response["Content-Disposition"] = f'attachment; filename="skssf-{key.replace("_", "-")}.{export}"'
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response
