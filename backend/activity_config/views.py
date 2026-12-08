from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.account_views import locked_zone_actor
from accounts.permissions import PortalAccess, ZoneAccess
from accounts.security import audit
from organizations.models import ReportingYear, Wing, WingStatus
from organizations.reporting import current_year_id
from organizations.views import paginate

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


class RecordList(APIView):
    permission_classes = [ZoneAccess]

    def get(self, request, section):
        model, serializer = RESOURCES[section]
        search = request.query_params.get("search", "").strip()[:150]
        rows = model.objects.filter(name__icontains=search)
        state = request.query_params.get("status")
        if section == "wings" and state:
            if state not in WingStatus.values:
                raise ValidationError({"status": "Choose a valid Wing status."})
            rows = rows.filter(status=state)
        return paginate(self, request, rows, lambda page: serializer(page, many=True).data)

    @transaction.atomic
    def post(self, request, section):
        actor = locked_zone_actor(request.user)
        _, serializer = RESOURCES[section]
        supplied = serializer(data=request.data)
        supplied.is_valid(raise_exception=True)
        record = supplied.save()
        log(actor, record, "created")
        return Response(supplied.data, status=201)


class RecordDetail(APIView):
    permission_classes = [ZoneAccess]

    def get(self, request, section, pk):
        model, serializer = RESOURCES[section]
        return Response(serializer(get_object_or_404(model, pk=pk)).data)

    @transaction.atomic
    def patch(self, request, section, pk):
        actor = locked_zone_actor(request.user)
        model, serializer = RESOURCES[section]
        record = get_object_or_404(model, pk=pk)
        if section == "wings" and record.status == WingStatus.ARCHIVED:
            raise ValidationError({"status": "An archived Wing is read-only."})
        supplied = serializer(record, data=request.data, partial=True)
        supplied.is_valid(raise_exception=True)
        supplied.save()
        log(actor, record, "updated")
        return Response(supplied.data)


class WingLifecycle(APIView):
    permission_classes = [ZoneAccess]

    @transaction.atomic
    def post(self, request, pk, action):
        actor = locked_zone_actor(request.user)
        if action not in TRANSITIONS:
            raise NotFound()
        record = get_object_or_404(Wing, pk=pk)
        allowed, target = TRANSITIONS[action]
        if record.status not in (allowed if isinstance(allowed, tuple) else (allowed,)):
            raise ValidationError({"status": "The Wing is not in an eligible state."})
        record.status = target
        record.save(update_fields=("status", "updated_at"))
        log(actor, record, action)
        return Response(WingSerializer(record).data)


class Choices(APIView):
    permission_classes = [PortalAccess]

    def get(self, request):
        return Response({
            "wings": list(Wing.objects.filter(status=WingStatus.ACTIVE).values("id", "name")),
            "years": YearSerializer(ReportingYear.objects.all(), many=True).data,
            "current_year": current_year_id(),
        })
