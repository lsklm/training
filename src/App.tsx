import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import {
  defaultExerciseTypes,
  exerciseTypes,
  getNonRunningExerciseTypes,
  getDistanceTimeExerciseValue,
  getExerciseSets,
  getExerciseValue,
  getWeightedExerciseSets,
  isRunningExercise,
  getMonthStart,
  getWeekStart,
  parseDurationSeconds,
  parseEntryDate,
  summarizeEntries,
} from './trainingData.js'
import type { ExerciseType, TrainingEntry } from './trainingData.js'
import {
  buildRunningTrendData,
  buildSummaryChartData,
  chartAggregations,
  buildChartMetrics,
  chartRanges,
} from './chartData.js'
import type {
  ChartAggregation,
  ChartRange,
  PeriodTotals,
  PersonalBest,
  PersonalBestMode,
  RunningTrendMetric,
  Theme,
  GoalSettings,
} from './appTypes.js'
import { formatDate, formatPace, formatStatValue, today } from './formatters.js'
import {
  defaultTrainingGoals,
  hasEntryGoalHit,
  syncTrainingGoals,
} from './goals.js'
import { useEntries } from './hooks/useEntries.js'
import { useEntryForm } from './hooks/useEntryForm.js'
import { useModals } from './hooks/useModals.js'
import { useUndoDelete } from './hooks/useUndoDelete.js'
import { useImportExport } from './useImportExport.js'
import { AppHeader } from './components/AppHeader.js'
import { AdminSettingsModal } from './components/AdminSettingsModal.js'
import { DeleteEntryModal } from './components/DeleteEntryModal.js'
import { EditEntryModal } from './components/EditEntryModal.js'
import { EntryForm } from './components/EntryForm.js'
import { ImportPreviewModal } from './components/ImportPreviewModal.js'
import { LogSection } from './components/LogSection.js'
import { RunningTrendSection } from './components/RunningTrendSection.js'
import { SummaryPanels } from './components/SummaryPanels.js'
import { SummaryChartSection } from './components/SummaryChartSection.js'
import './App.css'

const themeStorageKey = 'training-log:theme'
const exerciseSettingsStorageKey = 'training-log:exercise-types'
const goalSettingsStorageKey = 'training-log:goal-settings'

const syncExerciseTypes = (nextExerciseTypes: ExerciseType[]) => {
  exerciseTypes.splice(0, exerciseTypes.length, ...nextExerciseTypes)
}

const isExerciseType = (value: unknown): value is ExerciseType => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }

  const candidate = value as Record<string, unknown>

  return (
    typeof candidate.key === 'string' &&
    candidate.key.trim() !== '' &&
    typeof candidate.label === 'string' &&
    candidate.label.trim() !== '' &&
    (candidate.kind === undefined ||
      candidate.kind === 'sets' ||
      candidate.kind === 'weightedSets' ||
      candidate.kind === 'distanceTime')
  )
}

const getStoredExerciseTypes = () => {
  try {
    const storedExerciseTypes = JSON.parse(
      window.localStorage.getItem(exerciseSettingsStorageKey) ?? 'null',
    ) as unknown

    if (!Array.isArray(storedExerciseTypes)) {
      return defaultExerciseTypes
    }

    const exerciseKeys = new Set<string>()
    const validatedExerciseTypes = storedExerciseTypes.flatMap((exercise) => {
      if (!isExerciseType(exercise) || exerciseKeys.has(exercise.key)) {
        return []
      }

      exerciseKeys.add(exercise.key)
      return [
        {
          key: exercise.key.trim(),
          label: exercise.label.trim(),
          kind: exercise.kind ?? 'sets',
        },
      ]
    })

    return [
      defaultExerciseTypes[0],
      ...validatedExerciseTypes.filter((exercise) => !isRunningExercise(exercise)),
    ]
  } catch {
    return defaultExerciseTypes
  }
}

const isGoalSettings = (value: unknown): value is GoalSettings => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }

  const candidate = value as {
    exercises?: unknown
    runBenchmark?: unknown
  }
  const runBenchmark = candidate.runBenchmark as
    | Record<string, unknown>
    | undefined

  return (
    typeof candidate.exercises === 'object' &&
    candidate.exercises !== null &&
    !Array.isArray(candidate.exercises) &&
    typeof runBenchmark === 'object' &&
    runBenchmark !== null &&
    typeof runBenchmark.distanceKm === 'number' &&
    Number.isFinite(runBenchmark.distanceKm) &&
    typeof runBenchmark.distanceToleranceKm === 'number' &&
    Number.isFinite(runBenchmark.distanceToleranceKm) &&
    typeof runBenchmark.time === 'string'
  )
}

const getStoredGoalSettings = () => {
  try {
    const storedGoalSettings = JSON.parse(
      window.localStorage.getItem(goalSettingsStorageKey) ?? 'null',
    ) as unknown

    if (!isGoalSettings(storedGoalSettings)) {
      return defaultTrainingGoals
    }

    return {
      exercises: Object.fromEntries(
        Object.entries(storedGoalSettings.exercises).flatMap(([key, value]) =>
          typeof value === 'number' && Number.isFinite(value) && value >= 0
            ? [[key, value]]
            : [],
        ),
      ),
      runBenchmark: {
        distanceKm: storedGoalSettings.runBenchmark.distanceKm,
        distanceToleranceKm:
          storedGoalSettings.runBenchmark.distanceToleranceKm,
        time: storedGoalSettings.runBenchmark.time,
      },
    }
  } catch {
    return defaultTrainingGoals
  }
}

const emptyExerciseTotals = (sourceExerciseTypes: ExerciseType[]) =>
  Object.fromEntries(
    getNonRunningExerciseTypes(sourceExerciseTypes).map((exercise) => [
      exercise.key,
      0,
    ]),
  )

const emptyTotals = (sourceExerciseTypes: ExerciseType[]): PeriodTotals => ({
  distance: 0,
  runTimeSeconds: 0,
  exercises: emptyExerciseTotals(sourceExerciseTypes),
})

const getTotalsBetween = (
  sourceEntries: TrainingEntry[],
  sourceExerciseTypes: ExerciseType[],
  startDate: Date,
  endDate?: Date,
) =>
  sourceEntries.reduce((totals, entry) => {
    const entryDate = parseEntryDate(entry.date)

    if (entryDate < startDate || (endDate && entryDate >= endDate)) {
      return totals
    }

    totals.distance += entry.running?.distanceKm ?? 0
    totals.runTimeSeconds += entry.running?.time
      ? (parseDurationSeconds(entry.running.time) ?? 0)
      : 0
    getNonRunningExerciseTypes(sourceExerciseTypes).forEach((exercise) => {
      totals.exercises[exercise.key] =
        getExerciseValue(totals, exercise.key) +
        getExerciseValue(entry, exercise.key)
    })

    return totals
  }, emptyTotals(sourceExerciseTypes))

const getTotalsSince = (
  sourceEntries: TrainingEntry[],
  sourceExerciseTypes: ExerciseType[],
  startDate: Date,
) => getTotalsBetween(sourceEntries, sourceExerciseTypes, startDate)

const getPersonalBests = (
  sourceEntries: TrainingEntry[],
  sourceExerciseTypes: ExerciseType[],
  personalBestMode: PersonalBestMode,
) => {
  const dailyEntries = summarizeEntries(sourceEntries)

  const bestDistanceEntry = dailyEntries.reduce<TrainingEntry | null>(
    (bestEntry, entry) => {
      if (!entry.running) {
        return bestEntry
      }

      if (
        !bestEntry?.running ||
        entry.running.distanceKm > bestEntry.running.distanceKm
      ) {
        return entry
      }

      return bestEntry
    },
    null,
  )

  const bestPaceEntry = dailyEntries.reduce<TrainingEntry | null>(
    (bestEntry, entry) => {
      if (!entry.running) {
        return bestEntry
      }

      const entrySeconds = entry.running.time
        ? parseDurationSeconds(entry.running.time)
        : null
      const bestSeconds = bestEntry?.running?.time
        ? parseDurationSeconds(bestEntry.running.time)
        : null

      if (
        entrySeconds === null ||
        entry.running.distanceKm <= 0 ||
        (bestSeconds !== null &&
          bestEntry?.running &&
          entrySeconds / entry.running.distanceKm >=
            bestSeconds / bestEntry.running.distanceKm)
      ) {
        return bestEntry
      }

      return entry
    },
    null,
  )

  const exerciseBests = getNonRunningExerciseTypes(sourceExerciseTypes).map((exercise) => {
    const getExerciseBestValue = (entry: TrainingEntry) => {
      if (exercise.kind === 'distanceTime') {
        return getDistanceTimeExerciseValue(entry, exercise.key)?.distanceKm ?? 0
      }

      if (personalBestMode === 'total') {
        return getExerciseValue(entry, exercise.key)
      }

      if (exercise.kind === 'weightedSets') {
        return Math.max(
          ...(getWeightedExerciseSets(entry, exercise.key)?.map(
            (set) => set.weight,
          ) ?? []),
          0,
        )
      }

      return Math.max(...(getExerciseSets(entry, exercise.key) ?? []), 0)
    }
    const bestEntry = dailyEntries.reduce<TrainingEntry | null>(
      (currentBest, entry) =>
        getExerciseBestValue(entry) >
        (currentBest ? getExerciseBestValue(currentBest) : 0)
          ? entry
          : currentBest,
      null,
    )

    return {
      label: exercise.label,
      value:
        bestEntry && getExerciseBestValue(bestEntry) > 0
          ? formatStatValue(
              getExerciseBestValue(bestEntry),
              exercise.kind === 'weightedSets' && personalBestMode === 'set'
                ? 'kg'
                : exercise.kind === 'distanceTime'
                  ? 'km'
                  : '',
            )
          : '-',
      date: bestEntry ? bestEntry.date : '',
    }
  })

  return [
    {
      label: 'Distance',
      value: bestDistanceEntry?.running
        ? formatStatValue(bestDistanceEntry.running.distanceKm, 'km')
        : '-',
      date: bestDistanceEntry?.date ?? '',
    },
    {
      label: 'Pace',
      value: bestPaceEntry?.running?.time
        ? formatPace(bestPaceEntry.running.distanceKm, bestPaceEntry.running.time)
        : '-',
      date: bestPaceEntry?.date ?? '',
    },
    ...exerciseBests,
  ]
}

const getPreferredTheme = (): Theme => {
  const urlTheme = new URLSearchParams(window.location.search).get('theme')

  if (urlTheme === 'light' || urlTheme === 'dark') {
    return urlTheme
  }

  const storedTheme = window.localStorage.getItem(themeStorageKey)

  if (storedTheme === 'light' || storedTheme === 'dark') {
    return storedTheme
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const focusSiblingControl = (
  event: ReactKeyboardEvent<Element>,
  selector: string,
  shouldClick = false,
) => {
  const navigationKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']

  if (!navigationKeys.includes(event.key)) {
    return
  }

  const parent = event.currentTarget.parentElement

  if (!parent) {
    return
  }

  const controls = Array.from(
    parent.querySelectorAll<HTMLElement>(selector),
  ).filter((control) => !control.hasAttribute('disabled'))
  const currentIndex = controls.indexOf(event.currentTarget as HTMLElement)

  if (currentIndex === -1) {
    return
  }

  event.preventDefault()

  const nextIndex =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? controls.length - 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? (currentIndex - 1 + controls.length) % controls.length
          : (currentIndex + 1) % controls.length
  const nextControl = controls[nextIndex]

  nextControl?.focus()
  if (shouldClick) {
    nextControl?.click()
  }
}

function App() {
  const {
    entries,
    loadError,
    saveStatus,
    saveEntries,
    setSaveStatus,
  } = useEntries()
  const [theme, setTheme] = useState<Theme>(getPreferredTheme)
  const [configuredExerciseTypes, setConfiguredExerciseTypes] = useState<
    ExerciseType[]
  >(() => {
    const storedExerciseTypes = getStoredExerciseTypes()
    syncExerciseTypes(storedExerciseTypes)
    return storedExerciseTypes
  })
  const [goalSettings, setGoalSettings] = useState<GoalSettings>(() => {
    const storedGoalSettings = getStoredGoalSettings()
    syncTrainingGoals(storedGoalSettings)
    return storedGoalSettings
  })
  const [selectedStatDate, setSelectedStatDate] = useState<string | null>(null)
  const [selectedRunningTrendDate, setSelectedRunningTrendDate] = useState<
    string | null
  >(null)
  const [runningTrendMetric, setRunningTrendMetric] =
    useState<RunningTrendMetric>('distance')
  const [runningTrendAggregation, setRunningTrendAggregation] =
    useState<ChartAggregation>('week')
  const [includeEmptyRunningPeriods, setIncludeEmptyRunningPeriods] =
    useState(false)
  const [showRunningMovingAverage, setShowRunningMovingAverage] = useState(true)
  const [personalBestMode, setPersonalBestMode] =
    useState<PersonalBestMode>('set')
  const [showOnlyGoalRows, setShowOnlyGoalRows] = useState(false)
  const [logStartDate, setLogStartDate] = useState('')
  const [logEndDate, setLogEndDate] = useState('')
  const [chartRange, setChartRange] = useState<ChartRange>(30)
  const [chartAggregation, setChartAggregation] =
    useState<ChartAggregation>('day')
  const chartMetrics = useMemo(
    () => buildChartMetrics(configuredExerciseTypes),
    [configuredExerciseTypes],
  )
  const [visibleMetricPreferences, setVisibleMetricPreferences] = useState<
    Record<string, boolean>
  >(
    Object.fromEntries(chartMetrics.map((metric) => [metric.key, true])),
  )
  const visibleMetrics = useMemo(
    () =>
      Object.fromEntries(
        chartMetrics.map((metric) => [
          metric.key,
          visibleMetricPreferences[metric.key] ?? true,
        ]),
      ),
    [chartMetrics, visibleMetricPreferences],
  )
  const [adminOpen, setAdminOpen] = useState(false)
  const importInputRef = useRef<HTMLInputElement | null>(null)
  const logRowRefs = useRef<Record<string, HTMLTableRowElement | null>>({})
  const highlightTimeoutRef = useRef<number | null>(null)
  const [highlightedLogDate, setHighlightedLogDate] = useState<string | null>(null)

  const saveExerciseTypes = useCallback((nextExerciseTypes: ExerciseType[]) => {
    const normalizedExerciseTypes = [
      defaultExerciseTypes[0],
      ...nextExerciseTypes.filter((exercise) => !isRunningExercise(exercise)),
    ]

    syncExerciseTypes(normalizedExerciseTypes)
    window.localStorage.setItem(
      exerciseSettingsStorageKey,
      JSON.stringify(normalizedExerciseTypes),
    )
    setConfiguredExerciseTypes(normalizedExerciseTypes)
  }, [])

  const {
    importPreview,
    importPreviewCounts,
    importRowsToWrite,
    setImportPreview,
    exportEntries,
    importEntries,
    confirmImport,
  } = useImportExport({
    entries,
    saveEntries,
    setSaveStatus,
    saveExerciseTypes,
  })

  const closeImport = useCallback(() => setImportPreview(null), [setImportPreview])
  const closeAdmin = useCallback(() => setAdminOpen(false), [])
  const {
    editingId,
    deleteEntryId,
    editModalRef,
    editDateInputRef,
    deleteModalRef,
    deleteCancelButtonRef,
    importModalRef,
    importCancelButtonRef,
    adminModalRef,
    adminCloseButtonRef,
    openAdmin,
    openEdit,
    openDelete,
    closeEdit,
    closeDelete,
  } = useModals({
    adminOpen,
    closeAdmin,
    importOpen: importPreview !== null,
    closeImport,
  })

  const {
    form,
    error,
    editForm,
    editError,
    updateForm,
    updateFormExercise,
    prepareEdit,
    updateEditForm,
    updateEditFormExercise,
    cancelEdit,
    saveEdit,
    handleSubmit,
  } = useEntryForm({
    entries,
    exerciseTypes: configuredExerciseTypes,
    saveEntries,
    closeEdit,
  })

  const {
    deletedEntry,
    showDeleteUndo,
    undoDelete,
  } = useUndoDelete({ entries, saveEntries })

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.localStorage.setItem(themeStorageKey, theme)
  }, [theme])

  useEffect(
    () => () => {
      if (highlightTimeoutRef.current !== null) {
        window.clearTimeout(highlightTimeoutRef.current)
      }
    },
    [],
  )

  const sortedEntries = useMemo(
    () =>
      [...entries].sort((a, b) => {
        const dateSort = b.date.localeCompare(a.date)
        return dateSort || b.id.localeCompare(a.id)
      }),
    [entries],
  )

  const visibleLogEntries = useMemo(
    () => {
      const dateFilteredEntries = sortedEntries.filter(
        (entry) =>
          (!logStartDate || entry.date >= logStartDate) &&
          (!logEndDate || entry.date <= logEndDate),
      )

      return showOnlyGoalRows
        ? dateFilteredEntries.filter((entry) =>
            hasEntryGoalHit(entry, configuredExerciseTypes, goalSettings),
          )
        : dateFilteredEntries
    },
    [
      configuredExerciseTypes,
      goalSettings,
      logEndDate,
      logStartDate,
      showOnlyGoalRows,
      sortedEntries,
    ],
  )

  const summaryChartData = useMemo(
    () =>
      buildSummaryChartData({
        entries,
        chartRange,
        chartAggregation,
        visibleMetrics,
        todayDate: today(),
        sourceChartMetrics: chartMetrics,
      }),
    [chartAggregation, chartMetrics, chartRange, entries, visibleMetrics],
  )
  const {
    chartSeries,
    chartDateLabels,
    chartDayTargets,
    hasChartData,
    chartScales,
  } = summaryChartData

  const selectedStat =
    chartDayTargets.find((stat) => stat.date === selectedStatDate) ?? null

  const runningTrendData = useMemo(
    () =>
      buildRunningTrendData({
        entries,
        includeEmptyRunningPeriods,
        runningTrendAggregation,
        runningTrendMetric,
      }),
    [
      entries,
      includeEmptyRunningPeriods,
      runningTrendAggregation,
      runningTrendMetric,
    ],
  )
  const {
    runningTrend,
    hasRunningTrendData,
    hasRunningTrendMetricData,
    runningTrendTargets,
  } = runningTrendData
  const selectedRunningTrendPoint =
    runningTrendTargets.find((point) => point.date === selectedRunningTrendDate) ??
    null

  const periodTotals = useMemo(() => {
    const currentDate = parseEntryDate(today())
    const thisYearStart = new Date(currentDate.getFullYear(), 0, 1)
    const lastYearStart = new Date(currentDate.getFullYear() - 1, 0, 1)

    return {
      week: getTotalsSince(
        entries,
        configuredExerciseTypes,
        getWeekStart(currentDate),
      ),
      month: getTotalsSince(
        entries,
        configuredExerciseTypes,
        getMonthStart(currentDate),
      ),
      year: getTotalsSince(entries, configuredExerciseTypes, thisYearStart),
      lastYear: getTotalsBetween(
        entries,
        configuredExerciseTypes,
        lastYearStart,
        thisYearStart,
      ),
      all: getTotalsSince(entries, configuredExerciseTypes, new Date(0)),
    }
  }, [configuredExerciseTypes, entries])

  const personalBests = useMemo<PersonalBest[]>(
    () => getPersonalBests(entries, configuredExerciseTypes, personalBestMode),
    [configuredExerciseTypes, entries, personalBestMode],
  )

  const toggleMetric = (metricKey: string) => {
    setVisibleMetricPreferences((current) => {
      const visibleCount = Object.values(current).filter(Boolean).length

      if (current[metricKey] && visibleCount === 1) {
        return current
      }

      return { ...current, [metricKey]: !current[metricKey] }
    })
    setSelectedStatDate(null)
  }

  const saveGoalSettings = (nextGoalSettings: GoalSettings) => {
    syncTrainingGoals(nextGoalSettings)
    window.localStorage.setItem(
      goalSettingsStorageKey,
      JSON.stringify(nextGoalSettings),
    )
    setGoalSettings(nextGoalSettings)
  }

  const startAdmin = () => {
    openAdmin()
    setAdminOpen(true)
  }

  const startEdit = (entry: TrainingEntry) => {
    prepareEdit(entry)
    openEdit(entry.id)
  }

  const confirmDeleteEntry = (id: string) => {
    const deletedEntryToRestore = entries.find((entry) => entry.id === id)

    void saveEntries(entries.filter((entry) => entry.id !== id), {
      backupReason: 'delete',
    })
    if (editingId === id) {
      cancelEdit()
    }
    closeDelete()

    if (deletedEntryToRestore) {
      showDeleteUndo(deletedEntryToRestore)
    }
  }

  const scrollToLogDate = (date: string) => {
    const row = logRowRefs.current[date]

    if (!row) {
      return
    }

    row.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'center',
    })
    setHighlightedLogDate(date)

    if (highlightTimeoutRef.current !== null) {
      window.clearTimeout(highlightTimeoutRef.current)
    }

    highlightTimeoutRef.current = window.setTimeout(() => {
      setHighlightedLogDate(null)
      highlightTimeoutRef.current = null
    }, 2200)
  }

  const entryToDelete = deleteEntryId
    ? entries.find((entry) => entry.id === deleteEntryId)
    : undefined
  const entryToEdit = editingId
    ? entries.find((entry) => entry.id === editingId)
    : undefined

  return (
    <main className="app-shell">
      <AppHeader
        entryCount={entries.length}
        theme={theme}
        importInputRef={importInputRef}
        importEntries={importEntries}
        exportEntries={exportEntries}
        openAdmin={startAdmin}
        setTheme={setTheme}
      />

      <EntryForm
        form={form}
        error={error}
        loadError={loadError}
        handleSubmit={handleSubmit}
        updateForm={updateForm}
        updateFormExercise={updateFormExercise}
      />

      <SummaryPanels
        personalBests={personalBests}
        personalBestMode={personalBestMode}
        exerciseTypes={configuredExerciseTypes}
        periodTotals={periodTotals}
        focusSiblingControl={focusSiblingControl}
        setPersonalBestMode={setPersonalBestMode}
        scrollToLogDate={scrollToLogDate}
      />

      <SummaryChartSection
        chartRange={chartRange}
        chartAggregation={chartAggregation}
        chartAggregations={chartAggregations}
        chartRanges={chartRanges}
        chartMetrics={chartMetrics}
        chartScales={chartScales}
        chartSeries={chartSeries}
        chartDayTargets={chartDayTargets}
        chartDateLabels={chartDateLabels}
        visibleMetrics={visibleMetrics}
        hasChartData={hasChartData}
        selectedStat={selectedStat}
        focusSiblingControl={focusSiblingControl}
        setChartAggregation={setChartAggregation}
        setChartRange={setChartRange}
        setSelectedStatDate={setSelectedStatDate}
        toggleMetric={toggleMetric}
      />

      <RunningTrendSection
        runningTrend={runningTrend}
        runningTrendTargets={runningTrendTargets}
        selectedRunningTrendPoint={selectedRunningTrendPoint}
        runningTrendMetric={runningTrendMetric}
        runningTrendAggregation={runningTrendAggregation}
        chartAggregations={chartAggregations}
        includeEmptyRunningPeriods={includeEmptyRunningPeriods}
        showRunningMovingAverage={showRunningMovingAverage}
        hasRunningTrendData={hasRunningTrendData}
        hasRunningTrendMetricData={hasRunningTrendMetricData}
        focusSiblingControl={focusSiblingControl}
        setSelectedRunningTrendDate={setSelectedRunningTrendDate}
        setRunningTrendMetric={setRunningTrendMetric}
        setRunningTrendAggregation={setRunningTrendAggregation}
        setIncludeEmptyRunningPeriods={setIncludeEmptyRunningPeriods}
        setShowRunningMovingAverage={setShowRunningMovingAverage}
      />

      <LogSection
        entries={visibleLogEntries}
        totalEntryCount={sortedEntries.length}
        showOnlyGoalRows={showOnlyGoalRows}
        goalSettings={goalSettings}
        logStartDate={logStartDate}
        logEndDate={logEndDate}
        highlightedLogDate={highlightedLogDate}
        logRowRefs={logRowRefs}
        focusSiblingControl={focusSiblingControl}
        setShowOnlyGoalRows={setShowOnlyGoalRows}
        setLogStartDate={setLogStartDate}
        setLogEndDate={setLogEndDate}
        startEdit={startEdit}
        startDelete={openDelete}
      />

      {entryToEdit && (
        <EditEntryModal
          entry={entryToEdit}
          editForm={editForm}
          editError={editError}
          editModalRef={editModalRef}
          editDateInputRef={editDateInputRef}
          cancelEdit={cancelEdit}
          saveEdit={saveEdit}
          updateEditForm={updateEditForm}
          updateEditFormExercise={updateEditFormExercise}
        />
      )}

      {adminOpen && (
        <AdminSettingsModal
          exerciseTypes={configuredExerciseTypes}
          goalSettings={goalSettings}
          adminModalRef={adminModalRef}
          adminCloseButtonRef={adminCloseButtonRef}
          closeAdmin={closeAdmin}
          saveExerciseTypes={saveExerciseTypes}
          saveGoalSettings={saveGoalSettings}
        />
      )}

      {importPreview && (
        <ImportPreviewModal
          importPreview={importPreview}
          importPreviewCounts={importPreviewCounts}
          importRowsToWrite={importRowsToWrite}
          importModalRef={importModalRef}
          importCancelButtonRef={importCancelButtonRef}
          cancelImport={closeImport}
          confirmImport={confirmImport}
        />
      )}

      {entryToDelete && (
        <DeleteEntryModal
          entry={entryToDelete}
          deleteModalRef={deleteModalRef}
          deleteCancelButtonRef={deleteCancelButtonRef}
          cancelDelete={closeDelete}
          confirmDeleteEntry={confirmDeleteEntry}
        />
      )}

      {deletedEntry && (
        <div
          className={`app-toast undo-toast ${saveStatus ? 'stacked' : ''}`}
          role="status"
          aria-live="polite"
        >
          <span>
            Deleted entry for{' '}
            <time dateTime={deletedEntry.date}>{formatDate(deletedEntry.date)}</time>
            .
          </span>
          <button type="button" onClick={undoDelete}>
            Undo
          </button>
        </div>
      )}

      {saveStatus && (
        <div
          className={`app-toast status-toast ${saveStatus.type}`}
          role={saveStatus.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          <span>{saveStatus.message}</span>
        </div>
      )}
    </main>
  )
}

export default App
