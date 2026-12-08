from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from accounts.account_views import locked_zone_actor
from accounts.api import PortalResource
from accounts.models import User
from accounts.security import audit
from organizations.models import ReportingYear, Wing, WingStatus
from organizations.reporting import current_year_id
from organizations.views import paginate
from zone_events.services import visible_events

from .serializers import WingSerializer, YearSerializer


RESOURCES = {"wings": (Wing, WingSerializer), "years": (ReportingYear, YearSerializer)}
TRANSITIONS = {
    "activate": (WingStatus.INACTIVE, WingStatus.ACTIVE),
    "deactivate": (WingStatus.ACTIVE, WingStatus.INACTIVE),
    "archive": ((WingStatus.ACTIVE, WingStatus.INACTIVE), WingStatus.ARCHIVED),
}


def log(actor, record, action):
    audit(f"activity_config.{action}", actor=actor, subject_type=record._meta.model_name,
          subject_id=record.pk, subject_label=record.name)


class RecordList(PortalResource):

    def get(self, request, section):
        model, serializer = RESOURCES[section]
        search = request.query_params.get("search", "").strip()[:150]
        rows = model.objects.filter(name__icontains=search)
        zone = request.user.role == User.Role.ZONE
        choice = request.query_params.get("choice") == "1" or not zone
        event_choices = request.query_params.get("usage") == "events"
        if event_choices:
            choice = True
            if not zone:
                field = "wing_id" if section == "wings" else "reporting_year_id"
                rows = rows.filter(pk__in=visible_events(request.user).order_by().values(field))
        elif choice and section == "wings":
            rows = rows.filter(status=WingStatus.ACTIVE)
        state = request.query_params.get("status")
        if section == "wings" and state:
            if state not in WingStatus.values:
                raise ValidationError({"status": "Choose a valid Wing status."})
            rows = rows.filter(status=state)
        response = paginate(self, request, rows,
                            (lambda page: [{"id": row.pk, "name": row.name} for row in page]) if choice
                            else (lambda page: serializer(page, many=True).data))
        if section == "years":
            response.data["current_year"] = current_year_id()
        return response

    @transaction.atomic
    def post(self, request, section):
        actor = locked_zone_actor(request.user)
        _, serializer = RESOURCES[section]
        supplied = serializer(data=request.data)
        supplied.is_valid(raise_exception=True)
        record = supplied.save()
        log(actor, record, "created")
        return Response(supplied.data, status=201)


class RecordDetail(PortalResource):

    def get(self, request, section, pk):
        model, serializer = RESOURCES[section]
        rows = model.objects.all()
        local = request.user.role != User.Role.ZONE
        if section == "wings" and local:
            rows = rows.filter(status=WingStatus.ACTIVE)
        record = get_object_or_404(rows, pk=pk)
        return Response({"id": record.pk, "name": record.name} if local else serializer(record).data)

    @transaction.atomic
    def patch(self, request, section, pk):
        actor = locked_zone_actor(request.user)
        model, serializer = RESOURCES[section]
        record = get_object_or_404(model, pk=pk)
        action = request.data.get("action") if isinstance(request.data, dict) else None
        if action is not None:
            if section != "wings" or not isinstance(action, str) or action not in TRANSITIONS or set(request.data) != {"action"}:
                raise ValidationError({"action": "Select an available Wing action."})
            allowed, target = TRANSITIONS[action]
            allowed = allowed if isinstance(allowed, tuple) else (allowed,)
            if record.status not in allowed:
                raise ValidationError({"status": "The Wing is not in an eligible state."})
            record.status = target
            record.save(update_fields=("status", "updated_at"))
            log(actor, record, action)
            return Response(serializer(record).data)
        if section == "wings" and record.status == WingStatus.ARCHIVED:
            raise ValidationError({"status": "An archived Wing is read-only."})
        supplied = serializer(record, data=request.data, partial=True)
        supplied.is_valid(raise_exception=True)
        supplied.save()
        log(actor, record, "updated")
        return Response(supplied.data)
