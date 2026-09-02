import type {
  FormEvent,
  MutableRefObject,
} from 'react'
import { exerciseTypes } from '../trainingData.js'
import type { TrainingEntry } from '../trainingData.js'
import type { TrainingForm } from '../appTypes.js'
import { maxNotesLength } from '../dataLimits.js'

const getExercisePlaceholder = (kind: string) => {
  if (kind === 'checkbox') {
    return ''
  }

  if (kind === 'weightedSets') {
    return '90,95,20*60'
  }

  if (kind === 'distanceTime') {
    return '4.2,20:10 or 3.2,15:00;2.1,10:30'
  }

  return 'total or 5,6,7,8'
}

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

          {exerciseTypes.map((exercise) => (
            <label
              className={
                exercise.kind === 'checkbox' ? 'checkbox-exercise-field' : ''
              }
              key={exercise.key}
            >
              <span>{exercise.label}</span>
              <input
                type={exercise.kind === 'checkbox' ? 'checkbox' : 'text'}
                inputMode={exercise.kind === 'checkbox' ? undefined : 'numeric'}
                placeholder={getExercisePlaceholder(exercise.kind)}
                checked={
                  exercise.kind === 'checkbox'
                    ? editForm.exercises[exercise.key] === '1'
                    : undefined
                }
                value={
                  exercise.kind === 'checkbox'
                    ? undefined
                    : editForm.exercises[exercise.key] ?? ''
                }
                onChange={(event) =>
                  updateEditFormExercise(
                    exercise.key,
                    exercise.kind === 'checkbox'
                      ? event.target.checked
                        ? '1'
                        : ''
                      : event.target.value,
                  )
                }
              />
            </label>
          ))}

          <label className="note-field">
            <span>Notes</span>
            <textarea
              maxLength={maxNotesLength}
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
