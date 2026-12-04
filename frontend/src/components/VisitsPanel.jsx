import React, { useEffect, useRef, useState } from "react";
import { apiFetch } from "../api";
import { medLine } from "../glance";
import { showDate } from "../petAge";
import { notifyRecordsChanged, onRecordsChanged } from "../recordsChanged";
import { announceDueChanged } from "../reminders";
import { canEdit } from "../sharing";
import { visitDetails } from "../visits";
import RecordSection from "./RecordSection";
import VisitForm from "./VisitForm";

/**
 * PET-11 (US-11): the Vet visits section of a pet's page — visit summaries with their prescriptions, newest first.
 * People with edit access add visits; only the author edits or deletes one.
 */
export default function VisitsPanel({ pet }) {
  const [visits, setVisits] = useState(null); // null while loading
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // null | {} (new) | { visit }
  const [toDelete, setToDelete] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const listUrl = `/pets/${pet.id}/visits/`;

  function load() {
    return apiFetch(listUrl)
      .then((data) => {
        setVisits(data);
        setError("");
      })
      .catch((err) => setError(err.message));
  }

  useEffect(() => {
    load();
    return onRecordsChanged(pet.id, load); // a prescribed medicine was edited or deleted in Medications
  }, [pet.id]);

  function askToDelete(visit) {
    setToDelete(visit);
    setDeleteError("");
    dialogRef.current.showModal();
    cancelRef.current.focus(); // safe default: Enter must not delete
  }

  async function handleDelete() {
    try {
      await apiFetch(`${listUrl}${toDelete.id}/`, { method: "DELETE" });
      dialogRef.current.close();
      notifyRecordsChanged(pet.id); // reloads this list, the medical file and At a glance
    } catch (err) {
      setDeleteError(err.message);
    }
  }

  return (
    <RecordSection
      id="visits"
      title="Vet visits"
      action={
        !editing && canEdit(pet) && (
          <button type="button" className="btn-line btn-small" onClick={() => setEditing({})}>
            Add visit
          </button>
        )
      }
    >
      {error && <div className="error-alert" role="alert">{error}</div>}

      {editing ? (
        <VisitForm
          pet={pet}
          visit={editing.visit ?? null}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            notifyRecordsChanged(pet.id); // reloads this list, Medications, the medical file and At a glance
            announceDueChanged(); // prescribed medicines can have doses due today (bell, Today strip)
          }}
        />
      ) : visits && visits.length === 0 ? (
        <p className="med-empty">No vet visits yet. After a visit, add what the vet found and prescribed.</p>
      ) : (
        <ul className="med-list">
          {(visits ?? []).map((visit) => (
            <li key={visit.id} className="med-card">
              <div className="med-card-main">
                <small>
                  <time dateTime={visit.visit_date}>{showDate(visit.visit_date)}</time> · by {visit.author}
                </small>
                <strong>{visit.reason}</strong>
                <dl className="visit-details">
                  {visitDetails(visit).map(([label, text]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{text}</dd>
                    </div>
                  ))}
                  {visit.prescriptions.length > 0 && (
                    <div>
                      <dt>Prescribed</dt>
                      <dd>
                        <ul className="visit-rx-list">
                          {visit.prescriptions.map((med) => <li key={med.id}>{medLine(med)}</li>)}
                        </ul>
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
              {canEdit(pet) && visit.mine && (
                <div className="med-card-actions">
                  <button type="button" className="btn-line btn-small" onClick={() => setEditing({ visit })}
                    aria-label={`Edit the visit on ${showDate(visit.visit_date)}`}>
                    Edit
                  </button>
                  <button type="button" className="btn-line btn-line-danger btn-small" onClick={() => askToDelete(visit)}
                    aria-label={`Delete the visit on ${showDate(visit.visit_date)}`}>
                    Delete
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <dialog ref={dialogRef} className="pet-dialog" aria-labelledby="visit-delete-title">
        <h3 id="visit-delete-title">Delete this visit?</h3>
        <p>
          The visit on {toDelete && showDate(toDelete.visit_date)} will be removed for good.
          {toDelete?.prescriptions.length > 0 && " Its prescribed medicines stay in Medications."}
        </p>
        {deleteError && <div className="error-alert" role="alert">{deleteError}</div>}
        <div className="form-actions">
          <button type="button" className="btn-3d btn-inline btn-danger" onClick={handleDelete}>
            Delete visit
          </button>
          <button type="button" className="btn-line" onClick={() => dialogRef.current.close()} ref={cancelRef}>
            Cancel
          </button>
        </div>
      </dialog>
    </RecordSection>
  );
}
