import re
from collections.abc import Mapping

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from organizations.logos import clean_logo
from organizations.models import CommitteeTerm

from .models import Appointment, CommitteeMember, Designation, MemberStatus


class StrictInput:
    def to_internal_value(self, data):
        if isinstance(data, Mapping):
            writable = {name for name, field in self.fields.items() if not field.read_only}
            if data.keys() - writable:
                raise serializers.ValidationError("One or more fields cannot be changed here.")
        return super().to_internal_value(data)


class TermSerializer(StrictInput, serializers.ModelSerializer):
    description = serializers.CharField(max_length=6000, required=False, allow_blank=True)

    class Meta:
        model = CommitteeTerm
        fields = ("id", "name", "description", "start_date", "end_date", "status")
        read_only_fields = ("id", "status")


class DesignationSerializer(StrictInput, serializers.ModelSerializer):
    description = serializers.CharField(max_length=6000, required=False, allow_blank=True)
    display_order = serializers.IntegerField(min_value=0, max_value=2147483647, required=False)
    holder_limit_locked = serializers.BooleanField(read_only=True)

    def get_fields(self):
        fields = super().get_fields()
        if not self.context.get("show_holder_limit"):
            fields.pop("holder_limit_locked")
        return fields

    class Meta:
        model = Designation
        fields = ("id", "name", "description", "display_order", "for_zone", "for_cluster", "for_unit",
                  "is_active", "single_holder", "holder_limit_locked")
        read_only_fields = ("id",)


class ScopeInput(StrictInput, serializers.Serializer):
    organization_type = serializers.ChoiceField(choices=("zone", "cluster", "unit"), required=False)
    organization_id = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False)


class PositionInput(StrictInput, serializers.Serializer):
    designation = serializers.IntegerField(min_value=1, max_value=2**63 - 1)
    wing = serializers.IntegerField(min_value=1, max_value=2**63 - 1, allow_null=True, required=False)
    is_primary = serializers.BooleanField()


class MemberInput(StrictInput, serializers.Serializer):
    full_name = serializers.CharField(max_length=150)
    mobile = serializers.CharField(max_length=32)
    whatsapp = serializers.CharField(max_length=32, allow_blank=True, required=False)
    email = serializers.EmailField(max_length=254, allow_blank=True, required=False)
    address = serializers.CharField(max_length=6000, allow_blank=True, required=False)
    joined_on = serializers.DateField()
    photo = serializers.FileField(required=False)
    remove_photo = serializers.BooleanField(required=False)

    @staticmethod
    def phone(value):
        if not value:
            return ""
        if not re.fullmatch(r"\+?[0-9 ().-]+", value):
            raise serializers.ValidationError("Enter a valid phone number.")
        digits = re.sub(r"[^0-9]", "", value)
        if value.startswith("+"):
            pass
        elif digits.startswith("00"):
            digits = digits[2:]
        elif len(digits) == 11 and digits.startswith("0"):
            digits = "91" + digits[1:]
        elif len(digits) == 10:
            digits = "91" + digits
        if not 7 <= len(digits) <= 15 or digits.startswith("0"):
            raise serializers.ValidationError("Enter a valid phone number with its country code.")
        return "+" + digits

    def validate_mobile(self, value):
        return self.phone(value)

    def validate_whatsapp(self, value):
        return self.phone(value)

    def validate_photo(self, source):
        try:
            return clean_logo(source)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages) from error

    def validate(self, attrs):
        if attrs.pop("remove_photo", False):
            if "photo" in attrs:
                raise serializers.ValidationError({"photo": "Replace or remove the photo in one operation."})
            attrs["photo"] = ""
        return attrs


class AppointmentOutput(serializers.ModelSerializer):
    class Meta:
        model = Appointment
        fields = ("id", "designation", "designation_label", "wing", "wing_label", "is_primary", "created_at", "ended_at")


class MemberOutput(serializers.ModelSerializer):
    organization = serializers.SerializerMethodField()
    term_name = serializers.CharField(source="term.name")
    positions = serializers.SerializerMethodField()
    photo_url = serializers.SerializerMethodField()
    source_term = serializers.SerializerMethodField()

    class Meta:
        model = CommitteeMember
        fields = ("id", "full_name", "mobile", "whatsapp", "email", "address", "joined_on", "status",
                  "term", "term_name", "organization", "positions", "photo_url", "copied_from", "source_term")

    def get_organization(self, member):
        return {"kind": member.organization_kind, "id": member.organization.pk, "name": member.organization.name}

    def get_positions(self, member):
        positions = list(member.appointments.all())
        if self.context.get("history"):
            return AppointmentOutput(sorted(positions, key=lambda item: (item.created_at, item.pk), reverse=True), many=True).data
        live = [position for position in positions if position.ended_at is None]
        if not live and positions and member.status != MemberStatus.ACTIVE:
            last_end = max(position.ended_at for position in positions)
            live = [position for position in positions if position.ended_at == last_end]
        return AppointmentOutput(live, many=True).data

    def get_photo_url(self, member):
        return f"/api/committees/members/{member.pk}/photo/?v={member.updated_at.isoformat()}" if member.photo else None

    def get_source_term(self, member):
        return member.copied_from.term.name if member.copied_from else None


class CopyRow(StrictInput, serializers.Serializer):
    member = serializers.IntegerField(min_value=1, max_value=2**63 - 1)
    positions = PositionInput(many=True, required=False, allow_empty=False, max_length=20)


class TransitionInput(ScopeInput):
    source_term = serializers.IntegerField(min_value=1, max_value=2**63 - 1)
    target_term = serializers.IntegerField(min_value=1, max_value=2**63 - 1)
    members = CopyRow(many=True, allow_empty=False, max_length=50)
    token = serializers.CharField(max_length=64, required=False)
