// PET-11: vet visit helpers (pure, tested in visits.test.js). Prescription lines are shown with glance.medLine.

const DETAILS = [
  ["diagnosis", "Diagnosis"],
  ["treatment", "Treatment"],
  ["recommendations", "Recommendations"],
];

/** An empty prescription row in the visit form. */
export function blankPrescription() {
  return { name: "", dosage: "", frequency: "DAILY", times: "08:00", days: "" };
}

/** A form row → the line the API takes: trimmed, "08:00, 20:00" split, as-needed without times, empty days = ongoing. */
export function prescriptionBody(row) {
  const daily = row.frequency === "DAILY";
  return {
    name: row.name.trim(),
    dosage: row.dosage.trim(),
    frequency: row.frequency,
    dose_times: daily ? row.times.split(",").map((t) => t.trim()).filter(Boolean) : [],
    days: row.days === "" ? null : Number(row.days),
  };
}

/** The server's errors for prescription row `i` (keyed by row number, or a list); {} when the row is fine. */
export function lineErrors(fields, i) {
  const row = fields?.prescriptions?.[i];
  return row && typeof row === "object" && !Array.isArray(row) ? row : {};
}

/**
 * Errors not tied to one input, as sentences for the form's alert: the server's general messages, and
 * "Check the medicines below." when only prescription rows failed (so a screen reader hears something, NFR03).
 */
export function generalErrors(fields) {
  const rx = fields?.prescriptions;
  const rxSentences = Array.isArray(rx) ? rx.filter((e) => typeof e === "string") : [];
  const rowsFailed = rx && typeof rx === "object" && rxSentences.length === 0;
  return [
    ...[].concat(fields?.detail ?? []),
    ...[].concat(fields?.non_field_errors ?? []),
    ...rxSentences,
    ...(rowsFailed ? ["Check the medicines below."] : []),
  ];
}

/** The visit's filled details as [label, text] rows: Diagnosis, Treatment, Recommendations. */
export function visitDetails(visit) {
  return DETAILS.filter(([field]) => visit[field]).map(([field, label]) => [label, visit[field]]);
}
