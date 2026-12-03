from decimal import Decimal

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers

from committees.serializers import StrictInput
from organizations.logos import clean_logo
from organizations.models import Wing

from .models import ActivityType, EventCategory, ReportingPeriod

MAX_POINTS = Decimal("10000")
MAX_PHOTOS = 20
MAX_ATTACHMENTS = 10
MAX_FILE_MB = 2


class CategorySerializer(StrictInput, serializers.ModelSerializer):
    description = serializers.CharField(max_length=6000, required=False, allow_blank=True)
    display_order = serializers.IntegerField(min_value=0, max_value=2147483647, required=False)

    class Meta:
        model = EventCategory
        fields = ("id", "name", "code", "description", "color", "display_order", "status", "updated_at")
        read_only_fields = ("id", "status", "updated_at")

    def validate_code(self, value):
        if self.instance and self.instance.code == value:
            return value
        if self.Meta.model.objects.filter(code__iexact=value).exclude(pk=getattr(self.instance, "pk", None)).exists():
            raise serializers.ValidationError("This code is already in use.")
        return value


class WingSerializer(CategorySerializer):
    status = serializers.CharField(read_only=True)
    logo = serializers.FileField(write_only=True, required=False)
    remove_logo = serializers.BooleanField(write_only=True, required=False)
    logo_url = serializers.SerializerMethodField()

    class Meta(CategorySerializer.Meta):
        model = Wing
        fields = (*CategorySerializer.Meta.fields, "logo", "remove_logo", "logo_url")

    def get_logo_url(self, wing):
        if wing.logo:
            return f"/api/activity-config/wing-logos/{wing.pk}/?v={wing.updated_at.isoformat()}"
        return None

    def validate_logo(self, source):
        try:
            return clean_logo(source)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages) from error

    def validate(self, data):
        if data.pop("remove_logo", False):
            if self.instance is None or "logo" in data:
                raise serializers.ValidationError({"logo": "Choose either a replacement logo or removal."})
            data["logo"] = ""
        return data

    def update(self, instance, validated_data):
        previous = instance.logo if "logo" in validated_data else None
        updated = super().update(instance, validated_data)
        if previous and updated.logo.name != previous.name:
            def cleanup():
                if not Wing.objects.filter(logo=previous.name).exists():
                    previous.storage.delete(previous.name)
            transaction.on_commit(cleanup, robust=True)
        return updated


class PeriodSerializer(StrictInput, serializers.ModelSerializer):
    term_name = serializers.CharField(source="term.name", read_only=True)

    class Meta:
        model = ReportingPeriod
        fields = ("id", "name", "term", "term_name", "period_type", "start_date", "end_date", "status", "updated_at")
        read_only_fields = ("id", "status", "updated_at")

    def validate(self, data):
        existing = self.instance
        term = data.get("term", getattr(existing, "term", None))
        kind = data.get("period_type", getattr(existing, "period_type", None))
        start = data.get("start_date", getattr(existing, "start_date", None))
        end = data.get("end_date", getattr(existing, "end_date", None))
        if end < start:
            raise serializers.ValidationError({"end_date": "The end date must be on or after the start date."})
        if not term.start_date <= start <= end <= term.end_date:
            raise serializers.ValidationError({"start_date": "Both dates must fall inside the selected committee term."})
        # Reporting period and term writers share the Zone transaction lock.
        peers = ReportingPeriod.objects.filter(term=term, period_type=kind, start_date__lte=end, end_date__gte=start)
        if peers.exclude(pk=getattr(existing, "pk", None)).exists():
            raise serializers.ValidationError({"start_date": "A period of the same type overlaps these dates in this term."})
        return data


class PolicyInput(StrictInput, serializers.Serializer):
    name = serializers.CharField(max_length=150)
    is_active = serializers.BooleanField(default=True)
    settings = serializers.DictField()


class PolicyCreateInput(PolicyInput):
    activity_type = serializers.ChoiceField(choices=ActivityType.choices)
    wing = serializers.PrimaryKeyRelatedField(queryset=Wing.objects.filter(is_active=True), required=False, allow_null=True)
    category = serializers.PrimaryKeyRelatedField(queryset=EventCategory.objects.filter(status="active"), required=False, allow_null=True)

    def validate(self, data):
        if data.get("wing") and data.get("category"):
            raise serializers.ValidationError("Choose one scope: general, wing or category.")
        return data


class PolicyRevisionInput(PolicyInput):
    expected_version = serializers.IntegerField(min_value=1, max_value=2147483647)


class ScoringSettings(StrictInput, serializers.Serializer):
    eligible = serializers.BooleanField(default=True)
    mode = serializers.ChoiceField(choices=("fixed", "reviewer"), default=None, allow_null=True)
    fixed_points = serializers.DecimalField(max_digits=7, decimal_places=2, min_value=0, max_value=MAX_POINTS, default=None, allow_null=True, coerce_to_string=True)
    max_points = serializers.DecimalField(max_digits=7, decimal_places=2, min_value=0, max_value=MAX_POINTS, default=None, allow_null=True, coerce_to_string=True)
    late_deduction = serializers.DecimalField(max_digits=7, decimal_places=2, min_value=0, max_value=MAX_POINTS, default=None, allow_null=True, coerce_to_string=True)

    def validate(self, data):
        eligible = data["eligible"]
        mode = data["mode"]
        fixed = data["fixed_points"]
        maximum = data["max_points"]
        late = data["late_deduction"]
        if not eligible:
            if self.context["activity_type"] == ActivityType.ASSIGNED:
                raise serializers.ValidationError("Assigned events must be eligible for points.")
            if any(value is not None for value in (mode, fixed, maximum, late)):
                raise serializers.ValidationError("Ineligible activities cannot have points or deductions.")
            return data
        if mode is None or (mode == "fixed" and (fixed is None or maximum is not None)):
            raise serializers.ValidationError("Select a scoring mode and provide only the applicable points value.")
        if mode == "reviewer" and (maximum is None or fixed is not None):
            raise serializers.ValidationError("Reviewer scoring requires a maximum without a fixed amount.")
        if late is not None and late > (fixed if mode == "fixed" else maximum):
            raise serializers.ValidationError("The late deduction cannot exceed the applicable points limit.")
        return data


class SubmissionSettings(StrictInput, serializers.Serializer):
    require_title = serializers.BooleanField(default=True)
    require_description = serializers.BooleanField(default=False)
    require_activity_date = serializers.BooleanField(default=False)
    require_venue = serializers.BooleanField(default=False)
    require_participant_count = serializers.BooleanField(default=False)
    require_photos = serializers.BooleanField(default=False)
    require_instagram = serializers.BooleanField(default=False)
    require_documents = serializers.BooleanField(default=False)
    min_photos = serializers.IntegerField(min_value=0, max_value=MAX_PHOTOS, default=0)
    max_photos = serializers.IntegerField(min_value=0, max_value=MAX_PHOTOS, default=10)
    max_attachments = serializers.IntegerField(min_value=0, max_value=MAX_ATTACHMENTS, default=5)
    max_photo_mb = serializers.IntegerField(min_value=1, max_value=MAX_FILE_MB, default=2)
    max_attachment_mb = serializers.IntegerField(min_value=1, max_value=MAX_FILE_MB, default=2)
    late_policy = serializers.ChoiceField(choices=("reject", "allow", "grace"), default="reject")
    grace_days = serializers.IntegerField(min_value=1, max_value=365, default=None, allow_null=True)
    allow_corrections = serializers.BooleanField(default=True)
    allow_resubmission = serializers.BooleanField(default=False)

    def validate(self, data):
        minimum = data["min_photos"]
        maximum = data["max_photos"]
        if minimum > maximum:
            raise serializers.ValidationError("The minimum number of photos cannot exceed the maximum.")
        if data["require_photos"] != (minimum > 0):
            raise serializers.ValidationError("Set a positive photo minimum only when photos are required.")
        if data["require_documents"] and not data["max_attachments"]:
            raise serializers.ValidationError("Required supporting documents need at least one attachment slot.")
        if (data["late_policy"] == "grace") != (data["grace_days"] is not None):
            raise serializers.ValidationError("Specify grace days only for the grace-period late policy.")
        return data
