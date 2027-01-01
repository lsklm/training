import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import {
  defaultExerciseTypes,
  exerciseTypes,
  getNonRunningExerciseTypes,
  getDistanceTimeActivityValue,
  getExerciseSets,
  getExerciseValue,
  getWeightedExerciseSets,
  isRunningExercise,
  getMonthStart,
  getWeekStart,
  parseDurationSeconds,
  parseEntryDate,
  summarizeEntries,
  validateTrainingLogFile,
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
  RunningTrendRange,
  TrainingLogBackup,
  Theme,
  GoalSettings,
  UserPreferences,
} from './appTypes.js'
import {
  formatDate,
  formatDistanceTimeDistance,
  formatDistanceTimePace,
  formatDistanceTimeTime,
  formatExerciseDisplayValue,
  formatPace,
  formatStatValue,
  today,
} from './formatters.js'
import {
  defaultTrainingGoals,
  hasEntryGoalHit,
  isExerciseGoal,
  isGoalPace,
  syncTrainingGoals,
} from './goals.js'
import {
  createTrainingSettingsFile,
  validateTrainingSettingsFile,
} from './settingsData.js'
import type { TrainingSettingsFile } from './settingsData.js'
import { useEntries } from './hooks/useEntries.js'
import { useEntryForm } from './hooks/useEntryForm.js'
import { useModals } from './hooks/useModals.js'
import { useUndoDelete } from './hooks/useUndoDelete.js'
import { useImportExport } from './useImportExport.js'
import {
  apiBaseUrlStorageKey,
  fetchApi,
  getStoredApiBaseUrl,
  normalizeApiBaseUrl,
  setCsrfToken,
} from './apiClient.js'
import { AppHeader } from './components/AppHeader.js'
import {
  AdminSettingsModal,
  type AdminSettingsTab,
} from './components/AdminSettingsModal.js'
import { DeleteEntryModal } from './components/DeleteEntryModal.js'
import { EditEntryModal } from './components/EditEntryModal.js'
import { EntryForm } from './components/EntryForm.js'
import { FilteredRunningGraphModal } from './components/FilteredRunningGraphModal.js'
import { ImportPreviewModal } from './components/ImportPreviewModal.js'
import { LoginScreen } from './components/LoginScreen.js'
import { LogSection } from './components/LogSection.js'
import { RunningTrendSection } from './components/RunningTrendSection.js'
import { SummaryPanels } from './components/SummaryPanels.js'
import { SummaryChartSection } from './components/SummaryChartSection.js'
import { maxSettingsFileBytes } from './dataLimits.js'
import './App.css'

const themeStorageKey = 'training-log:theme'
const userPreferencesStorageKey = 'training-log:user-preferences'
const exerciseSettingsStorageKey = 'training-log:exercise-types'
const goalSettingsStorageKey = 'training-log:goal-settings'
const settingsApiPath = '/api/settings'
const backupsApiPath = '/api/backups'
const authSessionApiPath = '/api/auth/session'
const authLoginApiPath = '/api/auth/login'
const authLogoutApiPath = '/api/auth/logout'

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
      candidate.kind === 'distanceTime' ||
      candidate.kind === 'checkbox')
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
          showTrend:
            exercise.kind === 'distanceTime' && exercise.showTrend === true,
        },
      ]
    })

    return validatedExerciseTypes.length > 0
      ? validatedExerciseTypes
      : defaultExerciseTypes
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
    getNonRunningExerciseTypes(sourceExerciseTypes)
      .filter((exercise) => exercise.kind !== 'distanceTime')
      .map((exercise) => [exercise.key, 0]),
  )

const emptyDistanceTimeTotals = (sourceExerciseTypes: ExerciseType[]) =>
  Object.fromEntries(
    sourceExerciseTypes
      .filter((exercise) => exercise.kind === 'distanceTime')
      .map((exercise) => [
        exercise.key,
        {
          distance: 0,
          runTimeSeconds: 0,
        },
      ]),
  )

const emptyTotals = (sourceExerciseTypes: ExerciseType[]): PeriodTotals => ({
  distance: 0,
  runTimeSeconds: 0,
  distanceTime: emptyDistanceTimeTotals(sourceExerciseTypes),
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

    sourceExerciseTypes
      .filter((exercise) => exercise.kind === 'distanceTime')
      .forEach((exercise) => {
        const distanceTime = getDistanceTimeActivityValue(entry, exercise)

        if (!distanceTime) {
          return
        }

        totals.distanceTime[exercise.key].distance += distanceTime.distanceKm
        totals.distanceTime[exercise.key].runTimeSeconds += distanceTime.time
          ? (parseDurationSeconds(distanceTime.time) ?? 0)
          : 0

        if (isRunningExercise(exercise)) {
          totals.distance += distanceTime.distanceKm
          totals.runTimeSeconds += distanceTime.time
            ? (parseDurationSeconds(distanceTime.time) ?? 0)
            : 0
        }
      })
    getNonRunningExerciseTypes(sourceExerciseTypes)
      .filter((exercise) => exercise.kind !== 'distanceTime')
      .forEach((exercise) => {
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

  const distanceTimeBests = sourceExerciseTypes
    .filter((exercise) => exercise.kind === 'distanceTime')
    .flatMap((exercise) => {
      const bestDistanceEntry = dailyEntries.reduce<TrainingEntry | null>(
        (bestEntry, entry) => {
          const distanceTime = getDistanceTimeActivityValue(entry, exercise)

          if (!distanceTime) {
            return bestEntry
          }

          const bestDistanceTime = bestEntry
            ? getDistanceTimeActivityValue(bestEntry, exercise)
            : undefined

          return !bestDistanceTime ||
            distanceTime.distanceKm > bestDistanceTime.distanceKm
            ? entry
            : bestEntry
        },
        null,
      )

      const bestPaceEntry = dailyEntries.reduce<TrainingEntry | null>(
        (bestEntry, entry) => {
          const distanceTime = getDistanceTimeActivityValue(entry, exercise)

          if (!distanceTime?.time) {
            return bestEntry
          }

          const entrySeconds = parseDurationSeconds(distanceTime.time)
          const bestDistanceTime = bestEntry
            ? getDistanceTimeActivityValue(bestEntry, exercise)
            : undefined
          const bestSeconds = bestDistanceTime?.time
            ? parseDurationSeconds(bestDistanceTime.time)
            : null

          if (
            entrySeconds === null ||
            distanceTime.distanceKm <= 0 ||
            (bestSeconds !== null &&
              bestDistanceTime &&
              entrySeconds / distanceTime.distanceKm >=
                bestSeconds / bestDistanceTime.distanceKm)
          ) {
            return bestEntry
          }

          return entry
        },
        null,
      )
      const bestDistance = bestDistanceEntry
        ? getDistanceTimeActivityValue(bestDistanceEntry, exercise)
        : undefined
      const bestPace = bestPaceEntry
        ? getDistanceTimeActivityValue(bestPaceEntry, exercise)
        : undefined

      return [
        {
          key: exercise.key,
          label: `${exercise.label} distance`,
          value: bestDistance
            ? formatStatValue(bestDistance.distanceKm, 'km')
            : '-',
          date: bestDistanceEntry?.date ?? '',
        },
        {
          key: exercise.key,
          label: `${exercise.label} pace`,
          value: bestPace?.time
            ? formatPace(bestPace.distanceKm, bestPace.time)
            : '-',
          date: bestPaceEntry?.date ?? '',
        },
      ]
    })

  const exerciseBests = getNonRunningExerciseTypes(sourceExerciseTypes)
    .filter(
      (exercise) =>
        exercise.kind !== 'distanceTime' && exercise.kind !== 'checkbox',
    )
    .map((exercise) => {
    const getExerciseBestValue = (entry: TrainingEntry) => {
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
      key: exercise.key,
      label: exercise.label,
      value:
        bestEntry && getExerciseBestValue(bestEntry) > 0
          ? formatStatValue(
              getExerciseBestValue(bestEntry),
              exercise.kind === 'weightedSets' && personalBestMode === 'set'
                ? 'kg'
                : '',
            )
          : '-',
      date: bestEntry ? bestEntry.date : '',
    }
  })

  return [...distanceTimeBests, ...exerciseBests]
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

const isChartRange = (value: unknown): value is ChartRange =>
  value === 7 || value === 30 || value === 90

const isChartAggregation = (value: unknown): value is ChartAggregation =>
  value === 'day' || value === 'week' || value === 'month'

const isRunningTrendRange = (value: unknown): value is RunningTrendRange =>
  value === 'all' || value === 'year'

const getDefaultUserPreferences = (): UserPreferences => ({
  theme: getPreferredTheme(),
  personalBestMode: 'set',
  personalBestVisibility: {},
  totalsVisibility: {},
  logVisibility: {},
  chartRange: 30,
  chartAggregation: 'day',
  runningTrendRange: 'all',
  showOnlyGoalRows: false,
  logStartDate: '',
})

const getFirstEntryDate = (sourceEntries: TrainingEntry[]) =>
  sourceEntries.reduce<string>(
    (firstDate, entry) =>
      firstDate === '' || entry.date < firstDate ? entry.date : firstDate,
    '',
  )

const getLogSearchText = (
  entry: TrainingEntry,
  sourceExerciseTypes: ExerciseType[],
) => {
  const distanceTimeExercises = sourceExerciseTypes.filter(
    (exercise) => exercise.kind === 'distanceTime',
  )
  const countExercises = getNonRunningExerciseTypes(sourceExerciseTypes).filter(
    (exercise) => exercise.kind !== 'distanceTime',
  )
  const values = [
    entry.date,
    formatDate(entry.date),
    entry.notes ?? '',
    ...distanceTimeExercises.flatMap((exercise) => [
      exercise.label,
      formatDistanceTimeDistance(entry, exercise),
      formatDistanceTimeTime(entry, exercise),
      formatDistanceTimePace(entry, exercise),
    ]),
    ...countExercises.flatMap((exercise) => [
      exercise.label,
      formatExerciseDisplayValue(entry, exercise),
    ]),
  ]

  return values.join(' ').toLowerCase()
}

const getStoredUserPreferences = (): UserPreferences => {
  const defaultPreferences = getDefaultUserPreferences()

  try {
    const storedPreferences = JSON.parse(
      window.localStorage.getItem(userPreferencesStorageKey) ?? 'null',
    ) as unknown

    if (
      typeof storedPreferences !== 'object' ||
      storedPreferences === null ||
      Array.isArray(storedPreferences)
    ) {
      return defaultPreferences
    }

    const candidate = storedPreferences as Record<string, unknown>

    return {
      theme:
        candidate.theme === 'light' || candidate.theme === 'dark'
          ? candidate.theme
          : defaultPreferences.theme,
      personalBestMode:
        candidate.personalBestMode === 'set' ||
        candidate.personalBestMode === 'total'
          ? candidate.personalBestMode
          : defaultPreferences.personalBestMode,
      personalBestVisibility:
        typeof candidate.personalBestVisibility === 'object' &&
        candidate.personalBestVisibility !== null &&
        !Array.isArray(candidate.personalBestVisibility)
          ? Object.fromEntries(
              Object.entries(candidate.personalBestVisibility).filter(
                (entry): entry is [string, boolean] =>
                  typeof entry[1] === 'boolean',
              ),
            )
          : defaultPreferences.personalBestVisibility,
      totalsVisibility:
        typeof candidate.totalsVisibility === 'object' &&
        candidate.totalsVisibility !== null &&
        !Array.isArray(candidate.totalsVisibility)
          ? Object.fromEntries(
              Object.entries(candidate.totalsVisibility).filter(
                (entry): entry is [string, boolean] =>
                  typeof entry[1] === 'boolean',
              ),
            )
          : defaultPreferences.totalsVisibility,
      logVisibility:
        typeof candidate.logVisibility === 'object' &&
        candidate.logVisibility !== null &&
        !Array.isArray(candidate.logVisibility)
          ? Object.fromEntries(
              Object.entries(candidate.logVisibility).filter(
                (entry): entry is [string, boolean] =>
                  typeof entry[1] === 'boolean',
              ),
            )
          : defaultPreferences.logVisibility,
      chartRange: isChartRange(candidate.chartRange)
        ? candidate.chartRange
        : defaultPreferences.chartRange,
      chartAggregation: isChartAggregation(candidate.chartAggregation)
        ? candidate.chartAggregation
        : defaultPreferences.chartAggregation,
      runningTrendRange: isRunningTrendRange(candidate.runningTrendRange)
        ? candidate.runningTrendRange
        : defaultPreferences.runningTrendRange,
      showOnlyGoalRows:
        typeof candidate.showOnlyGoalRows === 'boolean'
          ? candidate.showOnlyGoalRows
          : defaultPreferences.showOnlyGoalRows,
      logStartDate:
        typeof candidate.logStartDate === 'string'
          ? candidate.logStartDate
          : defaultPreferences.logStartDate,
    }
  } catch {
    return defaultPreferences
  }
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
  const [authStatus, setAuthStatus] = useState<
    'checking' | 'authenticated' | 'unauthenticated'
  >('checking')
  const [authEnabled, setAuthEnabled] = useState(false)
  const [authError, setAuthError] = useState('')
  const [apiBaseUrl, setApiBaseUrl] = useState(getStoredApiBaseUrl)
  const authenticated = authStatus === 'authenticated'
  const handleUnauthorized = useCallback(() => {
    setCsrfToken(apiBaseUrl, '')
    setAuthStatus('unauthenticated')
    setAuthError('Session expired. Sign in again.')
  }, [apiBaseUrl])
  const {
    entries,
    entriesReady,
    loadError,
    saveStatus,
    saveEntries,
    replaceEntries,
    setSaveStatus,
  } = useEntries(authenticated, handleUnauthorized, apiBaseUrl)
  const [userPreferences, setUserPreferences] = useState<UserPreferences>(
    getStoredUserPreferences,
  )
  const [theme, setTheme] = useState<Theme>(userPreferences.theme)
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
  const [runningTrendRange, setRunningTrendRange] =
    useState<RunningTrendRange>(userPreferences.runningTrendRange)
  const [includeEmptyRunningPeriods, setIncludeEmptyRunningPeriods] =
    useState(false)
  const [showRunningMovingAverage, setShowRunningMovingAverage] = useState(true)
  const [selectedRunningTrendExerciseKey, setSelectedRunningTrendExerciseKey] =
    useState(defaultExerciseTypes[0].key)
  const [personalBestMode, setPersonalBestMode] = useState<PersonalBestMode>(
    userPreferences.personalBestMode,
  )
  const [showOnlyGoalRows, setShowOnlyGoalRows] = useState(
    userPreferences.showOnlyGoalRows,
  )
  const [logStartDate, setLogStartDate] = useState(userPreferences.logStartDate)
  const [logEndDate, setLogEndDate] = useState(today())
  const [logSearch, setLogSearch] = useState('')
  const [logExerciseFilter, setLogExerciseFilter] = useState('')
  const [chartRange, setChartRange] = useState<ChartRange>(
    userPreferences.chartRange,
  )
  const [chartAggregation, setChartAggregation] =
    useState<ChartAggregation>(userPreferences.chartAggregation)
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
  const [adminInitialTab, setAdminInitialTab] =
    useState<AdminSettingsTab>('preferences')
  const [graphOpen, setGraphOpen] = useState(false)
  const [settingsReady, setSettingsReady] = useState(false)
  const importInputRef = useRef<HTMLInputElement | null>(null)
  const logRowRefs = useRef<Record<string, HTMLTableRowElement | null>>({})
  const highlightTimeoutRef = useRef<number | null>(null)
  const settingsLoadAttemptedRef = useRef(false)
  const logDateDefaultsAppliedRef = useRef(false)
  const skipNextSessionLoadRef = useRef(false)
  const [highlightedLogDate, setHighlightedLogDate] = useState<string | null>(null)

  const applyTrainingSettings = useCallback(
    (
      nextUserPreferences: UserPreferences,
      nextExerciseTypes: ExerciseType[],
      nextGoalSettings: GoalSettings,
    ) => {
      syncExerciseTypes(nextExerciseTypes)
      syncTrainingGoals(nextGoalSettings)
      window.localStorage.setItem(
        themeStorageKey,
        nextUserPreferences.theme,
      )
      window.localStorage.setItem(
        userPreferencesStorageKey,
        JSON.stringify(nextUserPreferences),
      )
      window.localStorage.setItem(
        exerciseSettingsStorageKey,
        JSON.stringify(nextExerciseTypes),
      )
      window.localStorage.setItem(
        goalSettingsStorageKey,
        JSON.stringify(nextGoalSettings),
      )
      setUserPreferences(nextUserPreferences)
      setTheme(nextUserPreferences.theme)
      setConfiguredExerciseTypes(nextExerciseTypes)
      setGoalSettings(nextGoalSettings)
      setPersonalBestMode(nextUserPreferences.personalBestMode)
      setChartRange(nextUserPreferences.chartRange)
      setChartAggregation(nextUserPreferences.chartAggregation)
      setRunningTrendRange(nextUserPreferences.runningTrendRange)
      setSelectedStatDate(null)
      setSelectedRunningTrendDate(null)
      setShowOnlyGoalRows(nextUserPreferences.showOnlyGoalRows)
      setLogStartDate(nextUserPreferences.logStartDate)
    },
    [],
  )

  const persistTrainingSettings = useCallback(
    async (
      nextUserPreferences: UserPreferences,
      nextExerciseTypes: ExerciseType[],
      nextGoalSettings: GoalSettings,
    ) => {
      const settingsFile = createTrainingSettingsFile({
        userPreferences: nextUserPreferences,
        exerciseTypes: nextExerciseTypes,
        goalSettings: nextGoalSettings,
      })

      const response = await fetchApi(settingsApiPath, apiBaseUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settingsFile),
      })

      if (response.status === 401) {
        handleUnauthorized()
        throw new Error('Authentication required.')
      }
    },
    [apiBaseUrl, handleUnauthorized],
  )

  const saveExerciseTypes = useCallback((nextExerciseTypes: ExerciseType[]) => {
    const normalizedExerciseTypes =
      nextExerciseTypes.length > 0
        ? nextExerciseTypes.map((exercise) => ({
            ...exercise,
            showTrend:
              exercise.kind === 'distanceTime' && exercise.showTrend === true,
          }))
        : defaultExerciseTypes

    syncExerciseTypes(normalizedExerciseTypes)
    window.localStorage.setItem(
      exerciseSettingsStorageKey,
      JSON.stringify(normalizedExerciseTypes),
    )
    setConfiguredExerciseTypes(normalizedExerciseTypes)
    void persistTrainingSettings(
      userPreferences,
      normalizedExerciseTypes,
      goalSettings,
    ).catch(() => undefined)
  }, [goalSettings, persistTrainingSettings, userPreferences])

  const {
    importPreview,
    importPreviewCounts,
    importRowsToWrite,
    setImportPreview,
    exportEntries,
    importEntries,
    updateImportPreviewExerciseKind,
    confirmImport,
  } = useImportExport({
    entries,
    saveEntries,
    setSaveStatus,
    saveExerciseTypes,
  })

  const closeImport = useCallback(() => setImportPreview(null), [setImportPreview])
  const closeAdmin = useCallback(() => setAdminOpen(false), [])

  const saveApiBaseUrl = useCallback((
    nextApiBaseUrl: string,
    options: { checkSession?: boolean } = {},
  ) => {
    const normalizedApiBaseUrl = normalizeApiBaseUrl(nextApiBaseUrl)

    if (normalizedApiBaseUrl === apiBaseUrl) {
      return normalizedApiBaseUrl
    }

    if (normalizedApiBaseUrl) {
      window.localStorage.setItem(apiBaseUrlStorageKey, normalizedApiBaseUrl)
    } else {
      window.localStorage.removeItem(apiBaseUrlStorageKey)
    }

    settingsLoadAttemptedRef.current = false
    logDateDefaultsAppliedRef.current = false
    skipNextSessionLoadRef.current = options.checkSession === false
    setSettingsReady(false)
    setAuthError('')
    if (options.checkSession !== false) {
      setAuthStatus('checking')
    }
    setApiBaseUrl(normalizedApiBaseUrl)
    return normalizedApiBaseUrl
  }, [apiBaseUrl])
  const closeGraph = useCallback(() => setGraphOpen(false), [])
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
    graphModalRef,
    graphCloseButtonRef,
    openAdmin,
    openGraph,
    openEdit,
    openDelete,
    closeEdit,
    closeDelete,
  } = useModals({
    adminOpen,
    closeAdmin,
    graphOpen,
    closeGraph,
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
    if (skipNextSessionLoadRef.current) {
      skipNextSessionLoadRef.current = false
      return
    }

    const loadSession = async () => {
      try {
        const response = await fetchApi(authSessionApiPath, apiBaseUrl)

        if (!response.ok) {
          throw new Error('Unable to check session.')
        }

        const session = (await response.json()) as {
          enabled?: boolean
          authenticated?: boolean
          csrfToken?: string
        }

        setCsrfToken(apiBaseUrl, session.csrfToken ?? '')
        setAuthEnabled(session.enabled === true)
        setAuthStatus(
          session.authenticated === true ? 'authenticated' : 'unauthenticated',
        )
      } catch {
        setAuthEnabled(true)
        setAuthStatus('unauthenticated')
        setAuthError('Could not check login status.')
      }
    }

    void loadSession()
  }, [apiBaseUrl])

  const login = async (password: string, nextApiBaseUrl = apiBaseUrl) => {
    setAuthError('')

    try {
      const response = await fetchApi(authLoginApiPath, nextApiBaseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })

      if (!response.ok) {
        setAuthError(
          response.status === 429
            ? 'Too many login attempts. Try again later.'
            : response.status === 426
              ? 'Login requires an HTTPS API address.'
            : response.status === 503
              ? 'Login is unavailable because server authentication is not configured.'
              : 'Incorrect password.',
        )
        setAuthStatus('unauthenticated')
        return
      }

      const session = (await response.json()) as { csrfToken?: string }
      setCsrfToken(nextApiBaseUrl, session.csrfToken ?? '')
      setAuthStatus('authenticated')
    } catch {
      setAuthError('Could not reach the configured API address.')
      setAuthStatus('unauthenticated')
    }
  }

  const logout = async () => {
    await fetchApi(authLogoutApiPath, apiBaseUrl, { method: 'POST' }).catch(
      () => undefined,
    )
    setCsrfToken(apiBaseUrl, '')
    setAuthStatus('unauthenticated')
    setAuthError('')
  }

  useEffect(() => {
    if (!authenticated || settingsLoadAttemptedRef.current) {
      return
    }

    settingsLoadAttemptedRef.current = true

    const loadSettings = async () => {
      try {
        const response = await fetchApi(settingsApiPath, apiBaseUrl)

        if (response.status === 401) {
          handleUnauthorized()
          return
        }

        if (response.status === 404) {
          await persistTrainingSettings(
            userPreferences,
            configuredExerciseTypes,
            goalSettings,
          )
          return
        }

        if (!response.ok) {
          return
        }

        const settingsFile = validateTrainingSettingsFile(
          await response.json(),
          getDefaultUserPreferences(),
        )

        applyTrainingSettings(
          settingsFile.userPreferences,
          settingsFile.exerciseTypes,
          settingsFile.goalSettings,
        )
      } catch {
        // Keep localStorage/default settings when file-backed settings are absent.
      } finally {
        setSettingsReady(true)
      }
    }

    void loadSettings()
  }, [
    applyTrainingSettings,
    apiBaseUrl,
    authenticated,
    configuredExerciseTypes,
    goalSettings,
    handleUnauthorized,
    persistTrainingSettings,
    userPreferences,
  ])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.localStorage.setItem(themeStorageKey, theme)
  }, [theme])

  useEffect(() => {
    if (!settingsReady || !entriesReady || logDateDefaultsAppliedRef.current) {
      return
    }

    const firstEntryDate = getFirstEntryDate(entries)

    if (!firstEntryDate) {
      logDateDefaultsAppliedRef.current = true
      return
    }

    logDateDefaultsAppliedRef.current = true

    const defaultLogDateTimeout = window.setTimeout(() => {
      if (!logStartDate && firstEntryDate) {
        setLogStartDate(firstEntryDate)
      }

      if (!logStartDate && firstEntryDate) {
        setUserPreferences((current) => ({
          ...current,
          logStartDate: current.logStartDate || firstEntryDate,
        }))
      }
    }, 0)

    return () => window.clearTimeout(defaultLogDateTimeout)
  }, [entries, entriesReady, logStartDate, settingsReady])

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
  const defaultLogStartDate = useMemo(() => getFirstEntryDate(entries), [entries])
  const defaultLogEndDate = today()

  const visibleLogEntries = useMemo(
    () => {
      const normalizedLogSearch = logSearch.trim().toLowerCase()
      const selectedFilterExercise = configuredExerciseTypes.find(
        (exercise) => exercise.key === logExerciseFilter,
      )
      const dateFilteredEntries = sortedEntries.filter(
        (entry) =>
          (!logStartDate || entry.date >= logStartDate) &&
          (!logEndDate || entry.date <= logEndDate),
      )
      const rowFilteredEntries = showOnlyGoalRows
        ? dateFilteredEntries.filter((entry) =>
            selectedFilterExercise
              ? selectedFilterExercise.kind === 'distanceTime'
                ? isGoalPace(
                    getDistanceTimeActivityValue(entry, selectedFilterExercise),
                    goalSettings,
                  )
                : isExerciseGoal(entry, selectedFilterExercise, goalSettings)
              : hasEntryGoalHit(entry, configuredExerciseTypes, goalSettings),
          )
        : dateFilteredEntries
      const searchFilteredEntries = normalizedLogSearch
        ? rowFilteredEntries.filter((entry) =>
            getLogSearchText(entry, configuredExerciseTypes).includes(
              normalizedLogSearch,
            ),
          )
        : rowFilteredEntries

      if (!selectedFilterExercise) {
        return searchFilteredEntries
      }

      return searchFilteredEntries.filter((entry) =>
        selectedFilterExercise.kind === 'distanceTime'
          ? getDistanceTimeActivityValue(entry, selectedFilterExercise) !==
            undefined
          : getExerciseValue(entry, selectedFilterExercise.key) > 0,
      )
    },
    [
      configuredExerciseTypes,
      goalSettings,
      logEndDate,
      logExerciseFilter,
      logSearch,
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

  const trendExerciseOptions = useMemo(
    () =>
      configuredExerciseTypes.filter(
        (exercise) =>
          exercise.kind === 'distanceTime' && exercise.showTrend === true,
      ),
    [configuredExerciseTypes],
  )
  const selectedTrendExercise =
    trendExerciseOptions.find(
      (exercise) => exercise.key === selectedRunningTrendExerciseKey,
    ) ??
    trendExerciseOptions[0] ??
    defaultExerciseTypes[0]
  const filteredDistanceTrendData = useMemo(
    () =>
      buildRunningTrendData({
        entries: visibleLogEntries,
        includeEmptyRunningPeriods: false,
        runningTrendAggregation: 'day',
        runningTrendMetric: 'distance',
        runningTrendRange: 'all',
        trendExercise: selectedTrendExercise,
      }),
    [selectedTrendExercise, visibleLogEntries],
  )
  const filteredPaceTrendData = useMemo(
    () =>
      buildRunningTrendData({
        entries: visibleLogEntries,
        includeEmptyRunningPeriods: false,
        runningTrendAggregation: 'day',
        runningTrendMetric: 'pace',
        runningTrendRange: 'all',
        trendExercise: selectedTrendExercise,
      }),
    [selectedTrendExercise, visibleLogEntries],
  )

  const runningTrendData = useMemo(
    () =>
      buildRunningTrendData({
        entries,
        includeEmptyRunningPeriods,
        runningTrendAggregation,
        runningTrendMetric,
        runningTrendRange,
        trendExercise: selectedTrendExercise,
      }),
    [
      entries,
      includeEmptyRunningPeriods,
      runningTrendAggregation,
      runningTrendMetric,
      runningTrendRange,
      selectedTrendExercise,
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
    () =>
      getPersonalBests(entries, configuredExerciseTypes, personalBestMode).filter(
        (best) => userPreferences.personalBestVisibility[best.key] !== false,
      ),
    [
      configuredExerciseTypes,
      entries,
      personalBestMode,
      userPreferences.personalBestVisibility,
    ],
  )

  const toggleMetric = (metricKey: string) => {
    setVisibleMetricPreferences((current) => {
      const visibleCount = chartMetrics.filter(
        (metric) => current[metric.key] ?? true,
      ).length
      const isVisible = current[metricKey] ?? true

      if (isVisible && visibleCount === 1) {
        return current
      }

      return { ...current, [metricKey]: !isVisible }
    })
    setSelectedStatDate(null)
  }

  const saveTrainingSettings = (
    nextUserPreferences: UserPreferences,
    nextExerciseTypes: ExerciseType[],
    nextGoalSettings: GoalSettings,
  ) => {
    const nextPreferences = {
      ...nextUserPreferences,
      theme,
    }

    applyTrainingSettings(
      nextPreferences,
      nextExerciseTypes,
      nextGoalSettings,
    )
    void persistTrainingSettings(
      nextPreferences,
      nextExerciseTypes,
      nextGoalSettings,
    ).catch(() => undefined)
  }

  const exportSettings = () => {
    const settingsFile = createTrainingSettingsFile({
      userPreferences: {
        ...userPreferences,
        theme,
      },
      exerciseTypes: configuredExerciseTypes,
      goalSettings,
    })
    const backup = new Blob(
      [`${JSON.stringify(settingsFile, null, 2)}\n`],
      {
        type: 'application/json',
      },
    )
    const backupUrl = URL.createObjectURL(backup)
    const downloadLink = document.createElement('a')

    downloadLink.href = backupUrl
    downloadLink.download = `training-settings-${today().replaceAll('-', '')}.json`
    downloadLink.click()
    URL.revokeObjectURL(backupUrl)
  }

  const importSettings = async (
    file: File,
  ): Promise<TrainingSettingsFile | null> => {
    setSaveStatus({
      type: 'saving',
      message: 'Importing settings...',
    })

    try {
      if (file.size > maxSettingsFileBytes) {
        throw new Error('Settings file must be 256 KiB or smaller.')
      }

      const settingsFile = validateTrainingSettingsFile(
        JSON.parse(await file.text()) as unknown,
        getDefaultUserPreferences(),
      )

      await persistTrainingSettings(
        settingsFile.userPreferences,
        settingsFile.exerciseTypes,
        settingsFile.goalSettings,
      )
      applyTrainingSettings(
        settingsFile.userPreferences,
        settingsFile.exerciseTypes,
        settingsFile.goalSettings,
      )
      setSaveStatus({
        type: 'saved',
        message: 'Imported settings to data/settings.json.',
      })

      return settingsFile
    } catch (importError) {
      setSaveStatus({
        type: 'error',
        message:
          importError instanceof Error
            ? importError.message
            : 'Could not import this settings file.',
      })

      return null
    }
  }

  const updateTheme = (nextTheme: Theme) => {
    const nextUserPreferences = {
      ...userPreferences,
      theme: nextTheme,
    }

    setTheme(nextTheme)
    setUserPreferences(nextUserPreferences)
    window.localStorage.setItem(themeStorageKey, nextTheme)
    window.localStorage.setItem(
      userPreferencesStorageKey,
      JSON.stringify(nextUserPreferences),
    )
    void persistTrainingSettings(
      nextUserPreferences,
      configuredExerciseTypes,
      goalSettings,
    ).catch(() => undefined)
  }

  const restoreBackup = async (fileName: string) => {
    setSaveStatus({
      type: 'saving',
      message: 'Creating backup and restoring selected backup...',
    })

    try {
      const response = await fetchApi(backupsApiPath, apiBaseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName }),
      })

      if (response.status === 401) {
        handleUnauthorized()
        return
      }

      if (!response.ok) {
        throw new Error('Unable to restore backup.')
      }

      const restoredEntries = validateTrainingLogFile(await response.json())

      if (typeof restoredEntries === 'string') {
        throw new Error(restoredEntries)
      }

      replaceEntries(restoredEntries)
      setSaveStatus({
        type: 'saved',
        message: 'Restored backup to data/training-log.json.',
      })
    } catch {
      setSaveStatus({
        type: 'error',
        message: 'Could not restore the selected backup.',
      })
    }
  }

  const downloadBackup = async (fileName: string) => {
    setSaveStatus({
      type: 'saving',
      message: 'Downloading backup...',
    })

    try {
      const response = await fetchApi(
        `${backupsApiPath}?fileName=${encodeURIComponent(fileName)}`,
        apiBaseUrl,
      )

      if (response.status === 401) {
        handleUnauthorized()
        return
      }

      if (!response.ok) {
        throw new Error('Unable to download backup.')
      }

      const backupBlob = await response.blob()
      const backupUrl = URL.createObjectURL(backupBlob)
      const downloadLink = document.createElement('a')

      downloadLink.href = backupUrl
      downloadLink.download = fileName
      downloadLink.click()
      URL.revokeObjectURL(backupUrl)
      setSaveStatus({
        type: 'saved',
        message: 'Downloaded backup.',
      })
    } catch {
      setSaveStatus({
        type: 'error',
        message: 'Could not download the selected backup.',
      })
    }
  }

  const createManualBackup = async (): Promise<TrainingLogBackup[] | null> => {
    setSaveStatus({
      type: 'saving',
      message: 'Creating backup...',
    })

    try {
      const response = await fetchApi(backupsApiPath, apiBaseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })

      if (response.status === 401) {
        handleUnauthorized()
        return null
      }

      if (!response.ok) {
        throw new Error('Unable to create backup.')
      }

      const backups = (await response.json()) as TrainingLogBackup[]

      setSaveStatus({
        type: 'saved',
        message: 'Created backup in data/backups/.',
      })

      return backups
    } catch {
      setSaveStatus({
        type: 'error',
        message: 'Could not create backup.',
      })

      return null
    }
  }

  const deleteBackup = async (
    fileName: string,
  ): Promise<TrainingLogBackup[] | null> => {
    setSaveStatus({
      type: 'saving',
      message: 'Deleting backup...',
    })

    try {
      const response = await fetchApi(backupsApiPath, apiBaseUrl, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName }),
      })

      if (response.status === 401) {
        handleUnauthorized()
        return null
      }

      if (!response.ok) {
        throw new Error('Unable to delete backup.')
      }

      const backups = (await response.json()) as TrainingLogBackup[]

      setSaveStatus({
        type: 'saved',
        message: 'Deleted backup.',
      })

      return backups
    } catch {
      setSaveStatus({
        type: 'error',
        message: 'Could not delete backup.',
      })

      return null
    }
  }

  const clearAllEntries = () => {
    void saveEntries([], {
      backupReason: 'clear',
    })
  }

  const startAdmin = (initialTab: AdminSettingsTab = 'preferences') => {
    openAdmin()
    setAdminInitialTab(initialTab)
    setAdminOpen(true)
  }

  const startFilteredGraph = () => {
    openGraph()
    setGraphOpen(true)
  }

  const updateLogStartDate = (date: string) => {
    logDateDefaultsAppliedRef.current = true
    setLogStartDate(date)
  }

  const updateLogEndDate = (date: string) => {
    logDateDefaultsAppliedRef.current = true
    setLogEndDate(date)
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

  if (authStatus === 'checking') {
    return (
      <main className="login-shell">
        <section className="login-card" aria-label="Loading">
          <h1>Training Log</h1>
          <p>Checking login status...</p>
        </section>
      </main>
    )
  }

  if (!authenticated) {
    return (
      <LoginScreen
        apiBaseUrl={apiBaseUrl}
        error={authError}
        login={login}
        saveApiBaseUrl={saveApiBaseUrl}
      />
    )
  }

  return (
    <main className="app-shell">
      <AppHeader
        entryCount={entries.length}
        theme={theme}
        authEnabled={authEnabled}
        importInputRef={importInputRef}
        importEntries={importEntries}
        setTheme={updateTheme}
        logout={logout}
        openAdmin={() => startAdmin()}
      />

      <EntryForm
        form={form}
        error={error}
        loadError={loadError}
        handleSubmit={handleSubmit}
        updateForm={updateForm}
        updateFormExercise={updateFormExercise}
      />

      <div className="summary-lower-layout">
        <SummaryPanels
          personalBests={personalBests}
          personalBestMode={personalBestMode}
          exerciseTypes={configuredExerciseTypes}
          periodTotals={periodTotals}
          totalsVisibility={userPreferences.totalsVisibility}
          focusSiblingControl={focusSiblingControl}
          setPersonalBestMode={setPersonalBestMode}
          scrollToLogDate={scrollToLogDate}
        />

        <div className="summary-chart">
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
        </div>
      </div>

      {trendExerciseOptions.length > 0 && (
        <RunningTrendSection
          runningTrend={runningTrend}
          runningTrendTargets={runningTrendTargets}
          selectedRunningTrendPoint={selectedRunningTrendPoint}
          runningTrendMetric={runningTrendMetric}
          runningTrendExerciseLabel={selectedTrendExercise.label}
          runningTrendExerciseOptions={trendExerciseOptions}
          selectedRunningTrendExerciseKey={selectedTrendExercise.key}
          runningTrendAggregation={runningTrendAggregation}
          runningTrendRange={runningTrendRange}
          chartAggregations={chartAggregations}
          includeEmptyRunningPeriods={includeEmptyRunningPeriods}
          showRunningMovingAverage={showRunningMovingAverage}
          hasRunningTrendData={hasRunningTrendData}
          hasRunningTrendMetricData={hasRunningTrendMetricData}
          focusSiblingControl={focusSiblingControl}
          setSelectedRunningTrendDate={setSelectedRunningTrendDate}
          setSelectedRunningTrendExerciseKey={setSelectedRunningTrendExerciseKey}
          setRunningTrendMetric={setRunningTrendMetric}
          setRunningTrendAggregation={setRunningTrendAggregation}
          setRunningTrendRange={setRunningTrendRange}
          setIncludeEmptyRunningPeriods={setIncludeEmptyRunningPeriods}
          setShowRunningMovingAverage={setShowRunningMovingAverage}
        />
      )}

      <LogSection
        entries={visibleLogEntries}
        totalEntryCount={sortedEntries.length}
        showOnlyGoalRows={showOnlyGoalRows}
        goalSettings={goalSettings}
        logStartDate={logStartDate}
        logEndDate={logEndDate}
        defaultLogStartDate={defaultLogStartDate}
        defaultLogEndDate={defaultLogEndDate}
        logSearch={logSearch}
        logExerciseFilter={logExerciseFilter}
        highlightedLogDate={highlightedLogDate}
        logRowRefs={logRowRefs}
        focusSiblingControl={focusSiblingControl}
        setShowOnlyGoalRows={setShowOnlyGoalRows}
        setLogStartDate={updateLogStartDate}
        setLogEndDate={updateLogEndDate}
        setLogSearch={setLogSearch}
        setLogExerciseFilter={setLogExerciseFilter}
        logVisibility={userPreferences.logVisibility}
        openExerciseSettings={() => startAdmin('exercises')}
        openGoalSettings={() => startAdmin('goals')}
        openFilteredRunningGraph={startFilteredGraph}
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
          userPreferences={userPreferences}
          initialTab={adminInitialTab}
          chartAggregations={chartAggregations}
          chartRanges={chartRanges}
          apiBaseUrl={apiBaseUrl}
          entryCount={entries.length}
          adminModalRef={adminModalRef}
          adminCloseButtonRef={adminCloseButtonRef}
          exportEntries={exportEntries}
          importEntries={importEntries}
          exportSettings={exportSettings}
          importSettings={importSettings}
          restoreBackup={restoreBackup}
          downloadBackup={downloadBackup}
          createManualBackup={createManualBackup}
          deleteBackup={deleteBackup}
          clearAllEntries={clearAllEntries}
          onUnauthorized={handleUnauthorized}
          closeAdmin={closeAdmin}
          saveTrainingSettings={saveTrainingSettings}
        />
      )}

      {graphOpen && (
        <FilteredRunningGraphModal
          runningExerciseLabel={selectedTrendExercise.label}
          runningTrendAggregation="day"
          distanceTrend={filteredDistanceTrendData.runningTrend}
          distanceTargets={filteredDistanceTrendData.runningTrendTargets}
          hasDistanceData={filteredDistanceTrendData.hasRunningTrendMetricData}
          paceTrend={filteredPaceTrendData.runningTrend}
          paceTargets={filteredPaceTrendData.runningTrendTargets}
          hasPaceData={filteredPaceTrendData.hasRunningTrendMetricData}
          filteredEntryCount={visibleLogEntries.length}
          graphModalRef={graphModalRef}
          graphCloseButtonRef={graphCloseButtonRef}
          focusSiblingControl={focusSiblingControl}
          closeGraph={closeGraph}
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
          updateImportPreviewExerciseKind={updateImportPreviewExerciseKind}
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
