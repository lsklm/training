import { useState } from 'react'
import type { FormEvent, MutableRefObject } from 'react'
import type { ExerciseKind, ExerciseType } from '../trainingData.js'
import {
  getNonRunningExerciseTypes,
  isRunningExercise,
  parseDurationSeconds,
} from '../trainingData.js'
import type { GoalSettings } from '../appTypes.js'

type AdminSettingsModalProps = {
  exerciseTypes: ExerciseType[]
  goalSettings: GoalSettings
  adminModalRef: MutableRefObject<HTMLElement | null>
  adminCloseButtonRef: MutableRefObject<HTMLButtonElement | null>
  closeAdmin: () => void
  saveExerciseTypes: (exerciseTypes: ExerciseType[]) => void
  saveGoalSettings: (goalSettings: GoalSettings) => void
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
  goalSettings,
  adminModalRef,
  adminCloseButtonRef,
  closeAdmin,
  saveExerciseTypes,
  saveGoalSettings,
}: AdminSettingsModalProps) {
  const [draftExercises, setDraftExercises] = useState(exerciseTypes)
  const [draftGoalSettings, setDraftGoalSettings] = useState({
    runDistanceKm: goalSettings.runBenchmark.distanceKm.toString(),
    runDistanceToleranceKm:
      goalSettings.runBenchmark.distanceToleranceKm.toString(),
    runTime: goalSettings.runBenchmark.time,
    exercises: Object.fromEntries(
      getNonRunningExerciseTypes(exerciseTypes).map((exercise) => [
        exercise.key,
        goalSettings.exercises[exercise.key]?.toString() ?? '',
      ]),
    ),
  })
  const [newExerciseLabel, setNewExerciseLabel] = useState('')
  const [newExerciseKind, setNewExerciseKind] =
    useState<ExerciseKind>('sets')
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

  const updateDraftExerciseKind = (
    exerciseKey: string,
    kind: ExerciseKind,
  ) => {
    setDraftExercises((current) =>
      current.map((exercise) =>
        exercise.key === exerciseKey ? { ...exercise, kind } : exercise,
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
      { key, label, kind: newExerciseKind },
    ])
    setNewExerciseLabel('')
    setError('')
  }

  const removeExercise = (exerciseKey: string) => {
    setDraftExercises((current) =>
      current.filter((exercise) => exercise.key !== exerciseKey),
    )
    setDraftGoalSettings((current) => {
      const nextExerciseGoals = { ...current.exercises }

      delete nextExerciseGoals[exerciseKey]

      return { ...current, exercises: nextExerciseGoals }
    })
    setError('')
  }

  const updateRunGoal = (
    field: 'runDistanceKm' | 'runDistanceToleranceKm' | 'runTime',
    value: string,
  ) => {
    setDraftGoalSettings((current) => ({ ...current, [field]: value }))
    setError('')
  }

  const updateExerciseGoal = (exerciseKey: string, value: string) => {
    setDraftGoalSettings((current) => ({
      ...current,
      exercises: { ...current.exercises, [exerciseKey]: value },
    }))
    setError('')
  }

  const saveAdminSettings = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const normalizedExercises = draftExercises.map((exercise) => ({
      key: exercise.key,
      label: exercise.label.trim(),
      kind: isRunningExercise(exercise) ? 'distanceTime' : exercise.kind,
    }))
    const hasEmptyLabel = normalizedExercises.some((exercise) => !exercise.label)

    if (hasEmptyLabel) {
      setError('Every exercise needs a label.')
      return
    }

    const runDistanceKm = Number(draftGoalSettings.runDistanceKm)
    const runDistanceToleranceKm = Number(
      draftGoalSettings.runDistanceToleranceKm,
    )

    if (
      !Number.isFinite(runDistanceKm) ||
      runDistanceKm <= 0 ||
      !Number.isFinite(runDistanceToleranceKm) ||
      runDistanceToleranceKm < 0
    ) {
      setError(
        'Running goal distance must be positive and tolerance cannot be negative.',
      )
      return
    }

    if (parseDurationSeconds(draftGoalSettings.runTime) === null) {
      setError('Running goal time must use mm:ss or h:mm:ss.')
      return
    }

    const exerciseGoals: Record<string, number> = {}
    let hasInvalidExerciseGoal = false

    getNonRunningExerciseTypes(normalizedExercises).forEach((exercise) => {
      const value = draftGoalSettings.exercises[exercise.key]?.trim() ?? ''

      if (!value) {
        return
      }

      const parsedValue = Number(value)

      if (
        !Number.isFinite(parsedValue) ||
        parsedValue < 0 ||
        !Number.isInteger(parsedValue)
      ) {
        hasInvalidExerciseGoal = true
        return
      }

      exerciseGoals[exercise.key] = parsedValue
    })

    if (hasInvalidExerciseGoal) {
      setError('Exercise goals must be whole numbers.')
      return
    }

    saveExerciseTypes(normalizedExercises)
    saveGoalSettings({
      exercises: exerciseGoals,
      runBenchmark: {
        distanceKm: runDistanceKm,
        distanceToleranceKm: runDistanceToleranceKm,
        time: draftGoalSettings.runTime.trim(),
      },
    })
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
          <section className="admin-settings-section">
            <h3>Exercises</h3>
            <div className="admin-exercise-list">
              {draftExercises.map((exercise) => (
                <div className="admin-exercise-row" key={exercise.key}>
                  <label>
                    <span>Label</span>
                    <input
                      type="text"
                      value={exercise.label}
                      disabled={isRunningExercise(exercise)}
                      onChange={(event) =>
                        updateDraftExercise(exercise.key, event.target.value)
                      }
                    />
                  </label>
                  <label>
                    <span>Type</span>
                    <select
                      value={exercise.kind}
                      disabled={isRunningExercise(exercise)}
                      onChange={(event) =>
                        updateDraftExerciseKind(
                          exercise.key,
                          event.target.value as ExerciseKind,
                        )
                      }
                    >
                      <option value="sets">Sets</option>
                      <option value="weightedSets">Sets + weight</option>
                      <option value="distanceTime">Distance + time</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    className="danger-button icon-button admin-remove-button"
                    aria-label={`Remove ${exercise.label}`}
                    disabled={isRunningExercise(exercise)}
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
              <label>
                <span>Type</span>
                <select
                  value={newExerciseKind}
                  onChange={(event) => {
                    setNewExerciseKind(event.target.value as ExerciseKind)
                    setError('')
                  }}
                >
                  <option value="sets">Sets</option>
                  <option value="weightedSets">Sets + weight</option>
                  <option value="distanceTime">Distance + time</option>
                </select>
              </label>
              <button type="button" onClick={addExercise}>
                Add
              </button>
            </div>
          </section>

          <section className="admin-settings-section">
            <h3>Goals</h3>
            <div className="admin-run-goals">
              <label>
                <span>Run distance</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={draftGoalSettings.runDistanceKm}
                  onChange={(event) =>
                    updateRunGoal('runDistanceKm', event.target.value)
                  }
                />
              </label>
              <label>
                <span>Tolerance km</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={draftGoalSettings.runDistanceToleranceKm}
                  onChange={(event) =>
                    updateRunGoal('runDistanceToleranceKm', event.target.value)
                  }
                />
              </label>
              <label>
                <span>Run time</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={draftGoalSettings.runTime}
                  onChange={(event) =>
                    updateRunGoal('runTime', event.target.value)
                  }
                />
              </label>
            </div>
            {draftExercises.length > 0 && (
              <div className="admin-exercise-goals">
                {getNonRunningExerciseTypes(draftExercises).map((exercise) => (
                  <label key={exercise.key}>
                    <span>{exercise.label}</span>
                    <input
                      aria-label={`${exercise.label} goal`}
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      value={draftGoalSettings.exercises[exercise.key] ?? ''}
                      onChange={(event) =>
                        updateExerciseGoal(exercise.key, event.target.value)
                      }
                    />
                  </label>
                ))}
              </div>
            )}
          </section>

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
