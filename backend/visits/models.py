from django.conf import settings
from django.db import models


class VetVisit(models.Model):
    """PET-11 (US-11): a visit summary in a pet's medical file; its prescriptions are medicines linked to it."""

    pet = models.ForeignKey("pets.Pet", on_delete=models.CASCADE, related_name="visits")
    visit_date = models.DateField()
    reason = models.CharField(max_length=200)
    diagnosis = models.TextField(max_length=2000, blank=True)
    treatment = models.TextField(max_length=2000, blank=True)
    recommendations = models.TextField(max_length=2000, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-visit_date", "-id"]  # newest first

    def __str__(self) -> str:
        return f"{self.visit_date} · {self.reason}"
