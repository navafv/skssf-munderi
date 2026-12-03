from django.db import migrations, models


CONTENT_FIELDS = (
    "title", "summary", "report", "start_date", "end_date", "venue",
    "participant_count", "organizer", "contact", "references",
)
MEDIA_FIELDS = ("kind", "title", "caption", "display_order", "is_cover", "original_size")


def preserve_submissions(apps, schema_editor):
    alias = schema_editor.connection.alias
    activity_model = apps.get_model("activities", "Activity")
    revision_model = apps.get_model("reviews", "SubmissionRevision")
    asset_model = apps.get_model("reviews", "RevisionAsset")
    submitted = activity_model.objects.using(alias).filter(status="submitted").select_related("term", "reporting_period").prefetch_related("media")
    for activity in submitted.iterator(chunk_size=100):
        content = {field: getattr(activity, field) for field in CONTENT_FIELDS}
        for field in ("start_date", "end_date"):
            content[field] = content[field].isoformat() if content[field] else None
        revision = revision_model.objects.using(alias).create(
            activity_id=activity.pk, number=1, content=content, submitted_at=activity.submitted_at,
        )
        asset_model.objects.using(alias).bulk_create([
            asset_model(revision_id=revision.pk, file=item.file.name, thumbnail=item.thumbnail.name or "",
                        **{field: getattr(item, field) for field in MEDIA_FIELDS})
            for item in activity.media.all()
        ])
        snapshot = activity.classification_snapshot
        spans = [item for item in (activity.term, activity.reporting_period) if item]
        snapshot.setdefault("date_ranges", [[item.start_date.isoformat(), item.end_date.isoformat()] for item in spans])
        activity_model.objects.using(alias).filter(pk=activity.pk).update(
            current_revision_id=revision.pk, classification_snapshot=snapshot,
        )


APPEND_ONLY = """
CREATE FUNCTION reviews_preserve_original() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status <> 'draft' AND
       (to_jsonb(NEW) - ARRAY['status', 'version', 'updated_at', 'current_revision_id'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'version', 'updated_at', 'current_revision_id']) THEN
        RAISE EXCEPTION 'The original finalized activity is immutable' USING ERRCODE = '23514';
    END IF;
    IF NEW.current_revision_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM reviews_submissionrevision
        WHERE id = NEW.current_revision_id AND activity_id = NEW.id
    ) THEN
        RAISE EXCEPTION 'The revision belongs to another activity' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER reviews_immutable_original BEFORE UPDATE ON activities_activity
FOR EACH ROW EXECUTE FUNCTION reviews_preserve_original();
CREATE FUNCTION reviews_preserve_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Posted activity history is immutable' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER reviews_immutable_revisions BEFORE UPDATE OR DELETE ON reviews_submissionrevision
FOR EACH ROW EXECUTE FUNCTION reviews_preserve_history();
CREATE TRIGGER reviews_immutable_decisions BEFORE UPDATE OR DELETE ON reviews_reviewentry
FOR EACH ROW EXECUTE FUNCTION reviews_preserve_history();
CREATE TRIGGER reviews_immutable_points BEFORE UPDATE OR DELETE ON reviews_pointstransaction
FOR EACH ROW EXECUTE FUNCTION reviews_preserve_history();
CREATE TRIGGER reviews_immutable_evidence BEFORE UPDATE OR DELETE ON reviews_revisionasset
FOR EACH ROW WHEN (OLD.revision_id IS NOT NULL) EXECUTE FUNCTION reviews_preserve_history();
"""

REMOVE_TRIGGERS = """
DROP TRIGGER reviews_immutable_original ON activities_activity;
DROP FUNCTION reviews_preserve_original();
DROP TRIGGER reviews_immutable_revisions ON reviews_submissionrevision;
DROP TRIGGER reviews_immutable_decisions ON reviews_reviewentry;
DROP TRIGGER reviews_immutable_points ON reviews_pointstransaction;
DROP TRIGGER reviews_immutable_evidence ON reviews_revisionasset;
DROP FUNCTION reviews_preserve_history();
"""


class Migration(migrations.Migration):
    dependencies = [("activities", "0002_review_states"), ("reviews", "0001_initial")]
    operations = [
        migrations.AddField(
            model_name="activity", name="current_revision",
            field=models.OneToOneField("reviews.SubmissionRevision", on_delete=models.PROTECT, null=True, related_name="+"),
        ),
        migrations.RunPython(preserve_submissions),
        migrations.RunSQL("SET CONSTRAINTS ALL IMMEDIATE", migrations.RunSQL.noop),
        migrations.AddConstraint(model_name="activity", constraint=models.CheckConstraint(
            condition=models.Q(status="draft", current_revision__isnull=True) |
            (~models.Q(status="draft") & models.Q(current_revision__isnull=False)), name="activity_current_revision",
        )),
        migrations.RunSQL(APPEND_ONLY, REMOVE_TRIGGERS),
    ]
