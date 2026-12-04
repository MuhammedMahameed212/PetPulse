import React, { useEffect, useState } from "react";
import { apiFetch } from "../api";
import { CATEGORY } from "../careNames";
import { medLine } from "../glance";
import { showDate, showDateTime } from "../petAge";
import AttachmentView from "./AttachmentView";
import { SEVERITY } from "./SymptomForm";

// Each timeline section and the endpoint its records come from.
const ENDPOINT = { care: "care", meds: "medications", symptoms: "symptoms", weight: "weights", visits: "visits" };

const DUE = { OVERDUE: "Overdue", DUE_SOON: "Due soon", UP_TO_DATE: "Up to date" };

/** Rows of [label, value] for one record; empty values are left out. */
function careRows(r) {
  return [
    ["Type", CATEGORY[r.category]],
    ["Date given", showDate(r.given_on)],
    ["Next due", r.next_due && `${showDate(r.next_due)}${r.due_status ? ` (${DUE[r.due_status]})` : ""}`],
    ["Given by", r.given_by],
    ["Notes", r.notes],
    ["Written by", r.created_by],
  ];
}

function medicationRows(r) {
  return [
    ["Dosage", r.dosage],
    ["Schedule", r.frequency === "DAILY" ? `Daily at ${r.dose_times.join(", ")}` : "As needed"],
    ["Course", r.end_date ? `${showDate(r.start_date)} – ${showDate(r.end_date)}` : `From ${showDate(r.start_date)}, ongoing`],
    ["Notes", r.notes],
    ["Prescribed at", r.visit_date && `The visit on ${showDate(r.visit_date)}`],
  ];
}

function symptomRows(r) {
  return [
    ["Noticed", showDateTime(r.occurred_at)],
    ["Severity", SEVERITY[r.severity]],
    ["Status", r.status === "RESOLVED" ? "Resolved" : "Ongoing"],
    ["Notes", r.notes],
    ["Written by", r.created_by],
  ];
}

function weightRows(r) {
  return [
    ["Weight", `${Number(r.weight_kg)} kg`],
    ["Date", showDate(r.measured_on)],
    ["Note", r.notes],
  ];
}

function visitRows(r) {
  return [
    ["Visit date", showDate(r.visit_date)],
    ["Reason", r.reason],
    ["Diagnosis", r.diagnosis],
    ["Treatment", r.treatment],
    ["Recommendations", r.recommendations],
    ["Prescribed", r.prescriptions.map(medLine).join("; ")],
    ["Written by", r.author],
  ];
}

const ROWS = { care: careRows, meds: medicationRows, symptoms: symptomRows, weight: weightRows, visits: visitRows };

/** PET-19 (AC4): loads one event's record from its own endpoint and shows all of its details. */
export default function FileEventDetails({ petId, item, onGone }) {
  const [record, setRecord] = useState(null);
  const [error, setError] = useState("");
  const url = `/pets/${petId}/${ENDPOINT[item.section]}/${item.record_id}/`;

  useEffect(() => {
    let cancelled = false;
    apiFetch(url)
      .then((data) => !cancelled && setRecord(data))
      .catch((err) => {
        if (cancelled) return;
        if (err.status === 404) {
          setError("This record was deleted.");
          onGone?.(); // the file reloads without it
        } else {
          setError(err.message);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (error) return <p className="file-details-note" role="status">{error}</p>;
  if (!record) return <p className="file-details-note" role="status">Loading…</p>;

  const rows = ROWS[item.section](record).filter(([, value]) => value);
  return (
    <>
      <dl className="file-details">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {item.section === "symptoms" && record.attachments.length > 0 && (
        <section aria-labelledby="file-attachments-title">
          <h4 id="file-attachments-title" className="file-details-heading">Attachments</h4>
          <ul className="sym-files">
            {record.attachments.map((attachment, i) => (
              <li key={attachment.id}>
                <AttachmentView url={`${url}attachments/${attachment.id}/`} attachment={attachment}
                  label={`${attachment.kind === "VIDEO" ? "Video" : "Photo"} ${i + 1} of ${record.description}`} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
