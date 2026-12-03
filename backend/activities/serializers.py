from rest_framework import serializers

from activity_config.models import EventCategory, ReportingPeriod
from committees.serializers import StrictInput
from organizations.models import CommitteeTerm, Wing
from zone_events.serializers import ReferenceInput, format_text

from .models import MediaKind

CLASSIFICATION_FIELDS = ("wing", "category", "term", "reporting_period")


class DraftReferenceInput(ReferenceInput):
    url = serializers.CharField(max_length=1500, allow_blank=True, required=False)

    def validate(self, data):
        if not data.get("url"):
            return {**data, "url": ""}
        return super().validate(data)


class DraftFields(StrictInput, serializers.Serializer):
    title = serializers.CharField(max_length=150, allow_blank=True, required=False)
    summary = serializers.CharField(max_length=500, allow_blank=True, required=False)
    report = serializers.CharField(max_length=16000, allow_blank=True, required=False, validators=[format_text])
    wing = serializers.PrimaryKeyRelatedField(queryset=Wing.objects.all(), allow_null=True, required=False)
    category = serializers.PrimaryKeyRelatedField(queryset=EventCategory.objects.all(), allow_null=True, required=False)
    term = serializers.PrimaryKeyRelatedField(queryset=CommitteeTerm.objects.all(), allow_null=True, required=False)
    reporting_period = serializers.PrimaryKeyRelatedField(queryset=ReportingPeriod.objects.all(), allow_null=True, required=False)
    start_date = serializers.DateField(allow_null=True, required=False)
    end_date = serializers.DateField(allow_null=True, required=False)
    venue = serializers.CharField(max_length=180, allow_blank=True, required=False)
    participant_count = serializers.IntegerField(min_value=0, max_value=2147483647, allow_null=True, required=False)
    organizer = serializers.CharField(max_length=150, allow_blank=True, required=False)
    contact = serializers.CharField(max_length=180, allow_blank=True, required=False)
    references = DraftReferenceInput(many=True, max_length=20, required=False)

    def to_internal_value(self, data):
        # Reject inherited classification fields before attempting any related-object lookup.
        if self.context.get("assigned") and isinstance(data, dict) and any(key in data for key in CLASSIFICATION_FIELDS):
            raise serializers.ValidationError("This activity inherits classification from its event.")
        return super().to_internal_value(data)


class CreateDraftInput(DraftFields):
    event_id = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False)


class VersionInput(StrictInput, serializers.Serializer):
    version = serializers.IntegerField(min_value=1, max_value=2147483647)


class EditDraftInput(DraftFields):
    version = serializers.IntegerField(min_value=1, max_value=2147483647)


class SubmitInput(VersionInput):
    token = serializers.CharField(min_length=64, max_length=64)


class MediaValues(VersionInput):
    title = serializers.CharField(required=False, allow_blank=True, max_length=150)
    caption = serializers.CharField(required=False, allow_blank=True, max_length=500)
    display_order = serializers.IntegerField(required=False, min_value=0, max_value=2147483647)
    is_cover = serializers.BooleanField(required=False)


class AddMediaInput(MediaValues):
    kind = serializers.ChoiceField(choices=MediaKind.choices)
    file = serializers.FileField()


class EditMediaInput(MediaValues):
    file = serializers.FileField(required=False)
