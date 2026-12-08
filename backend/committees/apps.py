from django.apps import AppConfig


class CommitteesConfig(AppConfig):
    """Keep the existing app label available to the forward migration graph."""
    name = "committees"
