from rest_framework import serializers

from config.inputs import StrictInput
from organizations.models import ReportingYear, Wing

MAX_PHOTOS = 20
MAX_ATTACHMENTS = 10
MAX_FILE_MB = 2


class WingSerializer(StrictInput, serializers.ModelSerializer):
    class Meta:
        model = Wing
        fields = ("id", "name", "status", "display_order", "updated_at")
        read_only_fields = ("id", "status", "updated_at")

    def validate_name(self, value):
        if self.instance and self.instance.name == value:
            return value
        if Wing.objects.filter(name__iexact=value).exclude(pk=getattr(self.instance, "pk", None)).exists():
            raise serializers.ValidationError("A Wing already has this name.")
        return value


class YearSerializer(StrictInput, serializers.ModelSerializer):
    class Meta:
        model = ReportingYear
        fields = ("id", "name", "start_date", "end_date")

    def validate(self, data):
        start = data.get("start_date", getattr(self.instance, "start_date", None))
        end = data.get("end_date", getattr(self.instance, "end_date", None))
        if start > end:
            raise serializers.ValidationError({"end_date": "Use an end date on or after the start date."})
        if self.instance and (start, end) != (self.instance.start_date, self.instance.end_date):
            if any(getattr(self.instance, relation).exists() for relation in
                   ("event_set", "activity_set", "pointstransaction_set")):
                raise serializers.ValidationError({"start_date": "Dates are locked once the year is used."})
        if ReportingYear.objects.filter(start_date__lte=end, end_date__gte=start).exclude(
            pk=getattr(self.instance, "pk", None)
        ).exists():
            raise serializers.ValidationError({"start_date": "Reporting years cannot overlap."})
        return data
