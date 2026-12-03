from collections.abc import Mapping

from django.db import transaction
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .logos import clean_logo
from .models import Cluster, Unit, Zone, ZoneSettings

PROFILE_FIELDS = ("name", "code", "description", "address", "contact_name", "contact_email", "contact_phone")


class ProfileSerializer(serializers.ModelSerializer):
    logo = serializers.FileField(write_only=True, required=False)
    remove_logo = serializers.BooleanField(write_only=True, required=False)
    address = serializers.CharField(required=False, allow_blank=True, max_length=6000)
    description = serializers.CharField(required=False, allow_blank=True, max_length=6000)
    logo_url = serializers.SerializerMethodField()
    status = serializers.CharField(read_only=True)

    def get_logo_url(self, record):
        if not record.logo:
            return None
        kind = record._meta.model_name
        path = "branding/logo/" if kind == "zone" else f"organizations/{kind}s/{record.pk}/logo/"
        return f"/api/{path}?v={record.updated_at.isoformat()}"

    def validate_logo(self, source):
        try:
            return clean_logo(source)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages) from error

    def to_internal_value(self, data):
        if isinstance(data, Mapping) and (data.keys() - self.fields.keys() or {"status", "id", "logo_url", "cluster_name", "cluster_status", "updated_at", "created_at"} & data.keys()):
            raise serializers.ValidationError("One or more fields cannot be changed here.")
        return super().to_internal_value(data)

    def update(self, instance, validated_data):
        # Keep file references until the database change commits.
        old_logo = instance.logo if "logo" in validated_data else None
        updated = super().update(instance, validated_data)
        if old_logo and old_logo.name != updated.logo.name:
            transaction.on_commit(lambda: old_logo.storage.delete(old_logo.name), robust=True)
        return updated

    def validate(self, attrs):
        if attrs.pop("remove_logo", False):
            if self.instance is None or "logo" in attrs:
                raise serializers.ValidationError({"logo": "Choose either a replacement logo or removal."})
            attrs["logo"] = ""
        return attrs


class ClusterSerializer(ProfileSerializer):
    class Meta:
        model = Cluster
        fields = ("id", *PROFILE_FIELDS, "logo", "remove_logo", "logo_url", "status", "created_at", "updated_at")
        read_only_fields = ("created_at", "updated_at")


class UnitSerializer(ProfileSerializer):
    cluster_name = serializers.CharField(source="cluster.name", read_only=True)
    cluster_status = serializers.CharField(source="cluster.status", read_only=True)

    class Meta:
        model = Unit
        fields = (*ClusterSerializer.Meta.fields, "cluster", "cluster_name", "cluster_status")
        read_only_fields = ClusterSerializer.Meta.read_only_fields


class ZoneSerializer(ProfileSerializer):
    class Meta:
        model = Zone
        fields = ClusterSerializer.Meta.fields
        read_only_fields = ClusterSerializer.Meta.read_only_fields


class ZoneSettingsSerializer(serializers.ModelSerializer):
    portal_description = serializers.CharField(required=False, allow_blank=True, max_length=6000)

    class Meta:
        model = ZoneSettings
        fields = ("portal_title", "portal_description", "brand_color", "timezone")

    def to_internal_value(self, data):
        if isinstance(data, Mapping) and data.keys() - self.fields.keys():
            raise serializers.ValidationError("One or more settings cannot be changed here.")
        return super().to_internal_value(data)
