import { useState } from 'react'
import type { FormEvent, MutableRefObject } from 'react'
import type { ExerciseType } from '../trainingData.js'

type AdminSettingsModalProps = {
  exerciseTypes: ExerciseType[]
  adminModalRef: MutableRefObject<HTMLElement | null>
  adminCloseButtonRef: MutableRefObject<HTMLButtonElement | null>
  closeAdmin: () => void
  saveExerciseTypes: (exerciseTypes: ExerciseType[]) => void
}

const createExerciseKey = (label: string, existingKeys: Set<string>) => {
  const baseKey =
    label
      .trim()
      .replace(/[^a-zA-Z0-9]+(.)/g, (_match, character: string) =>
        character.toUpperCase(),
      )
      .replace(/^[^a-zA-Z]+/, '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .replace(/^./, (character) => character.toLowerCase()) || 'exercise'
  let key = baseKey
  let suffix = 2

  while (existingKeys.has(key)) {
    key = `${baseKey}${suffix}`
    suffix += 1
  }

  return key
}

export function AdminSettingsModal({
  exerciseTypes,
  adminModalRef,
  adminCloseButtonRef,
  closeAdmin,
  saveExerciseTypes,
}: AdminSettingsModalProps) {
  const [draftExercises, setDraftExercises] = useState(exerciseTypes)
  const [newExerciseLabel, setNewExerciseLabel] = useState('')
  const [error, setError] = useState('')

  const updateDraftExercise = (
    exerciseKey: string,
    value: string,
  ) => {
    setDraftExercises((current) =>
      current.map((exercise) =>
        exercise.key === exerciseKey ? { ...exercise, label: value } : exercise,
      ),
    )
    setError('')
  }

  const addExercise = () => {
    const label = newExerciseLabel.trim()

    if (!label) {
      setError('Add an exercise label first.')
      return
    }

    const key = createExerciseKey(
      label,
      new Set(draftExercises.map((exercise) => exercise.key)),
    )

    setDraftExercises((current) => [
      ...current,
      { key, label },
    ])
    setNewExerciseLabel('')
    setError('')
  }

  const removeExercise = (exerciseKey: string) => {
    setDraftExercises((current) =>
      current.filter((exercise) => exercise.key !== exerciseKey),
    )
    setError('')
  }

  const saveAdminSettings = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const normalizedExercises = draftExercises.map((exercise) => ({
      key: exercise.key,
      label: exercise.label.trim(),
    }))
    const hasEmptyLabel = normalizedExercises.some((exercise) => !exercise.label)

    if (hasEmptyLabel) {
      setError('Every exercise needs a label.')
      return
    }

    saveExerciseTypes(normalizedExercises)
    closeAdmin()
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={closeAdmin}>
      <section
        aria-labelledby="admin-title"
        aria-modal="true"
        className="modal admin-modal"
        role="dialog"
        ref={adminModalRef}
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div>
          <h2 id="admin-title">Admin</h2>
          <p>
            Manage exercise fields shown in forms, tables, summaries, and charts.
          </p>
        </div>

        <form className="admin-settings-form" onSubmit={saveAdminSettings}>
          <div className="admin-exercise-list">
            {draftExercises.map((exercise) => (
              <div className="admin-exercise-row" key={exercise.key}>
                <label>
                  <span>Label</span>
                  <input
                    type="text"
                    value={exercise.label}
                    onChange={(event) =>
                      updateDraftExercise(exercise.key, event.target.value)
                    }
                  />
                </label>
                <button
                  type="button"
                  className="danger-button icon-button admin-remove-button"
                  aria-label={`Remove ${exercise.label}`}
                  title="Remove"
                  onClick={() => removeExercise(exercise.key)}
                >
                  <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                    <path d="M3 6h18" />
                    <path d="M8 6V4h8v2" />
                    <path d="M19 6l-1 14H6L5 6" />
                    <path d="M10 11v5" />
                    <path d="M14 11v5" />
                  </svg>
                </button>
              </div>
            ))}
          </div>

          <div className="admin-add-exercise">
            <label>
              <span>New exercise</span>
              <input
                type="text"
                value={newExerciseLabel}
                onChange={(event) => {
                  setNewExerciseLabel(event.target.value)
                  setError('')
                }}
              />
            </label>
            <button type="button" onClick={addExercise}>
              Add
            </button>
          </div>

          {error && <p role="alert">{error}</p>}

          <div className="modal-actions">
            <button type="button" ref={adminCloseButtonRef} onClick={closeAdmin}>
              Cancel
            </button>
            <button type="submit">Save</button>
          </div>
        </form>
      </section>
    </div>
  )
}
