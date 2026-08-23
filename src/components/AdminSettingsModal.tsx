import { useState } from 'react'
import type { FormEvent, MutableRefObject } from 'react'
import type { ExerciseKind, ExerciseType } from '../trainingData.js'
import {
  getNonRunningExerciseTypes,
  parseDurationSeconds,
} from '../trainingData.js'
import type {
  ChartAggregation,
  ChartRange,
  GoalSettings,
  PersonalBestMode,
  RunningTrendRange,
  UserPreferences,
} from '../appTypes.js'

type AdminSettingsModalProps = {
  exerciseTypes: ExerciseType[]
  goalSettings: GoalSettings
  userPreferences: UserPreferences
  initialTab: AdminSettingsTab
  chartAggregations: Array<{ label: string; value: ChartAggregation }>
  chartRanges: ChartRange[]
  adminModalRef: MutableRefObject<HTMLElement | null>
  adminCloseButtonRef: MutableRefObject<HTMLButtonElement | null>
  closeAdmin: () => void
  saveTrainingSettings: (
    userPreferences: UserPreferences,
    exerciseTypes: ExerciseType[],
    goalSettings: GoalSettings,
  ) => void
}

export type AdminSettingsTab = 'preferences' | 'exercises' | 'goals'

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

const exerciseKindLabels: Record<ExerciseKind, string> = {
  sets: 'Sets',
  weightedSets: 'Sets + weight',
  distanceTime: 'Distance + time',
}

const themeOptions = [
  { label: 'Light', value: 'light' as const },
  { label: 'Dark', value: 'dark' as const },
]

const personalBestOptions = [
  { label: 'Set', value: 'set' as const },
  { label: 'Total', value: 'total' as const },
]

const runningTrendRangeOptions = [
  { label: 'All', value: 'all' as const },
  { label: '1Y', value: 'year' as const },
]

const logRowOptions = [
  { label: 'All', value: false },
  { label: 'Goals', value: true },
]

export function AdminSettingsModal({
  exerciseTypes,
  goalSettings,
  userPreferences,
  initialTab,
  chartAggregations,
  chartRanges,
  adminModalRef,
  adminCloseButtonRef,
  closeAdmin,
  saveTrainingSettings,
}: AdminSettingsModalProps) {
  const [draftExercises, setDraftExercises] = useState(exerciseTypes)
  const [draftUserPreferences, setDraftUserPreferences] =
    useState<UserPreferences>(userPreferences)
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
  const [activeTab, setActiveTab] = useState<AdminSettingsTab>(initialTab)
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

  const updateDraftExerciseTrend = (
    exerciseKey: string,
    showTrend: boolean,
  ) => {
    setDraftExercises((current) =>
      current.map((exercise) =>
        exercise.key === exerciseKey ? { ...exercise, showTrend } : exercise,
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
        exercise.key === exerciseKey
          ? {
              ...exercise,
              kind,
              showTrend:
                kind === 'distanceTime' && exercise.showTrend === true,
            }
          : exercise,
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
      {
        key,
        label,
        kind: newExerciseKind,
        showTrend: newExerciseKind === 'distanceTime' ? false : undefined,
      },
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

  const updateUserPreference = <Key extends keyof UserPreferences>(
    key: Key,
    value: UserPreferences[Key],
  ) => {
    setDraftUserPreferences((current) => ({ ...current, [key]: value }))
    setError('')
  }

  const saveAdminSettings = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (
      draftUserPreferences.logStartDate &&
      draftUserPreferences.logEndDate &&
      draftUserPreferences.logStartDate > draftUserPreferences.logEndDate
    ) {
      setError('Log start date cannot be after log end date.')
      setActiveTab('preferences')
      return
    }

    const normalizedExercises = draftExercises.map((exercise) => ({
      key: exercise.key,
      label: exercise.label.trim(),
      kind: exercise.kind,
      showTrend:
        exercise.kind === 'distanceTime' && exercise.showTrend === true,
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

    saveTrainingSettings(draftUserPreferences, normalizedExercises, {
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
          <h2 id="admin-title">Settings</h2>
        </div>

        <form className="admin-settings-form" onSubmit={saveAdminSettings}>
          <div className="admin-tabs" role="tablist" aria-label="Settings sections">
            {[
              { key: 'preferences' as const, label: 'Preferences' },
              { key: 'exercises' as const, label: 'Exercises' },
              { key: 'goals' as const, label: 'Goals' },
            ].map((tab) => (
              <button
                type="button"
                role="tab"
                id={`admin-${tab.key}-tab`}
                aria-controls={`admin-${tab.key}-panel`}
                aria-selected={activeTab === tab.key}
                className={activeTab === tab.key ? 'active' : ''}
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'preferences' && (
            <section
              className="admin-settings-section"
              id="admin-preferences-panel"
              role="tabpanel"
              aria-labelledby="admin-preferences-tab"
            >
              <h3>Preferences</h3>
              <div className="admin-preference-groups">
                <section className="admin-preference-group" aria-labelledby="appearance-preferences-title">
                  <h4 id="appearance-preferences-title">Appearance</h4>
                  <div className="admin-preference-controls">
                    <div className="chart-control-group">
                      <span>Theme</span>
                      <div className="range-control" aria-label="Theme preference">
                        {themeOptions.map((option) => (
                          <button
                            type="button"
                            aria-pressed={draftUserPreferences.theme === option.value}
                            className={
                              draftUserPreferences.theme === option.value
                                ? 'active'
                                : ''
                            }
                            key={option.value}
                            onClick={() =>
                              updateUserPreference('theme', option.value)
                            }
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="admin-preference-group" aria-labelledby="summary-preferences-title">
                  <h4 id="summary-preferences-title">Summary</h4>
                  <div className="admin-preference-controls">
                    <div className="chart-control-group">
                      <span>Personal best</span>
                      <div
                        className="range-control"
                        aria-label="Personal best preference"
                      >
                        {personalBestOptions.map((option) => (
                          <button
                            type="button"
                            aria-pressed={
                              draftUserPreferences.personalBestMode ===
                              option.value
                            }
                            className={
                              draftUserPreferences.personalBestMode ===
                              option.value
                                ? 'active'
                                : ''
                            }
                            key={option.value}
                            onClick={() =>
                              updateUserPreference(
                                'personalBestMode',
                                option.value as PersonalBestMode,
                              )
                            }
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="admin-preference-group" aria-labelledby="chart-preferences-title">
                  <h4 id="chart-preferences-title">Charts</h4>
                  <div className="admin-preference-controls">
                    <div className="chart-control-group">
                      <span>Range</span>
                      <div className="range-control" aria-label="Chart range preference">
                        {chartRanges.map((range) => (
                          <button
                            type="button"
                            aria-pressed={
                              draftUserPreferences.chartRange === range
                            }
                            className={
                              draftUserPreferences.chartRange === range
                                ? 'active'
                                : ''
                            }
                            key={range}
                            onClick={() =>
                              updateUserPreference('chartRange', range)
                            }
                          >
                            {range}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="chart-control-group">
                      <span>Grouping</span>
                      <div
                        className="range-control"
                        aria-label="Chart grouping preference"
                      >
                        {chartAggregations.map((aggregation) => (
                          <button
                            type="button"
                            aria-pressed={
                              draftUserPreferences.chartAggregation ===
                              aggregation.value
                            }
                            className={
                              draftUserPreferences.chartAggregation ===
                              aggregation.value
                                ? 'active'
                                : ''
                            }
                            key={aggregation.value}
                            onClick={() =>
                              updateUserPreference(
                                'chartAggregation',
                                aggregation.value as ChartAggregation,
                              )
                            }
                          >
                            {aggregation.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="chart-control-group">
                      <span>Running trend</span>
                      <div
                        className="range-control"
                        aria-label="Running trend preference"
                      >
                        {runningTrendRangeOptions.map((option) => (
                          <button
                            type="button"
                            aria-pressed={
                              draftUserPreferences.runningTrendRange ===
                              option.value
                            }
                            className={
                              draftUserPreferences.runningTrendRange ===
                              option.value
                                ? 'active'
                                : ''
                            }
                            key={option.value}
                            onClick={() =>
                              updateUserPreference(
                                'runningTrendRange',
                                option.value as RunningTrendRange,
                              )
                            }
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="admin-preference-group" aria-labelledby="log-preferences-title">
                  <h4 id="log-preferences-title">Log Defaults</h4>
                  <div className="admin-preference-controls">
                    <div className="chart-control-group">
                      <span>Rows</span>
                      <div className="range-control" aria-label="Log rows preference">
                        {logRowOptions.map((option) => (
                          <button
                            type="button"
                            aria-pressed={
                              draftUserPreferences.showOnlyGoalRows ===
                              option.value
                            }
                            className={
                              draftUserPreferences.showOnlyGoalRows ===
                              option.value
                                ? 'active'
                                : ''
                            }
                            key={option.label}
                            onClick={() =>
                              updateUserPreference(
                                'showOnlyGoalRows',
                                option.value,
                              )
                            }
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="admin-preference-date-field">
                      <span>From</span>
                      <input
                        aria-label="Log from"
                        type="date"
                        value={draftUserPreferences.logStartDate}
                        max={draftUserPreferences.logEndDate || undefined}
                        onChange={(event) =>
                          updateUserPreference('logStartDate', event.target.value)
                        }
                      />
                    </label>
                    <label className="admin-preference-date-field">
                      <span>To</span>
                      <input
                        aria-label="Log to"
                        type="date"
                        value={draftUserPreferences.logEndDate}
                        min={draftUserPreferences.logStartDate || undefined}
                        onChange={(event) =>
                          updateUserPreference('logEndDate', event.target.value)
                        }
                      />
                    </label>
                  </div>
                </section>
              </div>
            </section>
          )}

          {activeTab === 'exercises' && (
            <section
              className="admin-settings-section"
              id="admin-exercises-panel"
              role="tabpanel"
              aria-labelledby="admin-exercises-tab"
            >
              <h3>Exercises</h3>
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
                    <label className="admin-exercise-type">
                      <span>Type</span>
                      <select
                        value={exercise.kind}
                        onChange={(event) =>
                          updateDraftExerciseKind(
                            exercise.key,
                            event.target.value as ExerciseKind,
                          )
                        }
                      >
                        {Object.entries(exerciseKindLabels).map(
                          ([kind, label]) => (
                            <option value={kind} key={kind}>
                              {label}
                            </option>
                          ),
                        )}
                      </select>
                    </label>
                    {exercise.kind === 'distanceTime' ? (
                      <label className="admin-trend-control">
                        <span>Trend</span>
                        <input
                          type="checkbox"
                          checked={exercise.showTrend === true}
                          onChange={(event) =>
                            updateDraftExerciseTrend(
                              exercise.key,
                              event.target.checked,
                            )
                          }
                        />
                      </label>
                    ) : (
                      <div className="admin-trend-placeholder" aria-hidden="true" />
                    )}
                    <button
                      type="button"
                      className="icon-button admin-remove-button"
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
          )}

          {activeTab === 'goals' && (
            <section
              className="admin-settings-section"
              id="admin-goals-panel"
              role="tabpanel"
              aria-labelledby="admin-goals-tab"
            >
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
          )}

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
