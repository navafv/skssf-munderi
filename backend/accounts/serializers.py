from django.contrib.auth.validators import UnicodeUsernameValidator
from rest_framework import serializers

from .models import User


class LoginInput(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(max_length=1024, trim_whitespace=False, write_only=True)


class PasswordChangeInput(serializers.Serializer):
    current_password = serializers.CharField(max_length=1024, trim_whitespace=False, write_only=True)
    new_password = serializers.CharField(max_length=1024, trim_whitespace=False, write_only=True)


class AccountOutput(serializers.ModelSerializer):
    organization = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id", "username", "email", "first_name", "last_name", "role",
            "organization", "is_active", "is_staff", "must_change_password",
        )

    def get_organization(self, user):
        organization = user.organization
        return {"id": organization.pk, "name": organization.name, "code": organization.code}


class TemporaryPasswordInput(serializers.Serializer):
    temporary_password = serializers.RegexField(r"\A[A-Za-z0-9_-]{43}\Z", write_only=True, trim_whitespace=False)
    reason = serializers.CharField(max_length=500, write_only=True)


class AccountInput(serializers.Serializer):
    username = serializers.CharField(max_length=150, validators=[UnicodeUsernameValidator()])
    email = serializers.EmailField(max_length=254, required=False, allow_blank=True)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    role = serializers.ChoiceField(choices=User.Role.choices)
    organization_id = serializers.IntegerField(min_value=1, max_value=2**63 - 1)
    is_active = serializers.BooleanField(required=False)
    temporary_password = serializers.RegexField(r"\A[A-Za-z0-9_-]{43}\Z", write_only=True,
                                                trim_whitespace=False, required=False)
    reason = serializers.CharField(max_length=500, write_only=True, required=False)

    def to_internal_value(self, data):
        if isinstance(data, dict) and data.keys() - self.fields.keys():
            raise serializers.ValidationError("One or more fields cannot be changed here.")
        return super().to_internal_value(data)

    def validate_username(self, value):
        return User.normalize_username(value)
