from django.db import models


class ActivityType(models.TextChoices):
    ASSIGNED = "assigned", "Assigned event"
    INDEPENDENT = "independent", "Independent activity"
