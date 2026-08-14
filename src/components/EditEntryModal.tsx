import type {
  FormEvent,
  MutableRefObject,
} from 'react'
import { exerciseTypes } from '../trainingData.js'
import type { TrainingEntry } from '../trainingData.js'
import type { TrainingForm } from '../appTypes.js'

type EditEntryModalProps = {
  entry: TrainingEntry
  editForm: TrainingForm
  editError: string
  editModalRef: MutableRefObject<HTMLElement | null>
  editDateInputRef: MutableRefObject<HTMLInputElement | null>
  cancelEdit: () => void
  saveEdit: (event: FormEvent<HTMLFormElement>, id: string) => void
  updateEditForm: (field: keyof TrainingForm, value: string) => void
  updateEditFormExercise: (exerciseKey: string, value: string) => void
}

export function EditEntryModal({
  entry,
  editForm,
  editError,
  editModalRef,
  editDateInputRef,
  cancelEdit,
  saveEdit,
  updateEditForm,
  updateEditFormExercise,
}: EditEntryModalProps) {
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={cancelEdit}
    >
      <section
        aria-labelledby="edit-title"
        aria-modal="true"
        className="modal edit-modal"
        role="dialog"
        ref={editModalRef}
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="edit-title">Edit Entry</h2>
        <form
          className="modal-edit-form"
          onSubmit={(event) => saveEdit(event, entry.id)}
        >
          <label>
            <span>Date</span>
            <input
              ref={editDateInputRef}
              type="date"
              value={editForm.date}
              onChange={(event) => updateEditForm('date', event.target.value)}
              required
            />
          </label>

          <label>
            <span>Run km</span>
            <input
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={editForm.runningDistance}
              onChange={(event) =>
                updateEditForm('runningDistance', event.target.value)
              }
            />
          </label>

          <label>
            <span>Run time</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="mm:ss or h:mm:ss"
              value={editForm.runningTime}
              onChange={(event) =>
                updateEditForm('runningTime', event.target.value)
              }
            />
          </label>

          {exerciseTypes.map((exercise) => (
            <label key={exercise.key}>
              <span>{exercise.label}</span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="total or 5,6,7,8"
                value={editForm.exercises[exercise.key] ?? ''}
                onChange={(event) =>
                  updateEditFormExercise(exercise.key, event.target.value)
                }
              />
            </label>
          ))}

          <label className="note-field">
            <span>Notes</span>
            <textarea
              value={editForm.notes}
              onChange={(event) => updateEditForm('notes', event.target.value)}
            />
          </label>

          {editError && <p role="alert">{editError}</p>}

          <div className="modal-actions">
            <button type="button" onClick={cancelEdit}>
              Cancel
            </button>
            <button type="submit">Save</button>
          </div>
        </form>
      </section>
    </div>
  )
}
