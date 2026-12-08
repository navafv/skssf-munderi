from collections.abc import Mapping

from rest_framework import serializers
from rest_framework.exceptions import ValidationError


class StrictInput:
    def to_internal_value(self, data):
        if isinstance(data, Mapping):
            writable = {name for name, field in self.fields.items() if not field.read_only}
            if data.keys() - writable:
                raise serializers.ValidationError("One or more fields cannot be changed here.")
        return super().to_internal_value(data)


def optional_id(value, field):
    if value in (None, ""):
        return None
    if isinstance(value, int) and not isinstance(value, bool):
        number = value
    elif isinstance(value, str) and value.isascii() and value.isdecimal() and len(value) <= 19:
        number = int(value)
    else:
        raise ValidationError({field: "Select a valid identifier."})
    if not 1 <= number <= 2**63 - 1:
        raise ValidationError({field: "Select a valid identifier."})
    return number


def action_data(data):
    if not isinstance(data, Mapping):
        raise ValidationError({"action": "Provide an action and its fields."})
    action = data.get("action")
    if not isinstance(action, str) or not action:
        raise ValidationError({"action": "Select an available action."})
    return {key: data[key] for key in data}
