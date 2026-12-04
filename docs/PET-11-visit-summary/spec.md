# Spec: Visit Summary and Prescription (PET-11) — V1

Status: implemented (2026-12-04)
Jira: PET-11 (US-11, FR12), Milestone 4 (PET-27)
Branch: `PET-11-US-11-הזנת-סיכום-טיפול-ומרשם-על-ידי-וטרינר`
Builds on: PET-4 (medicines), PET-16/21 (sharing levels, `accessible_pets`, owner-or-author), PET-2/19 (timeline, Vet visits filter), PET-10 (vet patient page, At a glance).

## Objective

After a visit, the vet (or the owner, when the vet isn't on PetPulse) writes a visit summary into the pet's medical file: date, reason, diagnosis, treatment, recommendations, and a prescription. The owner sees it right away, and each prescribed medicine is ready for dose tracking and reminders.

User story (US-11): As a vet or clinic staff member, I want to enter a treatment summary and a prescription directly into the pet's medical file, so the information is up to date and available to the owner too.

## Acceptance Criteria

| AC | Acceptance criterion | How |
|----|---------------------|-----|
| AC1 | A professional with permission can add a visit summary after a visit | Anyone with edit access (owner, or shared at "Can view and edit") adds visits; the author is shown ("Dr. David Cohen · Haifa Vet Center"). VIEW and RECORD can't add |
| AC2 | Visit date, reason, diagnosis, treatment and recommendations | `VetVisit` fields; date and reason required, at least one of the other three |
| AC3 | A prescription with medicine name, dose, frequency and duration | `prescriptions` lines on create: name, dosage, frequency (daily at set times / as needed), dose times, days. Each line becomes a `Medication` linked to the visit |
| AC4 | Saved in the pet's medical file | Visit + its medicines saved in one transaction (NFR04); a "Vet visit" event on the timeline; prescribed medicines show as STARTED medicines |
| AC5 | The owner can see the summary and prescription after saving | "Vet visits" section on the pet page for everyone with access; event details in the medical file; medicines in Medications with "From the visit on …" |
| AC6 | Entered information can be updated according to permissions | Visit text: its author only, and only while they still have edit access. Prescribed medicines: the existing medicine rule (owner or author) in Medications |

## Decisions (from the design discussion)

- **B: a prescription line becomes a medicine** linked to the visit, one source of truth for what the pet is taking.
- **B: anyone with edit access** can add a visit, with the author shown.
- **New `visits` app, one request saves everything** in a transaction; each line reuses `MedicationSerializer` validation.
- **Duration = days**, or empty for ongoing: end date = visit date + days − 1.
- **Editing a visit changes its text only.** Prescription lines are sent on create only; afterwards medicines are changed in Medications.
- **Deleting a visit keeps its medicines** (and dose history); they just lose the link.

## API

`/api/pets/<pet_id>/visits/` — GET (list, newest first), POST · `/<id>/` — GET, PATCH, DELETE. Loaded through `accessible_pets`; no access → 404.

- Read: any access. Write: edit access (`CanUsePetRecords`). PATCH/DELETE: the author only (others 403).

POST body:
```json
{
  "visit_date": "2026-12-03",
  "reason": "Limping on front leg",
  "diagnosis": "Mild sprain",
  "treatment": "Examined, bandaged",
  "recommendations": "Rest for a week",
  "prescriptions": [
    { "name": "Carprofen", "dosage": "1 tablet", "frequency": "DAILY", "dose_times": ["08:00"], "days": 7 },
    { "name": "Gabapentin", "dosage": "50 mg", "frequency": "AS_NEEDED", "dose_times": [], "days": null }
  ]
}
```

Answer (list, detail, create, update):
```json
{
  "id": 3, "visit_date": "2026-12-03", "reason": "…", "diagnosis": "…", "treatment": "…", "recommendations": "…",
  "author": "Dr. David Cohen · Haifa Vet Center", "mine": true,
  "prescriptions": [{ "id": 11, "name": "Carprofen", "dosage": "1 tablet", "frequency": "DAILY", "dose_times": ["08:00"], "start_date": "2026-12-03", "end_date": "2026-12-09" }],
  "created_at": "…", "updated_at": "…"
}
```

Rules:
- `visit_date` required; not in the future ("The visit date can't be in the future."); not before the pet's birth date ("The visit date can't be before {pet} was born.").
- `reason` required, ≤ 200, trimmed. `diagnosis`, `treatment`, `recommendations` ≤ 2000 each, trimmed; at least one filled ("Fill in the diagnosis, treatment or recommendations.").
- `prescriptions` (create only, optional, at most 10 lines). Each line: MedicationSerializer rules (name, dosage, schedule) + `days` empty or 1–365. Start = visit date; end = visit date + days − 1. Errors come back per line, keyed by line number: `{"prescriptions": {"1": {"dose_times": ["…"]}}}`. Any bad line → nothing saved.
- PATCH with `prescriptions` → 400 "Change prescribed medicines in Medications."
- PATCH with a new `visit_date` moves the visit's prescribed medicines (start and end) by the same number of days, in the same transaction.
- `author`: vets "Dr. Full Name · Clinic" (no clinic → no suffix); the pet's owner "Name (owner)"; anyone else their name. Deleted account → "A deleted account".
- `Medication` gains `visit` (FK, null, `SET_NULL`, related name `prescriptions`); `MedicationSerializer` adds read-only `visit_date`.
- Timeline: `visit_events(pet)` → `event("visits", id, "VET_VISIT", "VISITED", visit_date, reason, diagnosis)`.

## Frontend

- **`VisitsPanel.jsx`** (`RecordSection id="visits"`, title "Vet visits"): newest first; each visit shows date · reason, the author, Diagnosis / Treatment / Recommendations (only filled ones) and "Prescribed: …" lines. "Add visit" for `canEdit(pet)`; Edit and Delete (confirm dialog) when `visit.mine && canEdit(pet)`. Notifies `recordsChanged`.
- **`VisitForm.jsx`**: date (default today), reason, diagnosis, treatment, recommendations; on add only, "Add a prescription" rows (name, dose, daily / as needed, times, days, remove). Field errors under each field and each row (NFR03). On edit, a note: "Prescribed medicines are changed in Medications."
- **`visits.js`** (pure, tested): `blankPrescription()`, `prescriptionBody(row)` (form row → API line: trims, splits times, empty days → null), `lineErrors(fields, i)` (row i's server errors), `visitDetails(visit)` (filled Diagnosis / Treatment / Recommendations). Prescription lines use `glance.medLine` ("Carprofen · 1 tablet · daily at 08:00 · until 09/12/2026").
- **Medical file**: `FileEventDetails` gets `visits` (endpoint + rows: Visit date, Reason, Diagnosis, Treatment, Recommendations, Prescribed, Written by); `MedicalFilePanel` adds `VISITED: "Visit"` and section name "Vet visits".
- **Medications**: a medicine from a visit shows "From the visit on 03/12/2026".
- **PetProfile**: `VisitsPanel` after the medical file.

## Project Structure

```
backend/visits/                    new app: models, serializers, views, urls, tests, migrations
backend/medications/               Medication.visit + migration; serializer visit_date
backend/medical_file/timeline.py   visit_events
backend/petpulse_core/{settings,urls}.py, .github/workflows/CICD.yml, CLAUDE.md
frontend/src/visits.js (+ test)
frontend/src/components/VisitsPanel.jsx, VisitForm.jsx (new); FileEventDetails, MedicalFilePanel, MedicationsPanel, PetProfile
```

## Testing Strategy

- `visits/tests.py`: create with 2 lines → 2 linked medicines with the right dates and author; a bad line saves nothing; field and date rules; at least one of the three; PATCH text only, PATCH with prescriptions 400; delete keeps medicines unlinked; author line for vet, owner, caregiver; access: owner and EDIT write, VIEW/RECORD 403 on write, no access 404, non-author 403 on PATCH/DELETE, signed out 401.
- `medical_file/tests.py`: a visit appears as a VET_VISIT event.
- `visits.test.js`: `prescriptionBody`, `prescriptionLine`.

## Boundaries

- **Always:** load the pet through `accessible_pets`; reuse medicine validation; run backend tests and the frontend build before calling a task done; reference PET-11 in commit messages.
- **Ask first:** new dependencies; changing the medicine rules.
- **Never:** commit or push (the user commits); save half a visit.

## Success Criteria

1. A vet with edit access adds a visit with two prescriptions; the owner sees the visit in Vet visits and the medical file, and both medicines in Medications and At a glance.
2. A bad prescription line shows its error on that line and saves nothing.
3. Only the author edits or deletes a visit; VIEW/RECORD can't add one.
4. Deleting a visit keeps its medicines.
5. All tests and the build pass; `visits` is in INSTALLED_APPS, CI and the CLAUDE.md commands.

## Out of Scope (Deferred)

- Attaching documents to a visit (PET-7), prescription PDF (PET-9), adding prescription lines to a saved visit, consultations (PET-14).
