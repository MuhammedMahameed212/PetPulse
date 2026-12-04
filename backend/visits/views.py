from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from rest_framework import exceptions, permissions, viewsets

from medications.models import Medication
from pets.access import accessible_pets
from pets.permissions import CanUsePetRecords

from .models import VetVisit
from .serializers import VisitSerializer


class VisitViewSet(viewsets.ModelViewSet):
    """PET-11 (US-11): a pet's vet visits (/api/pets/<pet_id>/visits/). Edit access writes; only the author changes."""

    serializer_class = VisitSerializer
    permission_classes = [permissions.IsAuthenticated, CanUsePetRecords]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_pet(self):
        """Loads the pet from the URL once per request; a pet the user can't access answers 404."""
        if not hasattr(self, "_pet"):
            self._pet = get_object_or_404(accessible_pets(self.request.user), pk=self.kwargs["pet_id"])
        return self._pet

    def get_queryset(self):
        """The pet's visits with their authors and prescribed medicines, in a fixed number of queries."""
        prescriptions = Prefetch("prescriptions", queryset=Medication.objects.order_by("id"))
        return self.get_pet().visits.select_related("created_by", "pet").prefetch_related(prescriptions)

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["pet"] = self.get_pet()
        return context

    def perform_create(self, serializer):
        serializer.save(pet=self.get_pet(), created_by=self.request.user)

    def perform_update(self, serializer):
        self.check_author(serializer.instance)
        serializer.save()

    def perform_destroy(self, instance):
        self.check_author(instance)
        instance.delete()

    def check_author(self, visit: VetVisit):
        """Only the person who wrote the visit changes or deletes it."""
        if visit.created_by_id != self.request.user.id:
            raise exceptions.PermissionDenied("Only the person who wrote this visit can change it.")
