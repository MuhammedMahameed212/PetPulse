// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { blankPrescription, generalErrors, lineErrors, prescriptionBody, visitDetails } from "./visits.js";

test("a new prescription row is daily at 08:00 with no length", () => {
  assert.deepEqual(blankPrescription(), { name: "", dosage: "", frequency: "DAILY", times: "08:00", days: "" });
});

test("a form row becomes an API line: trimmed, times split, days a number", () => {
  assert.deepEqual(
    prescriptionBody({ name: " Carprofen ", dosage: " 1 tablet ", frequency: "DAILY", times: "08:00, 20:00", days: "7" }),
    { name: "Carprofen", dosage: "1 tablet", frequency: "DAILY", dose_times: ["08:00", "20:00"], days: 7 },
  );
});

test("as needed has no times, and an empty length means ongoing", () => {
  assert.deepEqual(
    prescriptionBody({ name: "Gabapentin", dosage: "50 mg", frequency: "AS_NEEDED", times: "08:00", days: "" }),
    { name: "Gabapentin", dosage: "50 mg", frequency: "AS_NEEDED", dose_times: [], days: null },
  );
});

test("each row finds its own errors, whether the server keyed them by number or listed them", () => {
  const keyed = { prescriptions: { 1: { dose_times: ["Use times like 08:00 or 20:30."] } } };
  assert.deepEqual(lineErrors(keyed, 0), {});
  assert.deepEqual(lineErrors(keyed, 1), { dose_times: ["Use times like 08:00 or 20:30."] });
  assert.deepEqual(lineErrors({ prescriptions: ["Add at most 10 medicines to one visit."] }, 0), {});
  assert.deepEqual(lineErrors({}, 0), {});
});

test("a visit shows only the filled details, in order", () => {
  assert.deepEqual(visitDetails({ diagnosis: "Mild sprain", treatment: "", recommendations: "Rest for a week" }), [
    ["Diagnosis", "Mild sprain"],
    ["Recommendations", "Rest for a week"],
  ]);
});

test("errors not tied to one input are sentences; row errors only add a pointer to the rows", () => {
  assert.deepEqual(generalErrors({ non_field_errors: ["Fill in the diagnosis, treatment or recommendations."] }),
    ["Fill in the diagnosis, treatment or recommendations."]);
  assert.deepEqual(generalErrors({ prescriptions: { 1: { name: ["This field may not be blank."] } } }),
    ["Check the medicines below."]);
  assert.deepEqual(generalErrors({ prescriptions: [{}, { name: ["x"] }] }), ["Check the medicines below."]);
  assert.deepEqual(generalErrors({ prescriptions: ["Add at most 10 medicines to one visit."] }), ["Add at most 10 medicines to one visit."]);
  assert.deepEqual(generalErrors({ detail: "Network error" }), ["Network error"]);
  assert.deepEqual(generalErrors({ reason: ["Enter the reason for the visit."] }), []);
});
