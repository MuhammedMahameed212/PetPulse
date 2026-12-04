from django.apps import AppConfig


class VisitsConfig(AppConfig):
    """Registers the vet visits app (PET-11: visit summary and prescription)."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "visits"
