# Implementation Plan: Visit Summary and Prescription (PET-11) — V1

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Progress is ticked in `todo.md`.

**Goal:** People with edit access record vet visits with prescriptions; prescriptions become linked medicines; everyone with access sees visits on the pet page and in the medical file.

**Architecture:** New `visits` app (`VetVisit`, nested viewset via `accessible_pets`, author-only changes). Create validates each prescription line with `MedicationSerializer` and saves the visit and medicines in one `transaction.atomic`. `Medication.visit` (SET_NULL) links them. A `visit_events` timeline source. Frontend: `VisitsPanel` + `VisitForm`, pure helpers in `visits.js`.

**Tech Stack:** Django 5.2 + DRF, React 18, `node --test`. Two migrations (visits 0001, medications `visit`), no new dependencies.

**Spec:** `docs/PET-11-visit-summary/spec.md` (approved 2026-12-04). Tasks: `todo.md`.

## Global Constraints

- Messages (exact): "The visit date can't be in the future." · "The visit date can't be before {pet} was born." · "Fill in the diagnosis, treatment or recommendations." · "Change prescribed medicines in Medications."
- Lengths: reason 200; diagnosis, treatment, recommendations 2000. Prescriptions ≤ 10 lines; `days` 1–365 or null.
- End date = visit date + days − 1. Author: "Dr. Full Name · Clinic" / "Name (owner)" / "Name" / "A deleted account".
- Section id `visits`, title "Vet visits"; event `("visits", id, "VET_VISIT", "VISITED", visit_date, reason, diagnosis)`.
- Python here: `.venv/Scripts/python`. Commits: none by Claude.

## Architecture Decisions

- **Prescription lines are validated by `MedicationSerializer`** (with `start_date`/`end_date` filled from the visit), so the medicine rules live in one place.
- **Errors per line**, keyed by line number as DRF returns them (`{"prescriptions": {"1": {...}}}`) so the form shows them under the right row.
- **Author-only change** is checked in the viewset like symptoms and care (`created_by == user`), on top of `CanUsePetRecords` edit access.
- **`person_name` from `sharing.serializers`** is reused for the author's name.

## Review Focus

1. A failure while saving the second prescription leaving the visit or the first medicine saved. Task 2 test with a bad second line asserts zero visits and zero medicines.
2. A shared person whose level drops to VIEW still editing their own visit. Task 1 test: author downgraded to VIEW → PATCH 403.
3. Visit dated before the pet's birth or tomorrow (local date). Task 1 tests.
4. Deleting a visit taking its medicines and dose history with it. Task 2 test: medicine and its dose survive, `visit` null.
5. A VIEW person seeing Add/Edit/Delete on visits. Task 4: buttons gated by `canEdit(pet)` + `mine`; checked by hand.

---

## Task 1: `visits` app — visit CRUD and permissions

**Files:** create `backend/visits/{__init__,apps,models,serializers,views,urls,tests}.py` + migration; modify `backend/petpulse_core/{settings,urls}.py`, `.github/workflows/CICD.yml`, `CLAUDE.md` commands.

**Produces:** `visits.models.VetVisit`; `VisitSerializer` (fields per spec, `author`, `mine`, `prescriptions` read-only — empty list until Task 2); `VisitViewSet` at `api/pets/<pet_id>/visits/`.

- [ ] **Tests** (`US11VisitTests`, `US11VisitAccessTests`): create + list newest first; required fields; future date; before birth; none of the three → error; trims; PATCH by author; author line for vet with clinic, vet without clinic, owner, caregiver. Access: owner and EDIT create 201; VIEW and RECORD 403; no access 404; non-author PATCH/DELETE 403; author downgraded to VIEW 403; signed out 401.
- [ ] Run → fail; implement; run `test visits` and the full suite → pass.

## Task 2: Prescriptions become medicines

**Files:** `backend/medications/models.py` (+ migration), `backend/medications/serializers.py` (`visit_date`), `backend/visits/serializers.py`, `backend/visits/tests.py`.

**Consumes:** Task 1 `VisitSerializer`. **Produces:** `prescriptions` write field on create; read shape `[{id,name,dosage,frequency,dose_times,start_date,end_date}]`.

- [ ] **Tests** (`US11PrescriptionTests`): 2 lines → 2 medicines linked, start = visit date, end = +days−1, null days → ongoing, `created_by` = author; as-needed line with times → per-line error, nothing saved (bad 2nd line: 0 visits, 0 medicines); `days` 0 / 366 rejected; > 10 lines rejected; PATCH with prescriptions 400 message; delete visit keeps medicine + dose, `visit` null; medicines API shows `visit_date`.
- [ ] Run → fail; implement (`transaction.atomic`); full suite → pass; `makemigrations --check`.

## Task 3: Timeline source

**Files:** `backend/medical_file/timeline.py`, `backend/medical_file/tests.py`.

- [ ] Test: a visit → event `visits-<id>-visited`, type VET_VISIT, title = reason, detail = diagnosis, section `visits`. Run → fail; add `visit_events`, include in `build_timeline`; full suite → pass.

## Task 4: Frontend

**Files:** `frontend/src/visits.js` + test; `components/VisitsPanel.jsx`, `VisitForm.jsx` (new); `FileEventDetails.jsx`, `MedicalFilePanel.jsx`, `MedicationsPanel.jsx`, `PetProfile.jsx`, `styles.css`.

- [ ] `visits.test.js` first: `prescriptionBody({name:" Carprofen ", dosage:"1 tablet", frequency:"DAILY", times:"08:00, 20:00", days:"7"})` → `{name:"Carprofen", dosage:"1 tablet", frequency:"DAILY", dose_times:["08:00","20:00"], days:7}`; as needed → `dose_times: []`; empty days → `null`. `prescriptionLine` with end date → "Carprofen · 1 tablet · daily at 08:00 · until 09/12/2026". Fail → implement → pass.
- [ ] `VisitsPanel` + `VisitForm` per spec (field and per-row errors, delete confirm dialog, `notifyRecordsChanged`); `VisitsPanel` after `MedicalFilePanel` in `PetProfile`.
- [ ] Medical file: `visits` endpoint + rows, `VISITED: "Visit"`, section name "Vet visits". Medications: "From the visit on …".
- [ ] `npm test && npm run build` → pass.

## Task 5: Finish

- [ ] Full backend suite, `manage.py check`, `makemigrations --check --dry-run`, `npm test`, `npm run build`.
- [ ] `CLAUDE.md`: visits app, new frontend files, timeline note, PET-11 done, PET-27 line. Tick `todo.md`; spec status → implemented. Changes left uncommitted.
