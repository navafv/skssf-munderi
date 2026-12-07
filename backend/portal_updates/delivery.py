from itertools import islice

from django.db.models import Q
from django.utils import timezone

from accounts.models import User
from activity_config.services import eligible_querysets
from organizations.models import OrganizationStatus

from .models import Notification


def scope_for(user):
    return f"{user.role}:{getattr(user, f'{user.role}_id')}"


def recipients(*, clusters=None, units=None, zone=False):
    active = eligible_querysets("both")
    scope = Q(pk__in=[])
    if zone:
        scope |= Q(role=User.Role.ZONE, zone__status=OrganizationStatus.ACTIVE)
    if clusters is not None:
        scope |= Q(role=User.Role.CLUSTER, cluster_id__in=active["clusters"].filter(pk__in=clusters).values("pk"))
    if units is not None:
        scope |= Q(role=User.Role.UNIT, unit_id__in=active["units"].filter(pk__in=units).values("pk"))
    return User.objects.filter(scope, is_active=True)


def for_assignments(rows):
    return recipients(clusters=rows.order_by().values("cluster_id"), units=rows.order_by().values("unit_id"))


def send(users, key, title, message, category, resource="", pk=None, **options):
    rows = (
        Notification(account_id=user.pk, scope=scope_for(user), key=key, title=title[:180], message=message[:500],
                     category=category, resource=resource, resource_id=pk, **options)
        for user in users.only("pk", "role", "zone_id", "cluster_id", "unit_id").iterator(chunk_size=500)
    )
    while batch := list(islice(rows, 500)):
        Notification.objects.bulk_create(batch, ignore_conflicts=True)


TRACKED = {
    "event.published": "New assigned event", "event.recipients_added": "New event assignment",
    "event.edited": "Assigned event updated", "event.deadline_extended": "Submission deadline extended",
    "event.cancelled": "Event cancelled", "event.recipient_withdrawn": "Event assignment withdrawn",
    "activity.submitted": "Activity submitted", "review.resubmitted": "Activity resubmitted",
    "review.start": "Activity review started",
    "review.correction": "Corrections requested", "review.approve": "Activity approved",
    "review.reject": "Activity rejected", "review.reverse": "Approval reversed",
    "points.award": "Points awarded", "points.add": "Points added", "points.deduct": "Points deducted",
    "points.reversal": "Points reversal posted",
    "committee.term_activated": "Committee term activated", "committee.term_closed": "Committee term closed",
    "committee.term_archived": "Committee term archived", "committee.term_updated": "Committee term updated",
}


def expire_submission_reminders(event_id, now, *, accounts=None):
    rows = Notification.objects.filter(resource="event", resource_id=event_id, category="reminder")
    if accounts is not None:
        rows = rows.filter(account_id__in=accounts)
    rows.filter(Q(expires_at__isnull=True) | Q(expires_at__gt=now)).update(expires_at=now)


def deliver_audit(entry):
    # The caller owns the business transaction. Delivery rows roll back with that transaction.
    event = entry.event
    if event == "event.closed":
        expire_submission_reminders(entry.subject_id, timezone.now())
        return
    if event not in TRACKED:
        return
    title, key = TRACKED[event], f"audit:{entry.pk}"
    now = timezone.now()
    pk = entry.subject_id
    if event.startswith("event."):
        from zone_events.models import Event
        record = Event.objects.get(pk=pk)
        if not record.published_at:
            return
        rows = record.assignments.filter(withdrawn_at__isnull=True)
        terminal = event in {"event.cancelled", "event.recipient_withdrawn"}
        eligible_notice = Notification.objects.filter(resource="event", resource_id=pk,
                                                     category__in=("event", "reminder"), visible_at__gt=now)
        if event == "event.recipient_withdrawn":
            rows = record.assignments.filter(pk=entry.details["assignment_id"])
            eligible_notice.filter(account_id__in=for_assignments(rows).values("pk")).update(expires_at=now)
        elif event == "event.cancelled":
            eligible_notice.update(expires_at=now)
        elif event == "event.recipients_added":
            rows = rows.filter(Q(cluster_id__in=entry.details["cluster_ids"]) | Q(unit_id__in=entry.details["unit_ids"]))
        if event in {"event.cancelled", "event.deadline_extended", "event.recipient_withdrawn"}:
            accounts = for_assignments(rows).values("pk") if event == "event.recipient_withdrawn" else None
            expire_submission_reminders(pk, now, accounts=accounts)
        if terminal:
            from activities.models import Activity
            reports = Activity.objects.filter(event=record)
            if event == "event.recipient_withdrawn":
                assignment = rows.first()
                owner = {"cluster_id": assignment.cluster_id} if assignment.cluster_id else {"unit_id": assignment.unit_id}
                reports = reports.filter(**owner)
            Notification.objects.filter(resource="activity", resource_id__in=reports.values("pk"),
                                        category="reminder", expires_at__gt=now).update(expires_at=now)
        if terminal and record.visible_at > now:
            return
        send(for_assignments(rows), key, title, record.title, "event", "event", pk,
             visible_at=now if terminal else record.visible_at, priority="high" if terminal else "normal")
    elif event.startswith(("activity.", "review.")):
        from activities.models import Activity
        row = Activity.objects.get(pk=pk)
        users = recipients(clusters=[row.cluster_id] if row.cluster_id else None, units=[row.unit_id] if row.unit_id else None)
        if event in {"activity.submitted", "review.resubmitted"}:
            send(recipients(zone=True), key, "Submission awaiting review", row.reference_code, "review", "activity", pk)
            Notification.objects.filter(resource="activity", resource_id=pk, category="reminder",
                                        expires_at__gt=now).update(expires_at=now)
            if row.event_id:
                Notification.objects.filter(resource="event", resource_id=row.event_id, category="reminder",
                    account_id__in=users.values("pk"), expires_at__gt=now).update(expires_at=now)
        message = f"{row.reference_code} · Under review" if event == "review.start" else row.reference_code
        send(users, key, title, message, "review" if event.startswith("review.") else "activity",
             "activity", pk, priority="high" if event == "review.correction" else "normal")
    elif event.startswith("points."):
        from reviews.models import PointsTransaction
        row = PointsTransaction.objects.get(pk=pk)
        send(recipients(clusters=[row.cluster_id] if row.cluster_id else None, units=[row.unit_id] if row.unit_id else None),
             key, title, f"{row.amount} points", "points", "points", pk)
    else:
        if event in {"committee.term_closed", "committee.term_archived"} or "end_date" in entry.details.get("fields", ()):
            Notification.objects.filter(resource="committee", resource_id=pk, category="reminder",
                                        expires_at__gt=now).update(expires_at=now)
        orgs = eligible_querysets("both")
        send(recipients(zone=True, clusters=orgs["clusters"].values("pk"), units=orgs["units"].values("pk")),
             key, title, entry.subject_label, "committee", "committee", pk)
