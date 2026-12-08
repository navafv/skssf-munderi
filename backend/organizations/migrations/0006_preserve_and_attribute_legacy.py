from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import migrations
from django.utils import timezone


# Existing tables for retired features stay intact. This archive captures values from
# live tables whose obsolete columns are removed by the dependent migrations.
ARCHIVE_COLUMNS = {
    "organizations_zone": ("address", "contact_name", "contact_email", "contact_phone", "description", "logo"),
    "organizations_cluster": ("address", "contact_name", "contact_email", "contact_phone", "description", "logo"),
    "organizations_unit": ("address", "contact_name", "contact_email", "contact_phone", "description", "logo"),
    "organizations_wing": ("code", "description", "is_active", "is_archived", "logo", "color"),
    "zone_events_event": ("category_id", "term_id", "reporting_period_id", "summary", "instructions", "guidelines",
                          "organizer", "contact", "scoring_override", "submission_override", "description", "featured"),
    "activities_activity": ("category_id", "term_id", "reporting_period_id", "summary", "organizer", "contact"),
    "reviews_pointstransaction": ("category_id", "term_id", "reporting_period_id"),
    "portal_updates_announcement": ("featured", "priority"),
}


def preserve_and_attribute(apps, schema_editor):
    db = schema_editor.connection.alias

    def rows(app, model):
        return apps.get_model(app, model)._default_manager.using(db)

    with schema_editor.connection.cursor() as cursor:
        locked_tables = ", ".join(schema_editor.quote_name(table) for table in ARCHIVE_COLUMNS)
        cursor.execute(f"LOCK TABLE {locked_tables} IN ACCESS EXCLUSIVE MODE")
        cursor.execute("CREATE TABLE m2_legacy_fields (source_table text NOT NULL, source_id bigint NOT NULL, "
                       "payload jsonb NOT NULL, PRIMARY KEY (source_table, source_id))")
        cursor.execute("REVOKE ALL ON TABLE m2_legacy_fields FROM PUBLIC")
        for table, fields in ARCHIVE_COLUMNS.items():
            sql_table = schema_editor.quote_name(table)
            arguments = ", ".join(f"'{field}', {schema_editor.quote_name(field)}" for field in fields)
            cursor.execute("INSERT INTO m2_legacy_fields (source_table, source_id, payload) "
                           f"SELECT %s, id, jsonb_build_object({arguments}) FROM {sql_table}", [table])
        cursor.execute("CREATE TRIGGER m2_legacy_fields_immutable BEFORE UPDATE OR DELETE ON m2_legacy_fields "
                       "FOR EACH ROW EXECUTE FUNCTION reviews_preserve_history()")

        cursor.execute("ALTER TABLE activities_activity DISABLE TRIGGER reviews_immutable_original")
        cursor.execute("ALTER TABLE reviews_pointstransaction DISABLE TRIGGER reviews_immutable_points")

        default_timezone = settings.TIME_ZONE
        for config in rows("organizations", "ZoneSettings").only("zone_id", "timezone").iterator():
            rows("organizations", "Zone").filter(pk=config.zone_id).update(timezone=config.timezone)
        rows("organizations", "Zone").exclude(pk__in=rows("organizations", "ZoneSettings").values("zone_id")).update(
            timezone=default_timezone
        )
        zone_name = rows("organizations", "Zone").values_list("timezone", flat=True).first() or default_timezone
        zone = ZoneInfo(zone_name)
        cursor.execute("UPDATE organizations_wing SET status = CASE WHEN is_archived THEN 'archived' "
                       "WHEN is_active THEN 'active' ELSE 'inactive' END")

        periods = list(rows("activity_config", "ReportingPeriod").filter(period_type="annual")
                       .order_by("start_date", "end_date", "pk").values("id", "name", "start_date", "end_date"))
        distinct_windows = {}
        for period in periods:
            span = (period["start_date"], period["end_date"])
            distinct_windows.setdefault(span, []).append(period)
        span_ids = {}
        period_ids = {}
        for span, sources in distinct_windows.items():
            start, end = span
            if (end - start).days not in (364, 365):
                continue
            if any(other != span and other[0] <= end and start <= other[1] for other in distinct_windows):
                continue
            name = sources[0]["name"]
            years = rows("organizations", "ReportingYear")
            if years.filter(name=name).exists():
                suffix = f" ({start.isoformat()})"
                name = name[:150-len(suffix)] + suffix
                if years.filter(name=name).exists():
                    name = f"Reporting year {start.isoformat()} to {end.isoformat()}"
            year = years.create(name=name, start_date=start, end_date=end)
            span_ids[span] = year.pk
            for source in sources:
                period_ids[source["id"]] = year.pk

        def matching_year(start, end=None):
            if start is None:
                return None
            return next((pk for (lower, upper), pk in span_ids.items()
                         if lower <= start <= (end or start) <= upper), None)

        events = rows("zone_events", "Event")
        for event in events.only("start_at", "end_at", "publication_timezone", "description", "instructions",
                                 "guidelines", "summary").iterator(chunk_size=250):
            current = ZoneInfo(event.publication_timezone) if event.publication_timezone else zone
            start = timezone.localdate(event.start_at, current)
            end = timezone.localdate(event.end_at, current)
            extras = [f"## {label}\n{value}" for label, value in (
                ("Summary", event.summary), ("Instructions", event.instructions), ("Guidelines", event.guidelines)
            ) if value.strip() and value.strip() != event.description.strip()]
            description = "\n\n".join([event.description, *extras])
            events.filter(pk=event.pk).update(reporting_year_id=matching_year(start, end), description=description)

        activities = rows("activities", "Activity")
        for activity in activities.select_related("event").only(
            "event", "event__reporting_year", "start_date", "end_date"
        ).iterator(chunk_size=250):
            year = (activity.event.reporting_year_id if activity.event_id
                    else matching_year(activity.start_date, activity.end_date))
            if year:
                activities.filter(pk=activity.pk).update(reporting_year_id=year)

        points = rows("reviews", "PointsTransaction")
        for entry in points.exclude(kind="reversal").select_related("activity", "event").only(
            "activity", "activity__reporting_year", "event", "event__reporting_year", "reporting_period"
        ).iterator(chunk_size=250):
            if entry.activity_id:
                year = entry.activity.reporting_year_id
            elif entry.event_id:
                year = entry.event.reporting_year_id
            else:
                year = period_ids.get(entry.reporting_period_id)
            if year:
                points.filter(pk=entry.pk).update(reporting_year_id=year)
        for entry in points.filter(kind="reversal").select_related("original").only(
            "original", "original__reporting_year"
        ).iterator(chunk_size=250):
            if entry.original.reporting_year_id:
                points.filter(pk=entry.pk).update(reporting_year_id=entry.original.reporting_year_id)

        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")
        cursor.execute("ALTER TABLE activities_activity ENABLE TRIGGER reviews_immutable_original")
        cursor.execute("ALTER TABLE reviews_pointstransaction ENABLE TRIGGER reviews_immutable_points")


class Migration(migrations.Migration):
    dependencies = [
        ("organizations", "0005_reporting_year"),
        ("accounts", "0005_audit_integrity"),
        ("committees", "0001_initial"),
        ("zone_events", "0003_reporting_year"),
        ("activities", "0004_reporting_year"),
        ("reviews", "0003_reporting_year"),
        ("portal_updates", "0003_alter_reminderrule_kind"),
    ]
    operations = [migrations.RunPython(preserve_and_attribute)]
