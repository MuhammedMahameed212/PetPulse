import React, { Suspense, lazy, useMemo, useRef, useState } from "react";
import { apiFetch } from "../api";
import { petTag } from "../fx3d";
import { petAge, showDate } from "../petAge";
import { isOwner, levelLabel, sharedBy } from "../sharing";
import CarePanel from "./CarePanel";
import MedicalFilePanel from "./MedicalFilePanel";
import VisitsPanel from "./VisitsPanel";
import MedicationsPanel from "./MedicationsPanel";
import RemindersPanel from "./RemindersPanel";
import SymptomsPanel from "./SymptomsPanel";
import SharingPanel from "./SharingPanel";
import WeightPanel from "./WeightPanel";
import { PetAvatar, SPECIES } from "./PetList";

// The landing page's three.js collar tag, loaded only when a pet page opens; without WebGL it renders nothing.
const CollarTag3D = lazy(() => import("./CollarTag3D").catch(() => ({ default: () => null })));

/** The hero's one fact line: "Labrador · 4 yrs · 28.4 kg · born 02/03/2022" ("about" for an estimated birth). */
function facts(pet) {
  return [
    pet.breed || SPECIES[pet.species],
    petAge(pet.birth_date, pet.birth_date_is_estimate),
    pet.weight_kg != null && `${Number(pet.weight_kg)}\u00a0kg`, // keep the number and unit together
    `born ${pet.birth_date_is_estimate ? "about " : ""}${showDate(pet.birth_date)}`,
  ].filter(Boolean);
}

/** `backLabel` names where Back goes; `children` (e.g. the vet's At a glance, PET-10) sit between the hero and the sections. */
export default function PetProfile({ pet, onBack, onEdit, onDeleted, onPetChanged, backLabel = "Back to my pets", children }) {
  // Rebuilt only when what's engraved changes; a new object every render would make the tag spin.
  const tag = useMemo(() => petTag(pet), [pet.id, pet.name, pet.species]);
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  function askToDelete() {
    dialogRef.current.showModal();
    cancelRef.current.focus(); // safe default: Enter must not delete
  }

  async function handleDelete() {
    setDeleting(true);
    setError("");
    try {
      await apiFetch(`/pets/${pet.id}/`, { method: "DELETE" });
      dialogRef.current.close();
      onDeleted(pet.id);
    } catch (err) {
      setError(err.message);
      setDeleting(false);
    }
  }

  return (
    <div className="layer-3-card pet-profile">
      <button type="button" className="back-to-home-btn" onClick={onBack}>
        {backLabel}
      </button>

      <header className={`pet-hero pet-tone-${pet.species.toLowerCase()}`}>
        <div className="pet-hero-main">
          <PetAvatar pet={pet} size="lg" />
          <div className="pet-profile-title">
            <h2 className="welcome-heading">{pet.name}</h2>
            <p className="pet-hero-facts">{facts(pet).join(" · ")}</p>
            {isOwner(pet) ? (
              <div className="form-actions pet-profile-actions">
                <button type="button" className="btn-line btn-small" onClick={onEdit}>
                  Edit
                </button>
                <button type="button" className="btn-line btn-line-danger btn-small" onClick={askToDelete}>
                  Delete
                </button>
              </div>
            ) : (
              <p className="pet-shared-line">{sharedBy(pet)} · {levelLabel(pet.my_access)}</p>
            )}
          </div>
        </div>
        <div className="pet-hero-tag">
          <Suspense fallback={<div className="pp-tag-canvas" />}>
            <CollarTag3D pet={tag} />
          </Suspense>
          <p className="pet-hero-hint">Drag to flip {pet.name}’s tag</p>
        </div>
      </header>

      {children}
      <MedicalFilePanel pet={pet} />
      <VisitsPanel pet={pet} />
      <WeightPanel pet={pet} onWeightChanged={(weight_kg) => onPetChanged({ ...pet, weight_kg })} />
      <CarePanel pet={pet} />
      <MedicationsPanel pet={pet} />
      <SymptomsPanel pet={pet} />
      <RemindersPanel pet={pet} />
      {isOwner(pet) && <SharingPanel pet={pet} />}

      <dialog ref={dialogRef} className="pet-dialog" aria-labelledby="delete-title" onClose={() => setError("")}>
        <h3 id="delete-title">Delete {pet.name}?</h3>
        <p>This removes {pet.name}’s profile for good. You can’t undo it.</p>
        {error && <div className="error-alert" role="alert">{error}</div>}
        <div className="form-actions">
          <button type="button" className="btn-3d btn-inline btn-danger" onClick={handleDelete} disabled={deleting}>
            {deleting ? "Deleting…" : `Delete ${pet.name}`}
          </button>
          <button type="button" className="btn-line" onClick={() => dialogRef.current.close()} ref={cancelRef}>
            Cancel
          </button>
        </div>
      </dialog>
    </div>
  );
}
