from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.core.exceptions import ValidationError
from django.core.validators import RegexValidator

validate_brand_color = RegexValidator(
    r"\A#[0-9a-fA-F]{6}\Z", "Enter a six-digit hexadecimal color, including #."
)


def validate_timezone(value):
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError) as error:
        raise ValidationError("Enter a valid IANA timezone, such as Asia/Kolkata.") from error
