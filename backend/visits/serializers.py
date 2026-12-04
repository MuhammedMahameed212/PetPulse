from datetime import date, timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from accounts.models import User
from medications.models import Medication
from medications.serializers import MedicationSerializer
from sharing.serializers import person_name

from .models import VetVisit

DETAIL_FIELDS = ("diagnosis", "treatment", "recommendations")
MAX_PRESCRIPTIONS = 10
PRESCRIPTION_FIELDS = ("id", "name", "dosage", "frequency", "dose_times", "start_date", "end_date")


def author_line(visit: VetVisit) -> str:
    """Who wrote the visit: "Dr. David Cohen · Haifa Vet Center", "Noa Mizrahi (owner)" or just the name."""
    user = visit.created_by
    if user is None:
        return "A deleted account"
    name = person_name(user)
    if user.role == User.Role.VETERINARIAN and user.clinic_name:
        return f"{name} · {user.clinic_name}"
    if user.id == visit.pet.owner_id:
        return f"{name} (owner)"
    return name


class PrescriptionLineSerializer(serializers.Serializer):
    """One prescribed medicine: the medicine rules (MedicationSerializer) plus how many days, or None for ongoing."""

    name = serializers.CharField()
    dosage = serializers.CharField()
    frequency = serializers.CharField()
    dose_times = serializers.ListField(child=serializers.CharField(), required=False)
    days = serializers.IntegerField(min_value=1, max_value=365, allow_null=True, required=False, default=None)

    def validate(self, attrs):
        """Checks the line exactly as a medicine; the dates come from the visit, so any start date will do here."""
        days = attrs.pop("days")
        medicine = MedicationSerializer(data={**attrs, "start_date": date.min.isoformat()})
        if not medicine.is_valid():
            raise serializers.ValidationError(medicine.errors)
        fields = {k: v for k, v in medicine.validated_data.items() if k in ("name", "dosage", "frequency", "dose_times")}
        return {**fields, "days": days}


def end_date(start: date, days: int | None) -> date | None:
    """A course of `days` days starting on `start` (7 days from 1 Dec ends 7 Dec); None = ongoing."""
    return start + timedelta(days=days - 1) if days else None


class VisitSerializer(serializers.ModelSerializer):
    """PET-11: a visit summary. The pet comes from the URL (context["pet"]); the author from the request."""

    author = serializers.SerializerMethodField()
    mine = serializers.SerializerMethodField()
    prescriptions = PrescriptionLineSerializer(many=True, required=False, write_only=True)  # create only

    class Meta:
        model = VetVisit
        fields = [
            "id", "visit_date", "reason", "diagnosis", "treatment", "recommendations",
            "author", "mine", "prescriptions", "created_at", "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def get_author(self, visit: VetVisit) -> str:
        return author_line(visit)

    def get_mine(self, visit: VetVisit) -> bool:
        """True if the signed-in user wrote it (the screen shows Edit and Delete)."""
        return visit.created_by_id == self.context["request"].user.id

    def to_representation(self, visit: VetVisit) -> dict:
        """Adds the medicines prescribed at this visit (still linked to it)."""
        data = super().to_representation(visit)
        data["prescriptions"] = [
            {field: getattr(med, field) for field in PRESCRIPTION_FIELDS} for med in visit.prescriptions.all()  # prefetched in id order by the view
        ]
        for med in data["prescriptions"]:
            med["start_date"] = med["start_date"].isoformat()
            med["end_date"] = med["end_date"] and med["end_date"].isoformat()
        return data

    def validate_prescriptions(self, lines: list[dict]) -> list[dict]:
        """Prescriptions come with a new visit only; later changes happen in Medications."""
        if self.instance is not None:
            raise serializers.ValidationError("Change prescribed medicines in Medications.")
        if len(lines) > MAX_PRESCRIPTIONS:
            raise serializers.ValidationError(f"Add at most {MAX_PRESCRIPTIONS} medicines to one visit.")
        return lines

    @transaction.atomic
    def create(self, validated_data: dict) -> VetVisit:
        """Saves the visit and one medicine per prescription line together, or nothing (NFR04)."""
        lines = validated_data.pop("prescriptions", [])
        visit = super().create(validated_data)
        for line in lines:
            days = line.pop("days")
            Medication.objects.create(
                pet=visit.pet, visit=visit, created_by=visit.created_by,
                start_date=visit.visit_date, end_date=end_date(visit.visit_date, days), **line,
            )
        return visit

    @transaction.atomic
    def update(self, visit: VetVisit, validated_data: dict) -> VetVisit:
        """A corrected visit date moves its prescribed medicines by the same number of days (course length kept)."""
        shift = validated_data.get("visit_date", visit.visit_date) - visit.visit_date
        visit = super().update(visit, validated_data)
        if shift:
            for med in visit.prescriptions.all():
                med.start_date += shift
                med.end_date = med.end_date and med.end_date + shift
                med.save(update_fields=["start_date", "end_date", "updated_at"])
        return visit

    def validate_reason(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Enter the reason for the visit.")
        return value

    def validate_diagnosis(self, value: str) -> str:
        return value.strip()

    def validate_treatment(self, value: str) -> str:
        return value.strip()

    def validate_recommendations(self, value: str) -> str:
        return value.strip()

    def validate_visit_date(self, value):
        """Not in the future (local date) and not before the pet was born."""
        pet = self.context["pet"]
        if value > timezone.localdate():
            raise serializers.ValidationError("The visit date can't be in the future.")
        if value < pet.birth_date:
            raise serializers.ValidationError(f"The visit date can't be before {pet.name} was born.")
        return value

    def validate(self, attrs):
        """At least one of diagnosis, treatment or recommendations, counting values kept from before on edit."""
        def after_save(field):
            return attrs[field] if field in attrs else getattr(self.instance, field, "")

        if not any(after_save(field) for field in DETAIL_FIELDS):
            raise serializers.ValidationError("Fill in the diagnosis, treatment or recommendations.")
        return attrs
