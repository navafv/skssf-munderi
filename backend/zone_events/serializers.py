import re
from datetime import UTC
from urllib.parse import urlsplit

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import URLValidator
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import serializers

from activity_config.services import ELIGIBILITY_TYPES, TARGET_MODES
from config.inputs import StrictInput

from .models import AssetKind, Event

INSTAGRAM_HOSTS = {"instagram.com", "www.instagram.com", "m.instagram.com"}
MAX_PK = 2**63 - 1
DATE_FIELDS = ("start_at", "end_at", "submission_opens_at", "deadline_at", "scheduled_at")
DESCRIPTIVE_FIELDS = (
    "description", "venue", "references",
)
EDIT_FIELDS = (
    "title", *DESCRIPTIVE_FIELDS, "wing", "default_points", *DATE_FIELDS,
    "target_type", "target_mode", "cluster_ids", "unit_ids",
)


def format_text(value):
    if re.search(r"<\s*(?:[/!?][a-z!\-]|[a-z][a-z0-9-]*(?:\s|/?>))", value, re.IGNORECASE):
        raise serializers.ValidationError("Use headings, lists and bold text. HTML markup is unavailable.")
    if any(ord(char) < 32 and char not in "\r\n\t" for char in value):
        raise serializers.ValidationError("Remove unsupported control characters.")
    return value


class ReferenceInput(StrictInput, serializers.Serializer):
    platform = serializers.ChoiceField(choices=("instagram", "website"))
    url = serializers.CharField(max_length=1500)
    title = serializers.CharField(required=False, allow_blank=True, max_length=120)
    description = serializers.CharField(required=False, allow_blank=True, max_length=240)

    def validate(self, data):
        value = data["url"]
        try:
            if "\\" in value or any(char.isspace() or ord(char) < 32 or ord(char) == 127 for char in value):
                raise ValueError
            URLValidator(schemes=["https"])(value)
            url = urlsplit(value)
            port = url.port
            if url.username or url.password or "@" in url.netloc or not url.hostname or "%" in url.netloc or port == 0:
                raise ValueError
            if data["platform"] == "instagram" and (url.hostname.lower() not in INSTAGRAM_HOSTS or port not in (None, 443)):
                raise serializers.ValidationError({"url": "Enter a link from instagram.com."})
        except (DjangoValidationError, ValueError) as error:
            raise serializers.ValidationError({"url": "Enter a valid HTTPS link without credentials."}) from error
        return data


class ZoneDateTimeField(serializers.DateTimeField):
    def to_internal_value(self, value):
        if isinstance(value, str):
            try:
                local = parse_datetime(value)
                if local is not None and timezone.is_naive(local):
                    zone = timezone.get_current_timezone()
                    instants = {
                        local.replace(tzinfo=zone, fold=fold).astimezone(UTC) for fold in (0, 1)
                    }
                    valid = [instant for instant in instants if instant.astimezone(zone).replace(tzinfo=None) == local]
                    if len(valid) != 1:
                        raise serializers.ValidationError("Choose an unambiguous local time or specify a UTC offset.")
                    return valid[0]
            except (ValueError, OverflowError) as error:
                raise serializers.ValidationError("Enter a valid date and time.") from error
        return super().to_internal_value(value)


class EventInput(StrictInput, serializers.ModelSerializer):
    start_at = ZoneDateTimeField()
    end_at = ZoneDateTimeField(required=False, allow_null=True)
    default_points = serializers.DecimalField(max_digits=11, decimal_places=2, min_value=0, required=False, allow_null=True)
    submission_opens_at = ZoneDateTimeField()
    deadline_at = ZoneDateTimeField()
    scheduled_at = ZoneDateTimeField(required=False, allow_null=True)
    description = serializers.CharField(max_length=12000, validators=[format_text])
    references = ReferenceInput(many=True, max_length=20, required=False)
    target_type = serializers.ChoiceField(choices=ELIGIBILITY_TYPES, required=False)
    target_mode = serializers.ChoiceField(choices=TARGET_MODES, required=False)
    cluster_ids = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=MAX_PK), required=False, max_length=2000)
    unit_ids = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=MAX_PK), required=False, max_length=2000)

    class Meta:
        model = Event
        fields = EDIT_FIELDS


class PublishInput(StrictInput, serializers.Serializer):
    token = serializers.CharField(max_length=64)


class DeadlineInput(StrictInput, serializers.Serializer):
    deadline_at = ZoneDateTimeField()
    reason = serializers.CharField(max_length=500)


class ReasonInput(StrictInput, serializers.Serializer):
    reason = serializers.CharField(max_length=500)


class AssignmentInput(ReasonInput):
    cluster_ids = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=MAX_PK), required=False, max_length=2000)
    unit_ids = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=MAX_PK), required=False, max_length=2000)


class DuplicateInput(StrictInput, serializers.Serializer):
    title = serializers.CharField(max_length=150)


class AssetInput(StrictInput, serializers.Serializer):
    kind = serializers.ChoiceField(choices=AssetKind.choices)
    file = serializers.FileField()
    title = serializers.CharField(max_length=150, required=False, allow_blank=True)
    caption = serializers.CharField(max_length=500, required=False, allow_blank=True)
    display_order = serializers.IntegerField(min_value=0, max_value=2147483647, required=False)
    zone_only = serializers.BooleanField(required=False)


class AssetMetadata(StrictInput, serializers.Serializer):
    title = serializers.CharField(max_length=150, required=False, allow_blank=True)
    caption = serializers.CharField(max_length=500, required=False, allow_blank=True)
    display_order = serializers.IntegerField(min_value=0, max_value=2147483647, required=False)
    zone_only = serializers.BooleanField(required=False)
    file = serializers.FileField(required=False)
