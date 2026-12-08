from django.contrib.auth.validators import UnicodeUsernameValidator
from rest_framework import serializers

from .models import User, organization_access_issue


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
            "organization", "is_staff", "must_change_password",
        )

    def get_organization(self, user):
        organization = user.organization
        return {"id": organization.pk, "name": organization.name, "code": organization.code}


def account_organization_access(organization):
    reason = organization_access_issue(organization)
    return {"eligible_for_active_account": not reason, "ineligibility_reason": reason}


class ManagedAccountOutput(AccountOutput):
    capabilities = serializers.SerializerMethodField()

    class Meta(AccountOutput.Meta):
        fields = (*AccountOutput.Meta.fields, "is_active", "capabilities")

    def get_organization(self, user):
        return {**super().get_organization(user), **account_organization_access(user.organization)}

    def get_capabilities(self, user):
        actor = self.context["actor"]
        managed = actor.is_superuser or not user.has_django_privileges
        last_admin = user.role == User.Role.ZONE and user.is_active and not any(
            pk != user.pk for pk in self.context["admin_ids"]
        )
        organization_issue = organization_access_issue(user.organization)
        return {
            "edit": managed,
            "reset_password": managed and actor.pk != user.pk,
            "activate": managed and not user.is_active and not organization_issue,
            "suspend": managed and user.is_active and not last_admin,
            "change_role": managed and not user.has_django_privileges and not self.context["scoped"] and not last_admin,
            "management_reason": "Only a Django superuser can manage this account." if not managed else "",
            "activation_reason": organization_issue if managed and not user.is_active else "",
            "suspension_reason": "Keep at least one active administrative Zone account." if managed and last_admin else "",
            "role_change_reason": ("Django staff and superuser privileges require the Zone role."
                                   if managed and user.has_django_privileges else ""),
        }


class TemporaryPasswordInput(serializers.Serializer):
    temporary_password = serializers.RegexField(r"\A[A-Za-z0-9_-]{43}\Z", write_only=True, trim_whitespace=False)
    reason = serializers.CharField(max_length=500, write_only=True)


class AccountInput(serializers.Serializer):
    username = serializers.CharField(max_length=150, validators=[UnicodeUsernameValidator()])
    email = serializers.EmailField(max_length=254, required=False, allow_blank=True)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    role = serializers.ChoiceField(choices=User.Role.choices)
    organization_id = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False)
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
