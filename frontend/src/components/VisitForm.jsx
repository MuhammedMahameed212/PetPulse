import React, { useState } from "react";
import { apiFetch } from "../api";
import { localToday } from "../petAge";
import { blankPrescription, generalErrors, lineErrors, prescriptionBody } from "../visits";

const MAX_PRESCRIPTIONS = 10; // same limit as the API
const TEXT_FIELDS = [
  ["diagnosis", "Diagnosis"],
  ["treatment", "Treatment"],
  ["recommendations", "Recommendations"],
];

function initialForm(visit) {
  if (!visit) return { visit_date: localToday(), reason: "", diagnosis: "", treatment: "", recommendations: "" };
  const { visit_date, reason, diagnosis, treatment, recommendations } = visit;
  return { visit_date, reason, diagnosis, treatment, recommendations };
}

/** A field's error under it, linked with aria-describedby (NFR03). */
function FieldError({ id, messages }) {
  if (!messages) return null;
  return <p className="field-error" id={id}>{[].concat(messages).join(" ")}</p>;
}

/**
 * PET-11 (US-11): add or edit a vet visit. `visit` is null when adding; only then can medicines be prescribed
 * (each becomes a medicine in Medications, saved together with the visit).
 */
export default function VisitForm({ pet, visit, onSaved, onCancel }) {
  const [form, setForm] = useState(() => initialForm(visit));
  const [rows, setRows] = useState([]);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const setRow = (i, field) => (e) => setRows(rows.map((row, j) => (j === i ? { ...row, [field]: e.target.value } : row)));

  const describedBy = (id, messages) => ({ "aria-invalid": Boolean(messages), "aria-describedby": messages ? id : undefined });

  async function handleSubmit(e) {
    e.preventDefault();
    setErrors({});
    setSaving(true);
    const body = visit ? form : { ...form, prescriptions: rows.map(prescriptionBody) };
    try {
      const saved = await apiFetch(visit ? `/pets/${pet.id}/visits/${visit.id}/` : `/pets/${pet.id}/visits/`, {
        method: visit ? "PATCH" : "POST",
        body: JSON.stringify(body),
      });
      onSaved(saved);
    } catch (err) {
      setErrors(err.fields && Object.keys(err.fields).length ? err.fields : { detail: err.message });
      setSaving(false);
    }
  }

  const general = generalErrors(errors); // "fill in one of the three", too many medicines, rows to check, network

  return (
    <form className="med-form" onSubmit={handleSubmit} noValidate>
      <h4 className="med-form-title">{visit ? "Edit visit" : "Add a vet visit"}</h4>
      {general.length > 0 && <div className="error-alert" role="alert">{general.join(" ")}</div>}

      <div className="row-2">
        <div>
          <label htmlFor="visit-date">Visit date</label>
          <input id="visit-date" type="date" className="layer-3-input" value={form.visit_date} onChange={set("visit_date")}
            min={pet.birth_date} max={localToday()} required {...describedBy("visit-date-error", errors.visit_date)} />
          <FieldError id="visit-date-error" messages={errors.visit_date} />
        </div>
        <div>
          <label htmlFor="visit-reason">Reason for the visit</label>
          <input id="visit-reason" className="layer-3-input" value={form.reason} onChange={set("reason")} maxLength={200}
            placeholder="Limping on front leg" required {...describedBy("visit-reason-error", errors.reason)} />
          <FieldError id="visit-reason-error" messages={errors.reason} />
        </div>
      </div>

      <p className="visit-hint">Fill in at least one of these three.</p>
      {TEXT_FIELDS.map(([field, label]) => (
        <div key={field}>
          <label htmlFor={`visit-${field}`}>{label}</label>
          <textarea id={`visit-${field}`} className="layer-3-input sym-notes-input" value={form[field]} onChange={set(field)}
            maxLength={2000} rows={2} {...describedBy(`visit-${field}-error`, errors[field])} />
          <FieldError id={`visit-${field}-error`} messages={errors[field]} />
        </div>
      ))}

      {visit ? (
        <p className="visit-hint">
          Prescribed medicines are changed in Medications. A new visit date moves them by the same number of days.
        </p>
      ) : (
        <fieldset className="visit-rx">
          <legend>Prescription (optional)</legend>
          <p className="visit-hint">Each medicine is added to {pet.name}’s Medications, starting on the visit date.</p>
          {rows.map((row, i) => {
            const rowErrors = lineErrors(errors, i);
            const id = (field) => `rx-${i}-${field}`;
            return (
              <div className="visit-rx-row" key={i} role="group" aria-label={`Medicine ${i + 1}`}>
                <div className="row-2">
                  <div>
                    <label htmlFor={id("name")}>Medicine name</label>
                    <input id={id("name")} className="layer-3-input" value={row.name} onChange={setRow(i, "name")}
                      maxLength={100} required {...describedBy(`${id("name")}-error`, rowErrors.name)} />
                    <FieldError id={`${id("name")}-error`} messages={rowErrors.name} />
                  </div>
                  <div>
                    <label htmlFor={id("dosage")}>Dosage</label>
                    <input id={id("dosage")} className="layer-3-input" value={row.dosage} onChange={setRow(i, "dosage")}
                      maxLength={60} placeholder="1 tablet (25 mg)" required {...describedBy(`${id("dosage")}-error`, rowErrors.dosage)} />
                    <FieldError id={`${id("dosage")}-error`} messages={rowErrors.dosage} />
                  </div>
                </div>
                <div className="row-2">
                  <div>
                    <label htmlFor={id("frequency")}>How often</label>
                    <select id={id("frequency")} className="layer-3-input" value={row.frequency} onChange={setRow(i, "frequency")}>
                      <option value="DAILY">Daily at set times</option>
                      <option value="AS_NEEDED">As needed</option>
                    </select>
                  </div>
                  {row.frequency === "DAILY" && (
                    <div>
                      <label htmlFor={id("times")}>Dose times</label>
                      <input id={id("times")} className="layer-3-input" value={row.times} onChange={setRow(i, "times")}
                        placeholder="08:00, 20:00" {...describedBy(`${id("times")}-error`, rowErrors.dose_times)} />
                      <FieldError id={`${id("times")}-error`} messages={rowErrors.dose_times} />
                    </div>
                  )}
                </div>
                <label htmlFor={id("days")}>For how many days (empty = ongoing)</label>
                <input id={id("days")} type="number" min={1} max={365} className="layer-3-input visit-days" value={row.days}
                  onChange={setRow(i, "days")} {...describedBy(`${id("days")}-error`, rowErrors.days)} />
                <FieldError id={`${id("days")}-error`} messages={rowErrors.days} />
                <button type="button" className="btn-line btn-small" onClick={() => {
                  setRows(rows.filter((_, j) => j !== i));
                  setErrors({ ...errors, prescriptions: undefined }); // row numbers shift; old row errors no longer fit
                }}>
                  Remove medicine {i + 1}
                </button>
              </div>
            );
          })}
          {rows.length < MAX_PRESCRIPTIONS && (
            <button type="button" className="btn-line btn-small" onClick={() => setRows([...rows, blankPrescription()])}>
              Add a medicine
            </button>
          )}
        </fieldset>
      )}

      <div className="form-actions">
        <button type="submit" className="btn-3d btn-inline" disabled={saving}>
          {saving ? "Saving…" : "Save visit"}
        </button>
        <button type="button" className="btn-line" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
