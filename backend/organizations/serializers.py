from rest_framework import serializers

from config.inputs import StrictInput
from .models import Cluster, Unit, Zone


class ClusterSerializer(StrictInput, serializers.ModelSerializer):
    class Meta:
        model = Cluster
        fields = ("id", "name", "code", "status", "created_at", "updated_at")
        read_only_fields = ("id", "code", "status", "created_at", "updated_at")


class UnitSerializer(ClusterSerializer):
    cluster_name = serializers.CharField(source="cluster.name", read_only=True)
    cluster_status = serializers.CharField(source="cluster.status", read_only=True)

    class Meta(ClusterSerializer.Meta):
        model = Unit
        fields = (*ClusterSerializer.Meta.fields, "cluster", "cluster_name", "cluster_status")


class ZoneSerializer(ClusterSerializer):
    class Meta(ClusterSerializer.Meta):
        model = Zone
