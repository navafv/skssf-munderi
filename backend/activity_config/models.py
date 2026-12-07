from django.core.exceptions import ValidationError
from django.db import models

from organizations.date_integrity import check_event_and_activity_dates
from organizations.models import TimestampedRecord
from organizations.validators import validate_brand_color


class CategoryStatus(models.TextChoices):
    ACTIVE = "active", "Active"
    INACTIVE = "inactive", "Inactive"
    ARCHIVED = "archived", "Archived"


class EventCategory(TimestampedRecord):
    name = models.CharField(max_length=150)
    code = models.SlugField(max_length=32, unique=True)
    description = models.TextField(blank=True)
    color = models.CharField(max_length=7, blank=True, validators=[validate_brand_color])
    display_order = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=8, choices=CategoryStatus.choices, default=CategoryStatus.ACTIVE)

    class Meta:
        ordering = ("display_order", "name", "pk")
        constraints = [models.CheckConstraint(
            condition=models.Q(status__in=CategoryStatus.values), name="event_category_valid_status",
        )]

    def __str__(self):
        return self.name


class PeriodType(models.TextChoices):
    MONTHLY = "monthly", "Monthly"
    QUARTERLY = "quarterly", "Quarterly"
    ANNUAL = "annual", "Annual"
    CUSTOM = "custom", "Custom"


class PeriodStatus(models.TextChoices):
    OPEN = "open", "Open"
    CLOSED = "closed", "Closed"
    ARCHIVED = "archived", "Archived"


class ReportingPeriod(TimestampedRecord):
    term = models.ForeignKey("organizations.CommitteeTerm", on_delete=models.PROTECT, related_name="reporting_periods")
    name = models.CharField(max_length=150)
    period_type = models.CharField(max_length=9, choices=PeriodType.choices)
    start_date = models.DateField()
    end_date = models.DateField()
    status = models.CharField(max_length=8, choices=PeriodStatus.choices, default=PeriodStatus.OPEN)

    class Meta:
        ordering = ("-start_date", "name", "pk")
        indexes = [models.Index(fields=("term", "period_type", "start_date"), name="act_period_overlap_idx")]
        constraints = [
            models.CheckConstraint(condition=models.Q(end_date__gte=models.F("start_date")), name="act_period_date_range"),
            models.CheckConstraint(condition=models.Q(period_type__in=PeriodType.values), name="act_period_valid_type"),
            models.CheckConstraint(condition=models.Q(status__in=PeriodStatus.values), name="act_period_valid_status"),
            models.UniqueConstraint(
                fields=("term", "period_type", "start_date", "end_date"), name="act_period_unique_dates",
            ),
        ]

    def __str__(self):
        return self.name

    def linked_records(self):
        return (
            ("events", self.event_set.all()),
            ("activity reports", self.activity_set.all()),
            ("points transactions", self.pointstransaction_set.all()),
        )

    def term_is_locked(self):
        return any(records.exists() for _, records in self.linked_records())

    def clean(self):
        super().clean()
        start, end = self.start_date, self.end_date
        if not (self.term_id and start and end):
            return
        if end < start:
            raise ValidationError({"end_date": "The end date must be on or after the start date."})

        previous = None
        if self.pk:
            previous = ReportingPeriod.objects.filter(pk=self.pk).values_list("term_id", "start_date", "end_date").first()
        if previous and self.term_id != previous[0] and self.term_is_locked():
            raise ValidationError({"term": "Linked events, activity reports or points transactions protect this term. "
                                    "Create a new reporting period for a different committee term."})
        if not self.term.start_date <= start <= end <= self.term.end_date:
            raise ValidationError({"start_date": "Both dates must fall inside the selected committee term."})

        peers = ReportingPeriod.objects.filter(term_id=self.term_id, period_type=self.period_type,
                                              start_date__lte=end, end_date__gte=start)
        if peers.exclude(pk=self.pk).exists():
            raise ValidationError({"start_date": "A period of the same type overlaps these dates in this term."})

        if previous and (start, end) != previous[1:]:
            for category, records in self.linked_records():
                if records.exclude(term_id=self.term_id).exists():
                    raise ValidationError({"term": f"Linked {category} use a different term. "
                                            "Review the existing records before changing the period dates."})
            errors = {}
            check_event_and_activity_dates(errors, start, end, self.event_set.all(), self.activity_set.all())
            if errors:
                raise ValidationError(errors)


class PolicyKind(models.TextChoices):
    SCORING = "scoring", "Scoring"
    SUBMISSION = "submission", "Submission requirements"


class ActivityType(models.TextChoices):
    ASSIGNED = "assigned", "Assigned event"
    INDEPENDENT = "independent", "Independent activity"


class Policy(TimestampedRecord):
    kind = models.CharField(max_length=10, choices=PolicyKind.choices)
    activity_type = models.CharField(max_length=11, choices=ActivityType.choices)
    wing = models.ForeignKey("organizations.Wing", on_delete=models.PROTECT, null=True, blank=True)
    category = models.ForeignKey(EventCategory, on_delete=models.PROTECT, null=True, blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(kind__in=PolicyKind.values), name="act_policy_valid_kind"),
            models.CheckConstraint(condition=models.Q(activity_type__in=ActivityType.values), name="act_policy_valid_type"),
            models.CheckConstraint(
                condition=models.Q(wing__isnull=True) | models.Q(category__isnull=True), name="act_policy_one_scope",
            ),
            models.CheckConstraint(
                condition=models.Q(kind=PolicyKind.SCORING) | models.Q(wing__isnull=True, category__isnull=True),
                name="act_submission_general_scope",
            ),
            models.UniqueConstraint(
                fields=("kind", "activity_type"), condition=models.Q(wing__isnull=True, category__isnull=True),
                name="act_policy_unique_general",
            ),
            models.UniqueConstraint(
                fields=("kind", "activity_type", "wing"), condition=models.Q(wing__isnull=False),
                name="act_policy_unique_wing",
            ),
            models.UniqueConstraint(
                fields=("kind", "activity_type", "category"), condition=models.Q(category__isnull=False),
                name="act_policy_unique_category",
            ),
        ]


class PolicyRevision(models.Model):
    policy = models.ForeignKey(Policy, on_delete=models.PROTECT, related_name="revisions")
    version = models.PositiveIntegerField()
    name = models.CharField(max_length=150)
    settings = models.JSONField(default=dict)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-version",)
        constraints = [
            models.CheckConstraint(condition=models.Q(version__gte=1), name="act_revision_positive_version"),
            models.UniqueConstraint(fields=("policy", "version"), name="act_revision_unique_version"),
        ]
