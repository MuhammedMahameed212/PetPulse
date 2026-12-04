# Tasks: Visit Summary and Prescription (PET-11) — V1

Spec: `spec.md` · Plan: `plan.md`
Backend tests: `.venv/bin/python backend/manage.py test petpulse_core accounts pets medications symptoms care medical_file reminders weights sharing summary visits --verbosity=1`
Frontend: `cd frontend && npm test && npm run build`
Commits: none by Claude; the user reviews and commits (`PET-11: …`).

## Task 1: `visits` app — visit CRUD and permissions

**Acceptance criteria:**
- [x] Date, reason, diagnosis, treatment, recommendations with the spec's rules and messages
- [x] Owner and EDIT add; VIEW/RECORD can't; only the author (still with edit access) changes or deletes; no access 404
- [x] Author line for vets, owner and others
- [x] `visits` in INSTALLED_APPS, CI test list and CLAUDE.md commands

**Verification:**
- [x] `test visits` and the full backend suite pass

## Task 2: Prescriptions become medicines

- [x] Each line becomes a medicine linked to the visit (start = visit date, end = + days − 1, author)
- [x] A bad line shows its error and saves nothing
- [x] Editing a visit can't send prescriptions; deleting a visit keeps its medicines
- [x] Medicines show the visit date; migrations committed with the model change

## Task 3: Timeline source

- [x] A visit appears in the medical file as a Vet visit event

## Task 4: Frontend

- [x] `visits.js` helpers with tests
- [x] Vet visits section: list, add with prescriptions, edit, delete, buttons by level and author
- [x] Visit details in the medical file; "From the visit on …" in Medications
- [x] `npm test` and `npm run build` pass
- [ ] Checked by hand in the browser (left to the user)

## Task 5: Finish

- [x] All tests, check, build and `makemigrations --check` pass
- [x] `CLAUDE.md` updated (PET-11 done)
- [x] spec.md Success Criteria 1–5 checked; changes left uncommitted

## Final review fixes

- [x] Visits and Medications lists load in a fixed number of queries (no query per visit or medicine)
- [x] Changing a visit's date moves its prescribed medicines by the same number of days
- [x] When only prescription rows have errors, the form's alert says "Check the medicines below."
