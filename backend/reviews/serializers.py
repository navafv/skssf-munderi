from rest_framework import serializers

from activities.serializers import EditDraftInput, VersionInput
from activity_config.serializers import MAX_POINTS
from committees.serializers import StrictInput

from .models import ReviewAction


def identifier():
    return serializers.IntegerField(min_value=1, max_value=2**63 - 1)


class ReviewPreviewInput(VersionInput):
    revision = identifier()
    action = serializers.ChoiceField(choices=ReviewAction.choices)
    remarks = serializers.CharField(max_length=4000, allow_blank=True, default="")
    internal_notes = serializers.CharField(max_length=4000, allow_blank=True, default="")
    correction_date = serializers.DateField(required=False, allow_null=True)
    points = serializers.DecimalField(max_digits=7, decimal_places=2, min_value=0, max_value=MAX_POINTS,
                                      required=False, allow_null=True)

    def validate(self, values):
        action = values["action"]
        if action in {ReviewAction.REJECT, ReviewAction.CORRECTION, ReviewAction.REVERSE} and not values["remarks"]:
            raise serializers.ValidationError({"remarks": "Give a reason for this decision."})
        if values.get("correction_date") and action != ReviewAction.CORRECTION:
            raise serializers.ValidationError({"correction_date": "Only correction requests can set a correction deadline."})
        if values.get("points") is not None and action != ReviewAction.APPROVE:
            raise serializers.ValidationError({"points": "Points can only be entered for approval."})
        return values


class ConfirmInput(StrictInput, serializers.Serializer):
    token = serializers.CharField(max_length=64000)


class CorrectionInput(EditDraftInput):
    wing = category = term = reporting_period = None


class AdjustmentInput(StrictInput, serializers.Serializer):
    request_key = serializers.UUIDField()
    organization_type = serializers.ChoiceField(choices=("cluster", "unit"))
    organization = identifier()
    amount = serializers.DecimalField(max_digits=9, decimal_places=2)
    term = identifier()
    reporting_period = identifier()
    wing = identifier()
    category = identifier()
    activity = identifier()
    original = identifier()
    reason = serializers.CharField(max_length=4000)

    def get_fields(self):
        fields = super().get_fields()
        for key in ("wing", "category", "activity", "original"):
            fields[key].required = False
        return fields

    def validate_amount(self, value):
        if not value:
            raise serializers.ValidationError("Enter a positive or negative amount.")
        return value


class ReversalInput(StrictInput, serializers.Serializer):
    request_key = serializers.UUIDField()
    reason = serializers.CharField(max_length=4000)
