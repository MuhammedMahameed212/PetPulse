from datetime import date, timedelta

from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from medications.models import DoseLog, Medication
from pets.models import Pet
from pets.tests import make_user
from sharing.models import PetAccess
from sharing.tests import grant, make_vet

from .models import VetVisit


def visits_url(pet_id: int, visit_id: int | None = None) -> str:
    base = f"/api/pets/{pet_id}/visits/"
    return f"{base}{visit_id}/" if visit_id else base


def payload(**overrides) -> dict:
    data = {
        "visit_date": (timezone.localdate() - timedelta(days=1)).isoformat(),
        "reason": "Limping on front leg",
        "diagnosis": "Mild sprain",
        "treatment": "",
        "recommendations": "Rest for a week",
    }
    data.update(overrides)
    return data


class VisitTestCase(TestCase):
    def setUp(self):
        self.owner = make_user("noa")
        self.owner.first_name, self.owner.last_name = "Noa", "Mizrahi"
        self.owner.save()
        self.pet = Pet.objects.create(owner=self.owner, name="Rex", species="DOG", birth_date=date(2022, 3, 2))
        self.vet = make_vet("cohen", "David", "Cohen", "Haifa Vet Center")
        self.client = APIClient()

    def as_user(self, user):
        self.client.force_authenticate(user)
        return self.client

    def add(self, user, **overrides):
        return self.as_user(user).post(visits_url(self.pet.id), payload(**overrides), format="json")


class US11VisitTests(VisitTestCase):
    def test_add_and_list_newest_first(self):
        first = self.add(self.owner, visit_date="2026-10-01", reason="Checkup")
        self.assertEqual(first.status_code, 201, first.data)
        self.add(self.owner, reason="Limping")
        listed = self.as_user(self.owner).get(visits_url(self.pet.id)).data
        self.assertEqual([v["reason"] for v in listed], ["Limping", "Checkup"])
        body = listed[0]
        self.assertEqual(body["diagnosis"], "Mild sprain")
        self.assertTrue(body["mine"])
        self.assertEqual(body["prescriptions"], [])

    def test_date_and_reason_are_required(self):
        response = self.add(self.owner, visit_date=None, reason="  ")
        self.assertEqual(response.status_code, 400)
        self.assertIn("visit_date", response.data)
        self.assertIn("reason", response.data)

    def test_date_not_in_the_future_nor_before_birth(self):
        tomorrow = (timezone.localdate() + timedelta(days=1)).isoformat()
        response = self.add(self.owner, visit_date=tomorrow)
        self.assertEqual(response.data["visit_date"], ["The visit date can't be in the future."])
        response = self.add(self.owner, visit_date="2022-03-01")
        self.assertEqual(response.data["visit_date"], ["The visit date can't be before Rex was born."])
        self.assertEqual(self.add(self.owner, visit_date="2022-03-02").status_code, 201)

    def test_one_of_diagnosis_treatment_or_recommendations(self):
        response = self.add(self.owner, diagnosis=" ", treatment="", recommendations="")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["non_field_errors"], ["Fill in the diagnosis, treatment or recommendations."])
        self.assertEqual(self.add(self.owner, diagnosis="", treatment="Bandaged", recommendations="").status_code, 201)

    def test_text_is_trimmed_and_limited(self):
        body = self.add(self.owner, reason="  Checkup  ", diagnosis=" Healthy ").data
        self.assertEqual((body["reason"], body["diagnosis"]), ("Checkup", "Healthy"))
        self.assertIn("reason", self.add(self.owner, reason="x" * 201).data)
        self.assertIn("treatment", self.add(self.owner, treatment="x" * 2001).data)

    def test_author_edits_text(self):
        visit_id = self.add(self.owner).data["id"]
        response = self.client.patch(visits_url(self.pet.id, visit_id), {"diagnosis": "Sprain, healing"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(VetVisit.objects.get().diagnosis, "Sprain, healing")

    def test_author_line(self):
        grant(self.pet, self.vet, PetAccess.Level.EDIT)
        plain_vet = make_vet("levi", "Ron", "Levi")
        grant(self.pet, plain_vet, PetAccess.Level.EDIT)
        dana = make_user("dana")
        dana.first_name, dana.last_name = "Dana", "Levi"
        dana.save()
        grant(self.pet, dana, PetAccess.Level.EDIT)
        self.assertEqual(self.add(self.vet).data["author"], "Dr. David Cohen · Haifa Vet Center")
        self.assertEqual(self.add(plain_vet).data["author"], "Dr. Ron Levi")
        self.assertEqual(self.add(self.owner).data["author"], "Noa Mizrahi (owner)")
        self.assertEqual(self.add(dana).data["author"], "Dana Levi")
        self.vet.delete()
        authors = [v["author"] for v in self.as_user(self.owner).get(visits_url(self.pet.id)).data]
        self.assertIn("A deleted account", authors)


class US11VisitAccessTests(VisitTestCase):
    def test_owner_and_edit_add_view_and_record_cannot(self):
        self.assertEqual(self.add(self.owner).status_code, 201)
        grant(self.pet, self.vet, PetAccess.Level.EDIT)
        self.assertEqual(self.add(self.vet).status_code, 201)
        for level in (PetAccess.Level.VIEW, PetAccess.Level.RECORD):
            PetAccess.objects.filter(user=self.vet).update(level=level)
            self.assertEqual(self.add(self.vet).status_code, 403)
            self.assertEqual(self.client.get(visits_url(self.pet.id)).status_code, 200)

    def test_no_access_404_and_signed_out_401(self):
        self.assertEqual(self.add(self.vet).status_code, 404)
        self.assertEqual(self.client.get(visits_url(self.pet.id)).status_code, 404)
        self.assertEqual(APIClient().get(visits_url(self.pet.id)).status_code, 401)

    def test_only_the_author_changes_or_deletes(self):
        grant(self.pet, self.vet, PetAccess.Level.EDIT)
        visit_id = self.add(self.vet).data["id"]
        owner = self.as_user(self.owner)
        self.assertFalse(owner.get(visits_url(self.pet.id, visit_id)).data["mine"])
        self.assertEqual(owner.patch(visits_url(self.pet.id, visit_id), {"reason": "x"}, format="json").status_code, 403)
        self.assertEqual(owner.delete(visits_url(self.pet.id, visit_id)).status_code, 403)
        self.assertEqual(self.as_user(self.vet).delete(visits_url(self.pet.id, visit_id)).status_code, 204)

    def test_author_downgraded_to_view_cannot_change(self):
        grant(self.pet, self.vet, PetAccess.Level.EDIT)
        visit_id = self.add(self.vet).data["id"]
        PetAccess.objects.filter(user=self.vet).update(level=PetAccess.Level.VIEW)
        response = self.client.patch(visits_url(self.pet.id, visit_id), {"reason": "x"}, format="json")
        self.assertEqual(response.status_code, 403)
        PetAccess.objects.filter(user=self.vet).delete()
        self.assertEqual(self.client.get(visits_url(self.pet.id, visit_id)).status_code, 404)


def line(**overrides) -> dict:
    data = {"name": "Carprofen", "dosage": "1 tablet", "frequency": "DAILY", "dose_times": ["08:00"], "days": 7}
    data.update(overrides)
    return data


class US11PrescriptionTests(VisitTestCase):
    def setUp(self):
        super().setUp()
        grant(self.pet, self.vet, PetAccess.Level.EDIT)

    def test_each_line_becomes_a_linked_medicine(self):
        response = self.add(self.vet, visit_date="2026-12-01", prescriptions=[
            line(),
            line(name="Gabapentin", dosage="50 mg", frequency="AS_NEEDED", dose_times=[], days=None),
        ])
        self.assertEqual(response.status_code, 201, response.data)
        visit = VetVisit.objects.get()
        meds = {m.name: m for m in Medication.objects.all()}
        self.assertEqual(set(meds), {"Carprofen", "Gabapentin"})
        carprofen, gabapentin = meds["Carprofen"], meds["Gabapentin"]
        self.assertEqual((carprofen.start_date, carprofen.end_date), (date(2026, 12, 1), date(2026, 12, 7)))
        self.assertEqual((gabapentin.start_date, gabapentin.end_date), (date(2026, 12, 1), None))
        self.assertEqual(gabapentin.dose_times, [])
        for med in meds.values():
            self.assertEqual((med.visit_id, med.pet_id, med.created_by_id), (visit.id, self.pet.id, self.vet.id))
        self.assertEqual(
            response.data["prescriptions"][0],
            {"id": carprofen.id, "name": "Carprofen", "dosage": "1 tablet", "frequency": "DAILY",
             "dose_times": ["08:00"], "start_date": "2026-12-01", "end_date": "2026-12-07"},
        )

    def test_a_bad_line_saves_nothing(self):
        response = self.add(self.vet, prescriptions=[line(), line(frequency="AS_NEEDED", dose_times=["08:00"])])
        self.assertEqual(response.status_code, 400)
        self.assertEqual(list(response.data["prescriptions"]), [1])  # errors by line number, only the bad line
        self.assertIn("dose_times", response.data["prescriptions"][1])
        self.assertFalse(VetVisit.objects.exists())
        self.assertFalse(Medication.objects.exists())

    def test_line_rules(self):
        for bad in (line(days=0), line(days=366), line(name=" "), line(dose_times=["8am"])):
            self.assertEqual(self.add(self.vet, prescriptions=[bad]).status_code, 400, bad)
        response = self.add(self.vet, prescriptions=[line()] * 11)
        self.assertEqual(response.data["prescriptions"], ["Add at most 10 medicines to one visit."])
        self.assertFalse(Medication.objects.exists())

    def test_editing_a_visit_cannot_send_prescriptions(self):
        visit_id = self.add(self.vet, prescriptions=[line()]).data["id"]
        response = self.client.patch(visits_url(self.pet.id, visit_id), {"prescriptions": [line(name="Other")]}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["prescriptions"], ["Change prescribed medicines in Medications."])
        self.assertEqual(Medication.objects.count(), 1)

    def test_deleting_a_visit_keeps_its_medicines(self):
        visit_id = self.add(self.vet, prescriptions=[line()]).data["id"]
        med = Medication.objects.get()
        DoseLog.objects.create(medication=med, scheduled_date=timezone.localdate(), scheduled_time="08:00")
        self.client.delete(visits_url(self.pet.id, visit_id))
        med.refresh_from_db()
        self.assertIsNone(med.visit_id)
        self.assertEqual(med.doses.count(), 1)

    def test_medicines_show_the_visit_date(self):
        self.add(self.vet, visit_date="2026-12-01", prescriptions=[line()])
        Medication.objects.create(pet=self.pet, name="Apoquel", dosage="1", frequency="AS_NEEDED", start_date=date(2026, 1, 1))
        meds = {m["name"]: m for m in self.client.get(f"/api/pets/{self.pet.id}/medications/").data}
        self.assertEqual(meds["Carprofen"]["visit_date"], "2026-12-01")
        self.assertIsNone(meds["Apoquel"]["visit_date"])


class US11ReviewFixTests(VisitTestCase):
    def setUp(self):
        super().setUp()
        grant(self.pet, self.vet, PetAccess.Level.EDIT)
        self.as_user(self.vet)

    def queries(self, url: str) -> int:
        with CaptureQueriesContext(connection) as captured:
            self.assertEqual(self.client.get(url).status_code, 200)
        return len(captured)

    def test_lists_do_not_query_per_row(self):
        """Visits and Medications cost the same number of queries for 1 visit or 4 (no query per row)."""
        urls = (visits_url(self.pet.id), f"/api/pets/{self.pet.id}/medications/")
        self.add(self.vet, prescriptions=[line()])
        before = [self.queries(url) for url in urls]
        for _ in range(3):
            self.add(self.vet, prescriptions=[line(), line(name="Gabapentin")])
        self.assertEqual([self.queries(url) for url in urls], before)

    def test_moving_the_visit_date_moves_its_medicines(self):
        visit_id = self.add(self.vet, visit_date="2026-12-01", prescriptions=[line(), line(name="Apoquel", days=None)]).data["id"]
        response = self.client.patch(visits_url(self.pet.id, visit_id), {"visit_date": "2026-11-28"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        meds = {m.name: m for m in Medication.objects.all()}
        self.assertEqual((meds["Carprofen"].start_date, meds["Carprofen"].end_date), (date(2026, 11, 28), date(2026, 12, 4)))
        self.assertEqual((meds["Apoquel"].start_date, meds["Apoquel"].end_date), (date(2026, 11, 28), None))
