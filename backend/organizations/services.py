from django.db.models import F, Q

from accounts.models import User
from accounts.security import audit

from .models import Cluster, Unit


def audit_organization(actor, record, event, **details):
    kind = record._meta.model_name
    audit(f"organization.{event}", actor=actor, subject_type=kind,
          subject_id=record.pk, subject_label=record.name, details=details)


def revoke_organization_sessions(record):
    users = User.objects.all()
    if isinstance(record, Cluster):
        users = users.filter(Q(cluster=record) | Q(unit__cluster=record))
    elif isinstance(record, Unit):
        users = users.filter(unit=record)
    users.update(session_version=F("session_version") + 1)
