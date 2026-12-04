import React, { useEffect, useRef, useState } from "react";
import { apiFetch } from "../api";
import { groupByMonth } from "../medicalFile";
import { showDate } from "../petAge";
import { onRecordsChanged } from "../recordsChanged";
import { sectionLinkLabel } from "../sharing";
import FileEventDetails from "./FileEventDetails";
import RecordSection from "./RecordSection";

// Event type → [label, badge tone]. Each story adds one timeline source (vet visits: PET-11; documents: PET-7).
const TYPES = {
  VACCINE: ["Vaccine", "file-vaccine"],
  TREATMENT: ["Treatment", "file-treatment"],
  MEDICATION: ["Medication", "file-medication"],
  VET_VISIT: ["Vet visit", "file-visit"],
  SYMPTOM: ["Symptom", "file-symptom"],
  DOCUMENT: ["Document", "file-document"],
  WEIGHT: ["Weight", "file-weight"],
};

const FILTERS = [
  ["", "All"],
  ["VACCINE", "Vaccines"],
  ["TREATMENT", "Treatments"],
  ["MEDICATION", "Medications"],
  ["VET_VISIT", "Vet visits"],
  ["SYMPTOM", "Symptoms"],
  ["DOCUMENT", "Documents"],
  ["WEIGHT", "Weight"],
];

const WHAT = {
  GIVEN: "Given", STARTED: "Started", ENDED: "Ended", NOTED: "Noted", COMPLETED: "Completed", ADDED: "Added", WEIGHED: "Weighed", VISITED: "Visit",
};

const SECTION_NAME = { care: "Vaccinations & treatments", meds: "Medications", symptoms: "Symptoms", weight: "Weight", visits: "Vet visits" };

/**
 * PET-2 (US-2) + PET-19 (US-19): the pet's medical file — every medical event on one timeline, by month,
 * filterable by type, newest or oldest first; an event opens its full details in a dialog.
 */
export default function MedicalFilePanel({ pet }) {
  const [events, setEvents] = useState(null); // null until first opened
  const [filter, setFilter] = useState("");
  const [order, setOrder] = useState("newest");
  const [selected, setSelected] = useState(null); // the event shown in the dialog
  const [error, setError] = useState("");
  const opened = useRef(false);
  const dialogRef = useRef(null);

  // Reloaded each time the file opens, and whenever a section changes a record (PET-19 AC5).
  function load() {
    opened.current = true;
    apiFetch(`/pets/${pet.id}/medical-file/`)
      .then((data) => {
        setEvents(data);
        setError("");
      })
      .catch((err) => setError(err.message));
  }

  useEffect(() => onRecordsChanged(pet.id, () => opened.current && load()), [pet.id]);

  function showEvent(item) {
    setSelected(item);
    dialogRef.current.showModal();
  }

  const shown = (events ?? []).filter((e) => !filter || e.type === filter);
  const months = groupByMonth(order === "oldest" ? [...shown].reverse() : shown);
  const [selectedType] = selected ? TYPES[selected.type] : [];

  return (
    <RecordSection id="file" title="Medical file" onOpen={load}>
      {error && <div className="error-alert" role="alert">{error}</div>}

      <div className="file-tools">
        <div className="sym-filter" role="group" aria-label="Show in the medical file">
          {FILTERS.map(([value, label]) => (
            <button key={label} type="button" className="btn-line btn-small" aria-pressed={filter === value}
              onClick={() => setFilter(value)}>
              {label}
            </button>
          ))}
        </div>
        <select className="layer-3-input file-order" aria-label="Order" value={order}
          onChange={(e) => setOrder(e.target.value)}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </div>

      {events && shown.length === 0 && (
        <p className="med-empty">
          {filter
            ? `No ${FILTERS.find(([value]) => value === filter)[1].toLowerCase()} in ${pet.name}’s file.`
            : `Nothing in ${pet.name}’s medical file yet. Add a vaccination, medicine or symptom below.`}
        </p>
      )}

      {months.map((month) => (
        <section key={month.month} className="file-month" aria-label={month.label}>
          <h4 className="care-subtitle">{month.label}</h4>
          <ul className="file-list">
            {month.events.map((item) => {
              const [typeLabel, tone] = TYPES[item.type];
              return (
                <li key={item.id}>
                  <button type="button" className="file-event" aria-haspopup="dialog" onClick={() => showEvent(item)}>
                    <time className="file-date" dateTime={item.date}>
                      {showDate(item.date)}
                      {item.time && ` ${item.time}`}
                    </time>
                    <span className="file-main">
                      <span className="sym-tags">
                        <span className={`sym-badge ${tone}`}>{typeLabel}</span>
                        <span className="sym-status">{WHAT[item.event]}</span>
                      </span>
                      <strong>{item.title}</strong>
                      {item.detail && <small>{item.detail}</small>}
                    </span>
                    <span className="section-chevron file-chevron" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <dialog ref={dialogRef} className="pet-dialog file-dialog" aria-labelledby="file-dialog-title"
        onClose={() => setSelected(null)}>
        {selected && (
          <>
            <h3 id="file-dialog-title">{selectedType} details</h3>
            <p className="file-dialog-kind">
              <span className={`sym-badge ${TYPES[selected.type][1]}`}>{selectedType}</span>
              <span className="sym-status">{WHAT[selected.event]}</span>
            </p>
            <p className="file-dialog-name">{selected.title}</p>
            <FileEventDetails key={selected.id} petId={pet.id} item={selected} onGone={load} />
            <div className="form-actions">
              <a className="btn-line file-edit-link" href={`#${selected.section}-section`}
                onClick={() => dialogRef.current.close()}>
                {sectionLinkLabel(pet, SECTION_NAME[selected.section])}
              </a>
              <button type="button" className="btn-line" onClick={() => dialogRef.current.close()}>
                Close
              </button>
            </div>
          </>
        )}
      </dialog>
    </RecordSection>
  );
}
