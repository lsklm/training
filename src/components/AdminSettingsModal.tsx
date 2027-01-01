import { useCallback, useRef, useState } from 'react'
import type {
  ChangeEvent,
  DragEvent,
  FormEvent,
  KeyboardEvent,
  MutableRefObject,
} from 'react'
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
  TrainingLogBackup,
  UserPreferences,
} from '../appTypes.js'
import type { TrainingSettingsFile } from '../settingsData.js'
import { fetchApi } from '../apiClient.js'
import { maxExerciseLabelLength } from '../dataLimits.js'

type AdminSettingsModalProps = {
  exerciseTypes: ExerciseType[]
  goalSettings: GoalSettings
  userPreferences: UserPreferences
  initialTab: AdminSettingsTab
  chartAggregations: Array<{ label: string; value: ChartAggregation }>
  chartRanges: ChartRange[]
  apiBaseUrl: string
  entryCount: number
  adminModalRef: MutableRefObject<HTMLElement | null>
  adminCloseButtonRef: MutableRefObject<HTMLButtonElement | null>
  exportEntries: () => void
  importEntries: (event: ChangeEvent<HTMLInputElement>) => void
  exportSettings: () => void
  importSettings: (file: File) => Promise<TrainingSettingsFile | null>
  restoreBackup: (fileName: string) => Promise<void>
  downloadBackup: (fileName: string) => Promise<void>
  createManualBackup: () => Promise<TrainingLogBackup[] | null>
  deleteBackup: (fileName: string) => Promise<TrainingLogBackup[] | null>
  clearAllEntries: () => void
  onUnauthorized: () => void
  closeAdmin: () => void
  saveTrainingSettings: (
    userPreferences: UserPreferences,
    exerciseTypes: ExerciseType[],
    goalSettings: GoalSettings,
  ) => void
}

export type AdminSettingsTab = 'preferences' | 'exercises' | 'goals' | 'data'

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
  checkbox: 'Checkbox',
}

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

const formatBackupReason = (reason: TrainingLogBackup['reason']) =>
  reason.charAt(0).toUpperCase() + reason.slice(1)

const formatBackupDate = (createdAt: string) =>
  new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(createdAt))

const formatFileSize = (size: number) => {
  if (size < 1024) {
    return `${size} B`
  }

  return `${(size / 1024).toFixed(1)} KB`
}

export function AdminSettingsModal({
  exerciseTypes,
  goalSettings,
  userPreferences,
  initialTab,
  chartAggregations,
  chartRanges,
  apiBaseUrl,
  entryCount,
  adminModalRef,
  adminCloseButtonRef,
  exportEntries,
  importEntries,
  exportSettings,
  importSettings,
  restoreBackup,
  downloadBackup,
  createManualBackup,
  deleteBackup,
  clearAllEntries,
  onUnauthorized,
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
  const [draggedExerciseKey, setDraggedExerciseKey] = useState('')
  const [backups, setBackups] = useState<TrainingLogBackup[]>([])
  const [backupsLoading, setBackupsLoading] = useState(false)
  const [backupError, setBackupError] = useState('')
  const [downloadFileName, setDownloadFileName] = useState('')
  const [restoreFileName, setRestoreFileName] = useState('')
  const [deleteFileName, setDeleteFileName] = useState('')
  const [deleteConfirmFileName, setDeleteConfirmFileName] = useState('')
  const [manualBackupSaving, setManualBackupSaving] = useState(false)
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const [error, setError] = useState('')
  const dataImportInputRef = useRef<HTMLInputElement | null>(null)
  const settingsImportInputRef = useRef<HTMLInputElement | null>(null)

  const createDraftGoalSettings = useCallback(
    (
      nextGoalSettings: GoalSettings,
      nextExerciseTypes: ExerciseType[],
    ) => ({
      runDistanceKm: nextGoalSettings.runBenchmark.distanceKm.toString(),
      runDistanceToleranceKm:
        nextGoalSettings.runBenchmark.distanceToleranceKm.toString(),
      runTime: nextGoalSettings.runBenchmark.time,
      exercises: Object.fromEntries(
        getNonRunningExerciseTypes(nextExerciseTypes).map((exercise) => [
          exercise.key,
          nextGoalSettings.exercises[exercise.key]?.toString() ?? '',
        ]),
      ),
    }),
    [],
  )

  const loadBackups = useCallback(async () => {
    setBackupsLoading(true)
    setBackupError('')

    try {
      const response = await fetchApi('/api/backups', apiBaseUrl)

      if (response.status === 401) {
        onUnauthorized()
        return
      }

      if (!response.ok) {
        throw new Error('Unable to load backups.')
      }

      setBackups((await response.json()) as TrainingLogBackup[])
    } catch {
      setBackupError('Could not load backups.')
    } finally {
      setBackupsLoading(false)
    }
  }, [apiBaseUrl, onUnauthorized])

  const downloadSelectedBackup = useCallback(async (fileName: string) => {
    setDownloadFileName(fileName)
    setBackupError('')

    try {
      await downloadBackup(fileName)
    } finally {
      setDownloadFileName('')
    }
  }, [downloadBackup])

  const restoreSelectedBackup = useCallback(async (fileName: string) => {
    setRestoreFileName(fileName)
    setBackupError('')

    try {
      await restoreBackup(fileName)
      await loadBackups()
    } finally {
      setRestoreFileName('')
    }
  }, [loadBackups, restoreBackup])

  const saveManualBackup = useCallback(async () => {
    setManualBackupSaving(true)
    setBackupError('')

    try {
      const nextBackups = await createManualBackup()

      if (nextBackups) {
        setBackups(nextBackups)
      }
    } catch {
      setBackupError('Could not create backup.')
    } finally {
      setManualBackupSaving(false)
    }
  }, [createManualBackup])

  const deleteSelectedBackup = useCallback(async (fileName: string) => {
    setDeleteFileName(fileName)
    setBackupError('')

    try {
      const nextBackups = await deleteBackup(fileName)

      if (nextBackups) {
        setBackups(nextBackups)
      }
      setDeleteConfirmFileName('')
    } catch {
      setBackupError('Could not delete backup.')
    } finally {
      setDeleteFileName('')
    }
  }, [deleteBackup])

  const importSettingsFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file) {
      return
    }

    const settingsFile = await importSettings(file)

    if (!settingsFile) {
      return
    }

    setDraftUserPreferences(settingsFile.userPreferences)
    setDraftExercises(settingsFile.exerciseTypes)
    setDraftGoalSettings(
      createDraftGoalSettings(
        settingsFile.goalSettings,
        settingsFile.exerciseTypes,
      ),
    )
    setError('')
  }

  const selectTab = (tab: AdminSettingsTab) => {
    setActiveTab(tab)

    if (tab === 'data') {
      void loadBackups()
    }
  }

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
    setDraftUserPreferences((current) => {
      const nextPersonalBestVisibility = {
        ...current.personalBestVisibility,
      }
      const nextTotalsVisibility = {
        ...current.totalsVisibility,
      }
      const nextLogVisibility = {
        ...current.logVisibility,
      }

      delete nextPersonalBestVisibility[exerciseKey]
      delete nextTotalsVisibility[exerciseKey]
      delete nextLogVisibility[exerciseKey]

      return {
        ...current,
        personalBestVisibility: nextPersonalBestVisibility,
        totalsVisibility: nextTotalsVisibility,
        logVisibility: nextLogVisibility,
      }
    })
    setError('')
  }

  const moveExercise = (sourceExerciseKey: string, targetExerciseKey: string) => {
    if (sourceExerciseKey === targetExerciseKey) {
      return
    }

    setDraftExercises((current) => {
      const sourceIndex = current.findIndex(
        (exercise) => exercise.key === sourceExerciseKey,
      )
      const targetIndex = current.findIndex(
        (exercise) => exercise.key === targetExerciseKey,
      )

      if (sourceIndex === -1 || targetIndex === -1) {
        return current
      }

      const nextExercises = [...current]
      const [sourceExercise] = nextExercises.splice(sourceIndex, 1)
      nextExercises.splice(targetIndex, 0, sourceExercise)

      return nextExercises
    })
    setError('')
  }

  const startExerciseDrag = (
    event: DragEvent<HTMLElement>,
    exerciseKey: string,
  ) => {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', exerciseKey)
    setDraggedExerciseKey(exerciseKey)
  }

  const dragExerciseOver = (event: DragEvent<HTMLTableRowElement>) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }

  const dropExercise = (
    event: DragEvent<HTMLTableRowElement>,
    targetExerciseKey: string,
  ) => {
    event.preventDefault()
    const sourceExerciseKey =
      event.dataTransfer.getData('text/plain') || draggedExerciseKey

    if (sourceExerciseKey) {
      moveExercise(sourceExerciseKey, targetExerciseKey)
    }

    setDraggedExerciseKey('')
  }

  const moveExerciseByOffset = (exerciseKey: string, offset: -1 | 1) => {
    const sourceIndex = draftExercises.findIndex(
      (exercise) => exercise.key === exerciseKey,
    )
    const targetExercise = draftExercises[sourceIndex + offset]

    if (!targetExercise) {
      return
    }

    moveExercise(exerciseKey, targetExercise.key)
  }

  const reorderExerciseWithKeyboard = (
    event: KeyboardEvent<HTMLElement>,
    exerciseKey: string,
  ) => {
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      moveExerciseByOffset(exerciseKey, -1)
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      moveExerciseByOffset(exerciseKey, 1)
    }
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

  const updatePersonalBestVisibility = (
    exerciseKey: string,
    isVisible: boolean,
  ) => {
    setDraftUserPreferences((current) => ({
      ...current,
      personalBestVisibility: {
        ...current.personalBestVisibility,
        [exerciseKey]: isVisible,
      },
    }))
    setError('')
  }

  const updateTotalsVisibility = (
    exerciseKey: string,
    isVisible: boolean,
  ) => {
    setDraftUserPreferences((current) => ({
      ...current,
      totalsVisibility: {
        ...current.totalsVisibility,
        [exerciseKey]: isVisible,
      },
    }))
    setError('')
  }

  const updateLogVisibility = (
    exerciseKey: string,
    isVisible: boolean,
  ) => {
    setDraftUserPreferences((current) => ({
      ...current,
      logVisibility: {
        ...current.logVisibility,
        [exerciseKey]: isVisible,
      },
    }))
    setError('')
  }

  const saveAdminSettings = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const normalizedExercises = draftExercises.map((exercise) => ({
      key: exercise.key,
      label: exercise.label.trim(),
      kind: exercise.kind,
      showTrend:
        exercise.kind === 'distanceTime' && exercise.showTrend === true,
    }))
    const checkboxExerciseKeys = new Set(
      normalizedExercises
        .filter((exercise) => exercise.kind === 'checkbox')
        .map((exercise) => exercise.key),
    )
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

    getNonRunningExerciseTypes(normalizedExercises)
      .filter((exercise) => exercise.kind !== 'checkbox')
      .forEach((exercise) => {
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

    saveTrainingSettings(
      {
        ...draftUserPreferences,
        personalBestVisibility: {
          ...draftUserPreferences.personalBestVisibility,
          ...Object.fromEntries(
            [...checkboxExerciseKeys].map((exerciseKey) => [exerciseKey, false]),
          ),
        },
      },
      normalizedExercises,
      {
        exercises: exerciseGoals,
        runBenchmark: {
          distanceKm: runDistanceKm,
          distanceToleranceKm: runDistanceToleranceKm,
          time: draftGoalSettings.runTime.trim(),
        },
      },
    )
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
              { key: 'data' as const, label: 'Data' },
            ].map((tab) => (
              <button
                type="button"
                role="tab"
                id={`admin-${tab.key}-tab`}
                aria-controls={`admin-${tab.key}-panel`}
                aria-selected={activeTab === tab.key}
                className={activeTab === tab.key ? 'active' : ''}
                key={tab.key}
                onClick={() => selectTab(tab.key)}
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
              <div className="admin-preference-groups">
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
                    <label className="chart-control-group">
                      <span>From</span>
                      <input
                        aria-label="Log from"
                        className="compact-pill-input"
                        type="date"
                        value={draftUserPreferences.logStartDate}
                        onChange={(event) =>
                          updateUserPreference('logStartDate', event.target.value)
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
              <div className="admin-exercise-list">
                <table className="admin-exercise-table">
                  <thead>
                    <tr>
                      <th scope="col">
                        <span className="visually-hidden">Order</span>
                      </th>
                      <th scope="col">Label</th>
                      <th scope="col">Type</th>
                      <th scope="col">PB</th>
                      <th scope="col">Totals</th>
                      <th scope="col">Log</th>
                      <th scope="col">Trend</th>
                      <th scope="col">
                        <span className="visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {draftExercises.map((exercise) => (
                      <tr
                        className={`admin-exercise-row${
                          draggedExerciseKey === exercise.key
                            ? ' dragging'
                            : ''
                        }`}
                        key={exercise.key}
                        onDragOver={dragExerciseOver}
                        onDrop={(event) => dropExercise(event, exercise.key)}
                      >
                        <td>
                          <span
                            aria-label={`Drag ${exercise.label} to reorder`}
                            className="admin-drag-handle"
                            draggable
                            role="button"
                            tabIndex={0}
                            title="Drag to reorder"
                            onDragEnd={() => setDraggedExerciseKey('')}
                            onDragStart={(event) =>
                              startExerciseDrag(event, exercise.key)
                            }
                            onKeyDown={(event) =>
                              reorderExerciseWithKeyboard(event, exercise.key)
                            }
                          >
                            <svg
                              viewBox="0 0 24 24"
                              role="presentation"
                              aria-hidden="true"
                            >
                              <path d="M9 6h.01" />
                              <path d="M9 12h.01" />
                              <path d="M9 18h.01" />
                              <path d="M15 6h.01" />
                              <path d="M15 12h.01" />
                              <path d="M15 18h.01" />
                            </svg>
                          </span>
                        </td>
                        <td>
                          <input
                            aria-label="Label"
                            maxLength={maxExerciseLabelLength}
                            type="text"
                            value={exercise.label}
                            onChange={(event) =>
                              updateDraftExercise(
                                exercise.key,
                                event.target.value,
                              )
                            }
                          />
                        </td>
                        <td>
                          <select
                            aria-label="Type"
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
                        </td>
                        <td>
                          {exercise.kind === 'checkbox' ? (
                            <span
                              className="admin-trend-placeholder"
                              aria-hidden="true"
                            />
                          ) : (
                            <input
                              aria-label={`Show ${exercise.label || 'Untitled'} in personal bests`}
                              className="admin-exercise-checkbox"
                              type="checkbox"
                              checked={
                                draftUserPreferences.personalBestVisibility[
                                  exercise.key
                                ] !== false
                              }
                              onChange={(event) =>
                                updatePersonalBestVisibility(
                                  exercise.key,
                                  event.target.checked,
                                )
                              }
                            />
                          )}
                        </td>
                        <td>
                          <input
                            aria-label={`Show ${exercise.label || 'Untitled'} in totals`}
                            className="admin-exercise-checkbox"
                            type="checkbox"
                            checked={
                              draftUserPreferences.totalsVisibility[
                                exercise.key
                              ] !== false
                            }
                            onChange={(event) =>
                              updateTotalsVisibility(
                                exercise.key,
                                event.target.checked,
                              )
                            }
                          />
                        </td>
                        <td>
                          <input
                            aria-label={`Show ${exercise.label || 'Untitled'} in log`}
                            className="admin-exercise-checkbox"
                            type="checkbox"
                            checked={
                              draftUserPreferences.logVisibility[
                                exercise.key
                              ] !== false
                            }
                            onChange={(event) =>
                              updateLogVisibility(
                                exercise.key,
                                event.target.checked,
                              )
                            }
                          />
                        </td>
                        <td>
                          {exercise.kind === 'distanceTime' ? (
                            <label className="admin-trend-control">
                              <span className="visually-hidden">Trend</span>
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
                            <span
                              className="admin-trend-placeholder"
                              aria-hidden="true"
                            />
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="icon-button admin-remove-button"
                            aria-label={`Remove ${exercise.label}`}
                            title="Remove"
                            onClick={() => removeExercise(exercise.key)}
                          >
                            <svg
                              viewBox="0 0 24 24"
                              role="presentation"
                              aria-hidden="true"
                            >
                              <path d="M3 6h18" />
                              <path d="M8 6V4h8v2" />
                              <path d="M19 6l-1 14H6L5 6" />
                              <path d="M10 11v5" />
                              <path d="M14 11v5" />
                            </svg>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="admin-add-exercise">
                <label>
                  <span>New exercise</span>
                  <input
                    maxLength={maxExerciseLabelLength}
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
                    <option value="checkbox">Checkbox</option>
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
                  {getNonRunningExerciseTypes(draftExercises)
                    .filter((exercise) => exercise.kind !== 'checkbox')
                    .map((exercise) => (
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

          {activeTab === 'data' && (
            <section
              className="admin-settings-section"
              id="admin-data-panel"
              role="tabpanel"
              aria-labelledby="admin-data-tab"
            >
              <div className="admin-data-groups">
                <div className="admin-data-column">
                  <section
                    className="admin-data-group"
                    aria-labelledby="json-data-title"
                  >
                    <h4 id="json-data-title">Training Data</h4>
                    <p>{entryCount} saved {entryCount === 1 ? 'entry' : 'entries'}</p>
                    <div className="admin-data-actions">
                      <button
                        type="button"
                        onClick={exportEntries}
                        disabled={entryCount === 0}
                      >
                        Export
                      </button>
                      <button
                        type="button"
                        onClick={() => dataImportInputRef.current?.click()}
                      >
                        Import
                      </button>
                      <input
                        ref={dataImportInputRef}
                        className="visually-hidden"
                        type="file"
                        accept="application/json,.json"
                        onChange={importEntries}
                      />
                    </div>
                  </section>

                  <section
                    className="admin-data-group"
                    aria-labelledby="settings-data-title"
                  >
                    <h4 id="settings-data-title">Settings</h4>
                    <p>Export or replace preferences, exercises, and goals.</p>
                    <div className="admin-data-actions">
                      <button type="button" onClick={exportSettings}>
                        Export
                      </button>
                      <button
                        type="button"
                        onClick={() => settingsImportInputRef.current?.click()}
                      >
                        Import
                      </button>
                      <input
                        ref={settingsImportInputRef}
                        className="visually-hidden"
                        type="file"
                        accept="application/json,.json"
                        onChange={(event) => {
                          void importSettingsFile(event)
                        }}
                      />
                    </div>
                  </section>

                  <section
                    className="admin-data-group danger-zone"
                    aria-labelledby="clear-data-title"
                  >
                    <h4 id="clear-data-title">Clear All</h4>
                    <p>
                      This creates a backup first, then removes every log entry.
                    </p>
                    {clearConfirmOpen ? (
                      <div className="admin-clear-confirm">
                        <button
                          type="button"
                          className="danger-button"
                          onClick={() => {
                            clearAllEntries()
                            setClearConfirmOpen(false)
                            void loadBackups()
                          }}
                        >
                          Confirm clear all
                        </button>
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => setClearConfirmOpen(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="danger-button"
                        onClick={() => setClearConfirmOpen(true)}
                        disabled={entryCount === 0}
                      >
                        Clear all data
                      </button>
                    )}
                  </section>
                </div>

                <section
                  className="admin-data-group"
                  aria-labelledby="backup-data-title"
                >
                  <div className="admin-data-heading">
                    <h4 id="backup-data-title">Backups</h4>
                    <div className="admin-backup-heading-actions">
                      <button
                        type="button"
                        className="admin-backup-create-button"
                        onClick={() => void saveManualBackup()}
                        disabled={manualBackupSaving}
                      >
                        {manualBackupSaving ? 'Creating backup' : 'Create backup'}
                      </button>
                      <button
                        type="button"
                        className="icon-button admin-data-refresh-button"
                        aria-label="Refresh backups"
                        title="Refresh backups"
                        onClick={() => void loadBackups()}
                        disabled={backupsLoading}
                      >
                        <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                          <path d="M21 12a9 9 0 0 1-15.4 6.4L3 16" />
                          <path d="M3 21v-5h5" />
                          <path d="M3 12a9 9 0 0 1 15.4-6.4L21 8" />
                          <path d="M21 3v5h-5" />
                        </svg>
                      </button>
                    </div>
                  </div>
                  {backupsLoading && <p>Loading backups...</p>}
                  {backupError && <p role="alert">{backupError}</p>}
                  {!backupsLoading && backups.length === 0 && (
                    <p>No backups found.</p>
                  )}
                  {backups.length > 0 && (
                    <div className="admin-backup-list">
                      {backups.map((backup) => (
                        <div className="admin-backup-row" key={backup.fileName}>
                          <div>
                            <strong>{formatBackupDate(backup.createdAt)}</strong>
                            <span>
                              {formatBackupReason(backup.reason)} &middot; {formatFileSize(backup.size)}
                            </span>
                          </div>
                          <div className="admin-backup-actions">
                            <button
                              type="button"
                              className="secondary-button icon-button"
                              aria-label="Download"
                              title={
                                downloadFileName === backup.fileName
                                  ? 'Downloading'
                                  : 'Download backup'
                              }
                              onClick={() =>
                                void downloadSelectedBackup(backup.fileName)
                              }
                              disabled={
                                downloadFileName !== '' ||
                                restoreFileName !== '' ||
                                deleteFileName !== ''
                              }
                            >
                              <svg
                                viewBox="0 0 24 24"
                                role="presentation"
                                aria-hidden="true"
                              >
                                <path d="M12 3v12" />
                                <path d="m7 10 5 5 5-5" />
                                <path d="M5 21h14" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void restoreSelectedBackup(backup.fileName)
                              }
                              disabled={
                                downloadFileName !== '' ||
                                restoreFileName !== '' ||
                                deleteFileName !== ''
                              }
                            >
                              {restoreFileName === backup.fileName
                                ? 'Restoring'
                                : 'Restore'}
                            </button>
                            {deleteConfirmFileName === backup.fileName ? (
                              <button
                                type="button"
                                className="danger-button"
                                onClick={() =>
                                  void deleteSelectedBackup(backup.fileName)
                                }
                                disabled={
                                  downloadFileName !== '' ||
                                  deleteFileName !== ''
                                }
                              >
                                {deleteFileName === backup.fileName
                                  ? 'Deleting'
                                  : 'Confirm'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="secondary-button icon-button"
                                aria-label="Delete backup"
                                title="Delete backup"
                                onClick={() =>
                                  setDeleteConfirmFileName(backup.fileName)
                                }
                                disabled={
                                  downloadFileName !== '' ||
                                  restoreFileName !== '' ||
                                  deleteFileName !== ''
                                }
                              >
                                <svg
                                  viewBox="0 0 24 24"
                                  role="presentation"
                                  aria-hidden="true"
                                >
                                  <path d="M3 6h18" />
                                  <path d="M8 6V4h8v2" />
                                  <path d="M19 6l-1 14H6L5 6" />
                                  <path d="M10 11v5" />
                                  <path d="M14 11v5" />
                                </svg>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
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
