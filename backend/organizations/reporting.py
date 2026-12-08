from zoneinfo import ZoneInfo

from django.conf import settings
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import ReportingYear, Zone


def year_for_dates(start, end=None, *, required=False):
    """Use explicit reporting-year boundaries. A range must fit in one year."""
    year = None
    if start:
        year = ReportingYear.objects.filter(start_date__lte=start, end_date__gte=end or start).first()
    if year is None and required:
        raise ValidationError({"reporting_year": "The dates must fit within a configured reporting year."})
    return year


def current_year_id():
    zone_key = Zone.objects.filter(singleton=True).values_list("timezone", flat=True).first()
    year = year_for_dates(timezone.localdate(timezone=ZoneInfo(zone_key or settings.TIME_ZONE)))
    return year.pk if year else None
