import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import './App.css'

type TrainingEntry = {
  id: string
  date: string
  running?: {
    distanceKm: number
    time?: string
  }
  exercises?: Record<string, number>
  notes?: string
}

type TrainingForm = {
  date: string
  runningDistance: string
  runningTime: string
  exercises: Record<string, string>
  notes: string
}

type ExerciseType = {
  key: string
  label: string
  className: string
}

type ChartMetric = {
  key: string
  label: string
  unit: string
  className: string
  type: 'distance' | 'exercise'
}

type DailyStat = {
  date: string
  distance: number
  runTimeSeconds: number
  exercises: Record<string, number>
}

type ChartStat = DailyStat & {
  label: string
  tooltipTitle: string
}

type PeriodTotals = {
  distance: number
  runTimeSeconds: number
  exercises: Record<string, number>
}

type PersonalBest = {
  label: string
  value: string
  date: string
}

type RunningTrendPoint = {
  date: string
  label: string
  distance: number
  paceSeconds: number | null
  x: number
  distanceY: number
  paceY: number | null
}

type Theme = 'light' | 'dark'
type ChartRange = 7 | 30 | 90
type ChartAggregation = 'day' | 'week' | 'month'
type RunningTrendMetric = 'distance' | 'pace'
type SaveStatus = {
  type: 'saving' | 'saved' | 'error'
  message: string
} | null

const entriesApiPath = '/api/entries'
const themeStorageKey = 'training-log:theme'
const chartRanges: ChartRange[] = [7, 30, 90]
const chartAggregations: Array<{ label: string; value: ChartAggregation }> = [
  { label: 'Day', value: 'day' },
  { label: 'Week', value: 'week' },
  { label: 'Month', value: 'month' },
]

const exerciseTypes: ExerciseType[] = [
  { key: 'pushUps', label: 'Push-ups', className: 'pushups' },
  { key: 'crunches', label: 'Crunches', className: 'crunches' },
  { key: 'pullUps', label: 'Pull-ups', className: 'pullups' },
]

const chartMetrics: ChartMetric[] = [
  {
    key: 'distance',
    label: 'Distance',
    unit: 'km',
    className: 'distance',
    type: 'distance',
  },
  ...exerciseTypes.map((exercise) => ({
    key: exercise.key,
    label: exercise.label,
    unit: '',
    className: exercise.className,
    type: 'exercise' as const,
  })),
]

const today = () => {
  const now = new Date()
  const offsetDate = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
  return offsetDate.toISOString().slice(0, 10)
}

const dateKeyFromDate = (date: Date) => {
  const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return offsetDate.toISOString().slice(0, 10)
}

const defaultForm = (): TrainingForm => ({
  date: today(),
  runningDistance: '',
  runningTime: '',
  exercises: Object.fromEntries(
    exerciseTypes.map((exercise) => [exercise.key, '']),
  ),
  notes: '',
})

const parseDurationSeconds = (time: string) => {
  const parts = time.split(':').map(Number)
  const isValid =
    parts.length >= 2 &&
    parts.length <= 3 &&
    parts.every((part) => Number.isInteger(part) && part >= 0) &&
    parts.slice(1).every((part) => part < 60)

  if (!isValid) {
    return null
  }

  return parts.reduce((total, part) => total * 60 + part, 0)
}

const formatDurationSeconds = (seconds: number) => {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainingSeconds = seconds % 60

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(
      remainingSeconds,
    ).padStart(2, '0')}`
  }

  return `${minutes}:${String(remainingSeconds).padStart(2, '0')}`
}

const formatPace = (distanceKm: number, time: string) => {
  const seconds = parseDurationSeconds(time)

  if (seconds === null || distanceKm <= 0) {
    return ''
  }

  return `${formatDurationSeconds(Math.round(seconds / distanceKm))} /km`
}

const formatPaceSeconds = (seconds: number) =>
  `${formatDurationSeconds(Math.round(seconds))} /km`

const sumDistance = (currentDistance: number, nextDistance: number) =>
  Math.round((currentDistance + nextDistance) * 100) / 100

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const getEntryExercises = (entry: TrainingEntry) => {
  return { ...(entry.exercises ?? {}) }
}

const isValidDateKey = (date: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false
  }

  return dateKeyFromDate(parseEntryDate(date)) === date
}

const normalizeHeader = (header: string) =>
  header.toLowerCase().replace(/[^a-z0-9]/g, '')

const parseImportedDate = (value: string) => {
  const trimmedValue = value.trim()
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmedValue)
  const dottedMatch = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(trimmedValue)

  if (isoMatch) {
    return isValidDateKey(trimmedValue) ? trimmedValue : null
  }

  if (!dottedMatch) {
    return null
  }

  const [, day, month, year] = dottedMatch
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`

  return isValidDateKey(date) ? date : null
}

const parseCsvNumber = (value: string) => {
  const normalizedValue = value.trim().replace(',', '.')

  if (!normalizedValue) {
    return null
  }

  const parsedValue = Number(normalizedValue)

  return Number.isFinite(parsedValue) ? parsedValue : null
}

const parseCsvRows = (csvText: string) => {
  const delimiter = csvText.split('\n')[0]?.includes(';') ? ';' : ','
  const rows: string[][] = []
  let currentCell = ''
  let currentRow: string[] = []
  let isQuoted = false

  for (let index = 0; index < csvText.length; index += 1) {
    const character = csvText[index]
    const nextCharacter = csvText[index + 1]

    if (character === '"' && isQuoted && nextCharacter === '"') {
      currentCell += '"'
      index += 1
      continue
    }

    if (character === '"') {
      isQuoted = !isQuoted
      continue
    }

    if (character === delimiter && !isQuoted) {
      currentRow.push(currentCell.trim())
      currentCell = ''
      continue
    }

    if ((character === '\n' || character === '\r') && !isQuoted) {
      if (character === '\r' && nextCharacter === '\n') {
        index += 1
      }

      currentRow.push(currentCell.trim())
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow)
      }
      currentCell = ''
      currentRow = []
      continue
    }

    currentCell += character
  }

  currentRow.push(currentCell.trim())
  if (currentRow.some((cell) => cell !== '')) {
    rows.push(currentRow)
  }

  return rows
}

const parseCsvEntries = (csvText: string): TrainingEntry[] => {
  const [headers, ...rows] = parseCsvRows(csvText)

  if (!headers || rows.length === 0) {
    throw new Error('CSV file must include a header row and at least one entry.')
  }

  const headerIndexes = new Map(
    headers.map((header, index) => [normalizeHeader(header), index]),
  )
  const getColumnIndex = (candidates: string[]) =>
    candidates
      .map((candidate) => headerIndexes.get(normalizeHeader(candidate)))
      .find((index) => index !== undefined)

  const dateIndex = getColumnIndex(['date']) ?? 0
  const distanceIndex = getColumnIndex(['run km', 'run distance', 'distance'])
  const timeIndex = getColumnIndex(['time', 'run time'])
  const notesIndex = getColumnIndex(['notes', 'note'])

  return rows.flatMap((row, index) => {
    const entryLabel = `CSV row ${index + 2}`
    const date = parseImportedDate(row[dateIndex] ?? '')

    if (!date) {
      throw new Error(`${entryLabel} needs a date like 2.01.2025 or 2025-01-02.`)
    }

    const importedEntry: TrainingEntry = {
      id: crypto.randomUUID(),
      date,
    }
    const distance =
      distanceIndex !== undefined ? parseCsvNumber(row[distanceIndex] ?? '') : null
    const time = timeIndex !== undefined ? (row[timeIndex] ?? '').trim() : ''

    if (distance !== null || time) {
      if (distance === null || distance <= 0) {
        throw new Error(`${entryLabel} running distance must be a positive number.`)
      }

      if (time && parseDurationSeconds(time) === null) {
        throw new Error(`${entryLabel} running time must use mm:ss or h:mm:ss.`)
      }

      importedEntry.running = {
        distanceKm: distance,
        ...(time ? { time } : {}),
      }
    }

    const exercises = Object.fromEntries(
      exerciseTypes.flatMap((exercise) => {
        const exerciseIndex = getColumnIndex([exercise.label, exercise.key])
        const count =
          exerciseIndex !== undefined ? parseCsvNumber(row[exerciseIndex] ?? '') : null

        if (count === null) {
          return []
        }

        if (count < 0 || !Number.isInteger(count)) {
          throw new Error(`${entryLabel} ${exercise.label} must be a whole number.`)
        }

        return [[exercise.key, count]]
      }),
    )

    if (Object.keys(exercises).length > 0) {
      importedEntry.exercises = exercises
    }

    const notes = notesIndex !== undefined ? (row[notesIndex] ?? '').trim() : ''
    if (notes) {
      importedEntry.notes = notes
    }

    if (!importedEntry.running && !importedEntry.exercises && !importedEntry.notes) {
      return []
    }

    return [importedEntry]
  })
}

const validateImportedEntries = (value: unknown): TrainingEntry[] | string => {
  if (!Array.isArray(value)) {
    return 'Import file must contain a JSON array of entries.'
  }

  return value.map((entry, index) => {
    const entryLabel = `Entry ${index + 1}`

    if (!isRecord(entry)) {
      throw new Error(`${entryLabel} must be an object.`)
    }

    if (typeof entry.id !== 'string' || entry.id.trim() === '') {
      throw new Error(`${entryLabel} needs a non-empty id.`)
    }

    if (typeof entry.date !== 'string' || !isValidDateKey(entry.date)) {
      throw new Error(`${entryLabel} needs a date in YYYY-MM-DD format.`)
    }

    const importedEntry: TrainingEntry = {
      id: entry.id,
      date: entry.date,
    }

    if (entry.notes !== undefined) {
      if (typeof entry.notes !== 'string') {
        throw new Error(`${entryLabel} notes must be text.`)
      }

      if (entry.notes.trim()) {
        importedEntry.notes = entry.notes.trim()
      }
    }

    if (entry.running !== undefined) {
      if (!isRecord(entry.running)) {
        throw new Error(`${entryLabel} running data must be an object.`)
      }

      if (
        typeof entry.running.distanceKm !== 'number' ||
        !Number.isFinite(entry.running.distanceKm) ||
        entry.running.distanceKm <= 0
      ) {
        throw new Error(`${entryLabel} running distance must be a positive number.`)
      }

      if (
        entry.running.time !== undefined &&
        (typeof entry.running.time !== 'string' ||
          parseDurationSeconds(entry.running.time) === null)
      ) {
        throw new Error(`${entryLabel} running time must use mm:ss or h:mm:ss.`)
      }

      importedEntry.running = {
        distanceKm: entry.running.distanceKm,
        ...(entry.running.time ? { time: entry.running.time } : {}),
      }
    }

    if (entry.exercises !== undefined) {
      if (!isRecord(entry.exercises)) {
        throw new Error(`${entryLabel} exercises must be an object.`)
      }

      const exercises: Record<string, number> = {}

      Object.entries(entry.exercises).forEach(([exerciseKey, value]) => {
        if (
          typeof value !== 'number' ||
          !Number.isFinite(value) ||
          value < 0 ||
          !Number.isInteger(value)
        ) {
          throw new Error(
            `${entryLabel} exercise "${exerciseKey}" must be a whole number.`,
          )
        }

        exercises[exerciseKey] = value
      })

      if (Object.keys(exercises).length > 0) {
        importedEntry.exercises = exercises
      }
    }

    if (!importedEntry.running && !importedEntry.exercises && !importedEntry.notes) {
      throw new Error(`${entryLabel} needs running data, exercise counts, or notes.`)
    }

    return importedEntry
  })
}

const normalizeEntry = (entry: TrainingEntry): TrainingEntry => {
  const exercises = getEntryExercises(entry)
  const normalizedEntry: TrainingEntry = {
    id: entry.id,
    date: entry.date,
  }

  if (entry.running) {
    normalizedEntry.running = { ...entry.running }
  }

  if (Object.keys(exercises).length > 0) {
    normalizedEntry.exercises = exercises
  }

  if (entry.notes?.trim()) {
    normalizedEntry.notes = entry.notes.trim()
  }

  return normalizedEntry
}

const summarizeEntries = (sourceEntries: TrainingEntry[]) => {
  const entriesByDate = new Map<string, TrainingEntry>()

  sourceEntries.map(normalizeEntry).forEach((entry) => {
    const current = entriesByDate.get(entry.date)

    if (!current) {
      entriesByDate.set(entry.date, normalizeEntry(entry))
      return
    }

    if (entry.running) {
      if (current.running) {
        const currentSeconds = current.running.time
          ? parseDurationSeconds(current.running.time)
          : null
        const entrySeconds = entry.running.time
          ? parseDurationSeconds(entry.running.time)
          : null
        const summarizedTime =
          currentSeconds !== null && entrySeconds !== null
            ? formatDurationSeconds(currentSeconds + entrySeconds)
            : (current.running.time ?? entry.running.time)

        current.running = {
          distanceKm: sumDistance(
            current.running.distanceKm,
            entry.running.distanceKm,
          ),
          ...(summarizedTime ? { time: summarizedTime } : {}),
        }
      } else {
        current.running = { ...entry.running }
      }
    }

    Object.entries(getEntryExercises(entry)).forEach(([exerciseKey, value]) => {
      current.exercises = {
        ...(current.exercises ?? {}),
        [exerciseKey]: (current.exercises?.[exerciseKey] ?? 0) + value,
      }
    })

    if (entry.notes) {
      current.notes = current.notes
        ? `${current.notes}\n${entry.notes}`
        : entry.notes
    }
  })

  return Array.from(entriesByDate.values())
}

const parseEntryDate = (date: string) => new Date(`${date}T00:00:00`)

const formatWeekday = (date: string) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(
    parseEntryDate(date),
  )

const formatDate = (date: string) => {
  const parsedDate = parseEntryDate(date)
  const day = String(parsedDate.getDate()).padStart(2, '0')
  const month = String(parsedDate.getMonth() + 1).padStart(2, '0')
  return `${day}.${month}.${parsedDate.getFullYear()}`
}

const formatBackupDate = () => today().replaceAll('-', '')

const formatStatValue = (value: number, unit: string) =>
  `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`

const formatChartBarValue = (value: number, unit: string) =>
  unit
    ? value.toLocaleString(undefined, { maximumFractionDigits: 1 })
    : Math.round(value).toLocaleString()

const emptyExerciseTotals = () =>
  Object.fromEntries(exerciseTypes.map((exercise) => [exercise.key, 0]))

const emptyTotals = (): PeriodTotals => ({
  distance: 0,
  runTimeSeconds: 0,
  exercises: emptyExerciseTotals(),
})

const getExerciseValue = (
  source: { exercises?: Record<string, number> },
  exerciseKey: string,
) => source.exercises?.[exerciseKey] ?? 0

const getMetricValue = (stat: DailyStat, metric: ChartMetric) =>
  metric.type === 'distance' ? stat.distance : getExerciseValue(stat, metric.key)

const buildLinePath = (
  points: RunningTrendPoint[],
  getY: (point: RunningTrendPoint) => number | null,
) =>
  points
    .reduce<string[]>((commands, point) => {
      const y = getY(point)

      if (y === null) {
        return commands
      }

      commands.push(`${commands.length === 0 ? 'M' : 'L'} ${point.x} ${y}`)
      return commands
    }, [])
    .join(' ')

const getWeekStart = (date: Date) => {
  const weekStart = new Date(date)
  const day = weekStart.getDay()
  const daysSinceMonday = day === 0 ? 6 : day - 1
  weekStart.setDate(weekStart.getDate() - daysSinceMonday)
  weekStart.setHours(0, 0, 0, 0)
  return weekStart
}

const getMonthStart = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), 1)

const getMonthLabel = (date: Date) =>
  new Intl.DateTimeFormat(undefined, {
    month: 'short',
    year: 'numeric',
  }).format(date)

const emptyChartStat = (
  date: string,
  label: string,
  tooltipTitle: string,
): ChartStat => ({
  date,
  label,
  tooltipTitle,
  distance: 0,
  runTimeSeconds: 0,
  exercises: emptyExerciseTotals(),
})

const addStatValues = (target: ChartStat, source: DailyStat) => {
  target.distance = sumDistance(target.distance, source.distance)
  target.runTimeSeconds += source.runTimeSeconds
  exerciseTypes.forEach((exercise) => {
    target.exercises[exercise.key] =
      getExerciseValue(target, exercise.key) + getExerciseValue(source, exercise.key)
  })
}

const aggregateChartStats = (
  sourceStats: DailyStat[],
  aggregation: ChartAggregation,
) => {
  if (aggregation === 'day') {
    return sourceStats.map((stat) => ({
      ...stat,
      label: formatDate(stat.date).slice(0, 5),
      tooltipTitle: formatDate(stat.date),
    }))
  }

  const statsByPeriod = new Map<string, ChartStat>()

  sourceStats.forEach((stat) => {
    const statDate = parseEntryDate(stat.date)
    const periodStart =
      aggregation === 'week' ? getWeekStart(statDate) : getMonthStart(statDate)
    const periodKey = dateKeyFromDate(periodStart)
    const label =
      aggregation === 'week'
        ? formatDate(periodKey).slice(0, 5)
        : getMonthLabel(periodStart)
    const tooltipTitle =
      aggregation === 'week'
        ? `Week of ${formatDate(periodKey)}`
        : getMonthLabel(periodStart)
    const current =
      statsByPeriod.get(periodKey) ??
      emptyChartStat(periodKey, label, tooltipTitle)

    addStatValues(current, stat)
    statsByPeriod.set(periodKey, current)
  })

  return Array.from(statsByPeriod.values())
}

const getTotalsSince = (sourceEntries: TrainingEntry[], startDate: Date) =>
  sourceEntries.reduce((totals, entry) => {
    if (parseEntryDate(entry.date) < startDate) {
      return totals
    }

    totals.distance += entry.running?.distanceKm ?? 0
    totals.runTimeSeconds += entry.running?.time
      ? (parseDurationSeconds(entry.running.time) ?? 0)
      : 0
    exerciseTypes.forEach((exercise) => {
      totals.exercises[exercise.key] =
        getExerciseValue(totals, exercise.key) +
        getExerciseValue(entry, exercise.key)
    })

    return totals
  }, emptyTotals())

const getPersonalBests = (sourceEntries: TrainingEntry[]) => {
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

  const exerciseBests = exerciseTypes.map((exercise) => {
    const bestEntry = dailyEntries.reduce<TrainingEntry | null>(
      (currentBest, entry) =>
        getExerciseValue(entry, exercise.key) >
        (currentBest ? getExerciseValue(currentBest, exercise.key) : 0)
          ? entry
          : currentBest,
      null,
    )

    return {
      label: exercise.label,
      value:
        bestEntry && getExerciseValue(bestEntry, exercise.key) > 0
          ? getExerciseValue(bestEntry, exercise.key).toLocaleString()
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
  const storedTheme = window.localStorage.getItem(themeStorageKey)

  if (storedTheme === 'light' || storedTheme === 'dark') {
    return storedTheme
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

const getFocusableElements = (container: HTMLElement) =>
  Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter(
    (element) =>
      !element.hasAttribute('disabled') &&
      element.getAttribute('aria-hidden') !== 'true',
  )

function App() {
  const [entries, setEntries] = useState<TrainingEntry[]>([])
  const [theme, setTheme] = useState<Theme>(getPreferredTheme)
  const [form, setForm] = useState<TrainingForm>(defaultForm)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<TrainingForm>(defaultForm)
  const [editError, setEditError] = useState('')
  const [deleteEntryId, setDeleteEntryId] = useState<string | null>(null)
  const [deletedEntry, setDeletedEntry] = useState<TrainingEntry | null>(null)
  const [selectedStatDate, setSelectedStatDate] = useState<string | null>(null)
  const [runningTrendMetric, setRunningTrendMetric] =
    useState<RunningTrendMetric>('distance')
  const [runningTrendAggregation, setRunningTrendAggregation] =
    useState<ChartAggregation>('week')
  const [chartRange, setChartRange] = useState<ChartRange>(30)
  const [chartAggregation, setChartAggregation] =
    useState<ChartAggregation>('day')
  const [visibleMetrics, setVisibleMetrics] = useState<Record<string, boolean>>(
    Object.fromEntries(chartMetrics.map((metric) => [metric.key, true])),
  )
  const editModalRef = useRef<HTMLElement | null>(null)
  const editDateInputRef = useRef<HTMLInputElement | null>(null)
  const deleteModalRef = useRef<HTMLElement | null>(null)
  const deleteCancelButtonRef = useRef<HTMLButtonElement | null>(null)
  const modalOpenerRef = useRef<HTMLElement | null>(null)
  const undoTimeoutRef = useRef<number | null>(null)
  const saveStatusTimeoutRef = useRef<number | null>(null)
  const importInputRef = useRef<HTMLInputElement | null>(null)
  const logRowRefs = useRef<Record<string, HTMLTableRowElement | null>>({})
  const highlightTimeoutRef = useRef<number | null>(null)
  const [highlightedLogDate, setHighlightedLogDate] = useState<string | null>(null)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.localStorage.setItem(themeStorageKey, theme)
  }, [theme])

  useEffect(() => {
    const loadEntries = async () => {
      try {
        const response = await fetch(entriesApiPath)

        if (!response.ok) {
          throw new Error('Unable to load entries.')
        }

        const storedEntries = (await response.json()) as TrainingEntry[]
        setEntries(summarizeEntries(storedEntries))
        setLoadError('')
      } catch {
        setLoadError('Could not load data/training-log.json.')
      }
    }

    void loadEntries()
  }, [])

  useEffect(() => {
    const activeModal = editingId ? editModalRef.current : deleteModalRef.current

    if (!activeModal) {
      return undefined
    }

    if (editingId) {
      editDateInputRef.current?.focus()
    } else {
      deleteCancelButtonRef.current?.focus()
    }

    const handleModalKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (deleteEntryId) {
          setDeleteEntryId(null)
        } else {
          setEditingId(null)
          setEditError('')
        }
        return
      }

      if (event.key !== 'Tab') {
        return
      }

      const focusableElements = getFocusableElements(activeModal)
      const firstElement = focusableElements[0]
      const lastElement = focusableElements.at(-1)

      if (!firstElement || !lastElement) {
        event.preventDefault()
        activeModal.focus()
        return
      }

      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault()
        lastElement.focus()
      }

      if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault()
        firstElement.focus()
      }
    }

    window.addEventListener('keydown', handleModalKeyDown)
    return () => window.removeEventListener('keydown', handleModalKeyDown)
  }, [deleteEntryId, editingId])

  useEffect(() => {
    if (deleteEntryId || editingId) {
      return
    }

    modalOpenerRef.current?.focus()
    modalOpenerRef.current = null
  }, [deleteEntryId, editingId])

  useEffect(
    () => () => {
      if (undoTimeoutRef.current !== null) {
        window.clearTimeout(undoTimeoutRef.current)
      }

      if (saveStatusTimeoutRef.current !== null) {
        window.clearTimeout(saveStatusTimeoutRef.current)
      }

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

  const dailyChartStats = useMemo<DailyStat[]>(() => {
    const entriesByDate = new Map(entries.map((entry) => [entry.date, entry]))
    const endDate = parseEntryDate(today())

    return Array.from({ length: chartRange }, (_, index) => {
      const date = new Date(endDate)
      date.setDate(endDate.getDate() - (chartRange - 1 - index))
      const dateKey = dateKeyFromDate(date)
      const entry = entriesByDate.get(dateKey)

      return {
        date: dateKey,
        distance: entry?.running?.distanceKm ?? 0,
        runTimeSeconds: entry?.running?.time
          ? (parseDurationSeconds(entry.running.time) ?? 0)
          : 0,
        exercises: Object.fromEntries(
          exerciseTypes.map((exercise) => [
            exercise.key,
            entry ? getExerciseValue(entry, exercise.key) : 0,
          ]),
        ),
      }
    })
  }, [chartRange, entries])

  const chartStats = useMemo(
    () => aggregateChartStats(dailyChartStats, chartAggregation),
    [chartAggregation, dailyChartStats],
  )

  const chartSeries = useMemo(
    () => {
      const distanceMaxValue = Math.max(
        ...chartStats.map((stat) => stat.distance),
        1,
      )
      const repsMaxValue = Math.max(
        ...chartStats.flatMap((stat) =>
          exerciseTypes.map((exercise) => getExerciseValue(stat, exercise.key)),
        ),
        1,
      )

      const visibleChartMetrics = chartMetrics.filter(
        (metric) => visibleMetrics[metric.key],
      )

      return visibleChartMetrics.map((metric) => {
        const maxValue = metric.key === 'distance' ? distanceMaxValue : repsMaxValue
        const total = chartStats.reduce(
          (sum, stat) => sum + getMetricValue(stat, metric),
          0,
        )
        const bars = chartStats.map((stat, index) => {
          const groupWidth = 700 / chartStats.length
          const barWidth = Math.max(2, groupWidth / visibleChartMetrics.length - 1)
          const x =
            50 +
            index * groupWidth +
            visibleChartMetrics.indexOf(metric) * (barWidth + 1)
          const value = getMetricValue(stat, metric)
          const height = (value / maxValue) * 136

          return {
            x,
            y: 176 - height,
            width: barWidth,
            height,
            value,
            date: stat.date,
            tooltipTitle: stat.tooltipTitle,
          }
        })

        return { ...metric, bars, total }
      })
    },
    [chartStats, visibleMetrics],
  )

  const chartDateLabels = useMemo(
    () =>
      chartStats
        .map((stat, index) => ({
          date: stat.date,
          label: stat.label,
          x: 50 + (index * 700) / chartStats.length + 350 / chartStats.length,
          show:
            index === 0 ||
            index === chartStats.length - 1 ||
            index % Math.max(1, Math.ceil(chartStats.length / 6)) === 0,
        }))
        .filter((label) => label.show),
    [chartStats],
  )

  const chartDayTargets = useMemo(
    () =>
      chartStats.map((stat, index) => {
        const groupWidth = 700 / chartStats.length

        return {
          ...stat,
          x: 50 + index * groupWidth,
          centerX: 50 + index * groupWidth + groupWidth / 2,
          width: groupWidth,
        }
      }),
    [chartStats],
  )

  const selectedStat =
    chartDayTargets.find((stat) => stat.date === selectedStatDate) ?? null

  const hasChartData = chartStats.some((stat) =>
    chartMetrics.some(
      (metric) => visibleMetrics[metric.key] && getMetricValue(stat, metric) > 0,
    ),
  )

  const chartScales = useMemo(() => {
    const distanceMaxValue = Math.max(
      ...chartStats.map((stat) => stat.distance),
      1,
    )
    const visibleRepKeys = chartMetrics
      .filter((metric) => metric.type === 'exercise' && visibleMetrics[metric.key])
      .map((metric) => metric.key)
    const repsMaxValue = Math.max(
      ...chartStats.flatMap((stat) =>
        visibleRepKeys.map((metricKey) => getExerciseValue(stat, metricKey)),
      ),
      1,
    )

    return {
      distance: visibleMetrics.distance
        ? [distanceMaxValue, distanceMaxValue / 2, 0]
        : [],
      reps: [repsMaxValue, repsMaxValue / 2, 0],
    }
  }, [chartStats, visibleMetrics])

  const runningTrend = useMemo(() => {
    const runningPeriods = Array.from(
      summarizeEntries(entries)
        .filter((entry) => entry.running)
        .reduce(
          (periods, entry) => {
            const entryDate = parseEntryDate(entry.date)
            const periodDate =
              runningTrendAggregation === 'day'
                ? entryDate
                : runningTrendAggregation === 'week'
                  ? getWeekStart(entryDate)
                  : getMonthStart(entryDate)
            const periodKey = dateKeyFromDate(periodDate)
            const current = periods.get(periodKey) ?? {
              date: periodKey,
              distance: 0,
              timedDistance: 0,
              runTimeSeconds: 0,
            }

            current.distance = sumDistance(
              current.distance,
              entry.running?.distanceKm ?? 0,
            )

            if (entry.running?.time) {
              current.timedDistance = sumDistance(
                current.timedDistance,
                entry.running.distanceKm,
              )
              current.runTimeSeconds += parseDurationSeconds(entry.running.time) ?? 0
            }

            periods.set(periodKey, current)
            return periods
          },
          new Map<
            string,
            {
              date: string
              distance: number
              timedDistance: number
              runTimeSeconds: number
            }
          >(),
        )
        .values(),
    ).sort((a, b) => a.date.localeCompare(b.date))

    const distanceMaxValue = Math.max(
      ...runningPeriods.map((period) => period.distance),
      1,
    )
    const paceValues = runningPeriods
      .map((period) =>
        period.timedDistance > 0
          ? period.runTimeSeconds / period.timedDistance
          : null,
      )
      .filter((value): value is number => value !== null && Number.isFinite(value))
    const totalDistance = runningPeriods.reduce(
      (total, period) => sumDistance(total, period.distance),
      0,
    )
    const totalTimedDistance = runningPeriods.reduce(
      (total, period) => sumDistance(total, period.timedDistance),
      0,
    )
    const totalRunTimeSeconds = runningPeriods.reduce(
      (total, period) => total + period.runTimeSeconds,
      0,
    )
    const paceMaxValue = Math.max(...paceValues, 1)
    const chartLeft = 72
    const chartTop = 34
    const chartWidth = 688
    const chartHeight = 142
    const denominator = Math.max(runningPeriods.length - 1, 1)
    const points = runningPeriods.map<RunningTrendPoint>((period, index) => {
      const distance = period.distance
      const paceSeconds =
        period.timedDistance > 0
          ? period.runTimeSeconds / period.timedDistance
          : null
      const x =
        runningPeriods.length === 1
          ? chartLeft + chartWidth / 2
          : chartLeft + (index / denominator) * chartWidth

      return {
        date: period.date,
        label:
          runningTrendAggregation === 'month'
            ? getMonthLabel(parseEntryDate(period.date))
            : formatDate(period.date),
        distance,
        paceSeconds,
        x,
        distanceY: chartTop + chartHeight - (distance / distanceMaxValue) * chartHeight,
        paceY:
          paceSeconds !== null
            ? chartTop + chartHeight - (paceSeconds / paceMaxValue) * chartHeight
            : null,
      }
    })

    const dateLabels = points.filter(
      (_point, index) =>
        index === 0 ||
        index === points.length - 1 ||
        index % Math.max(1, Math.ceil(points.length / 4)) === 0,
    )
    const previousLabel = dateLabels.at(-2)
    const lastLabel = dateLabels.at(-1)

    if (
      previousLabel &&
      lastLabel &&
      lastLabel !== previousLabel &&
      lastLabel.x - previousLabel.x < 90
    ) {
      dateLabels.splice(-2, 1)
    }

    return {
      points,
      distancePath: buildLinePath(points, (point) => point.distanceY),
      pacePath: buildLinePath(points, (point) => point.paceY),
      distanceScale: [distanceMaxValue, distanceMaxValue / 2, 0],
      paceScale: [paceMaxValue, paceMaxValue / 2, 0],
      dateLabels,
      averageDistance:
        runningPeriods.length > 0 ? totalDistance / runningPeriods.length : 0,
      averagePaceSeconds:
        totalTimedDistance > 0 ? totalRunTimeSeconds / totalTimedDistance : null,
      averageDistanceY:
        chartTop +
        chartHeight -
        ((runningPeriods.length > 0 ? totalDistance / runningPeriods.length : 0) /
          distanceMaxValue) *
          chartHeight,
      averagePaceY:
        totalTimedDistance > 0
          ? chartTop +
            chartHeight -
            ((totalRunTimeSeconds / totalTimedDistance) / paceMaxValue) *
              chartHeight
          : null,
    }
  }, [entries, runningTrendAggregation])

  const hasRunningTrendData = runningTrend.points.length > 0
  const hasRunningTrendMetricData = runningTrend.points.some((point) =>
    runningTrendMetric === 'distance'
      ? point.distance > 0
      : point.paceSeconds !== null,
  )

  const periodTotals = useMemo(() => {
    const currentDate = parseEntryDate(today())

    return {
      week: getTotalsSince(entries, getWeekStart(currentDate)),
      month: getTotalsSince(entries, getMonthStart(currentDate)),
      all: getTotalsSince(entries, new Date(0)),
    }
  }, [entries])

  const personalBests = useMemo<PersonalBest[]>(
    () => getPersonalBests(entries),
    [entries],
  )

  const saveEntries = async (nextEntries: TrainingEntry[]) => {
    const summarizedEntries = summarizeEntries(nextEntries)
    setEntries(summarizedEntries)
    setSaveStatus({
      type: 'saving',
      message: 'Saving data/training-log.json...',
    })

    if (saveStatusTimeoutRef.current !== null) {
      window.clearTimeout(saveStatusTimeoutRef.current)
      saveStatusTimeoutRef.current = null
    }

    try {
      const response = await fetch(entriesApiPath, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(summarizedEntries),
      })

      if (!response.ok) {
        throw new Error('Unable to save entries.')
      }

      setSaveStatus({
        type: 'saved',
        message: 'Saved to data/training-log.json.',
      })
      saveStatusTimeoutRef.current = window.setTimeout(() => {
        setSaveStatus(null)
        saveStatusTimeoutRef.current = null
      }, 3500)
    } catch {
      setSaveStatus({
        type: 'error',
        message:
          'Could not save data/training-log.json. The visible entries may not be written to disk.',
      })
    }
  }

  const updateForm = (field: keyof TrainingForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }))
    setError('')
  }

  const updateFormExercise = (exerciseKey: string, value: string) => {
    setForm((current) => ({
      ...current,
      exercises: { ...current.exercises, [exerciseKey]: value },
    }))
    setError('')
  }

  const toggleMetric = (metricKey: string) => {
    setVisibleMetrics((current) => {
      const visibleCount = Object.values(current).filter(Boolean).length

      if (current[metricKey] && visibleCount === 1) {
        return current
      }

      return { ...current, [metricKey]: !current[metricKey] }
    })
    setSelectedStatDate(null)
  }

  const clearUndoTimeout = () => {
    if (undoTimeoutRef.current !== null) {
      window.clearTimeout(undoTimeoutRef.current)
      undoTimeoutRef.current = null
    }
  }

  const showDeleteUndo = (entry: TrainingEntry) => {
    clearUndoTimeout()
    setDeletedEntry(entry)
    undoTimeoutRef.current = window.setTimeout(() => {
      setDeletedEntry(null)
      undoTimeoutRef.current = null
    }, 7000)
  }

  const buildEntry = (
    entryForm: TrainingForm,
    id: string = crypto.randomUUID(),
  ): TrainingEntry | string => {
    const hasRun =
      entryForm.runningDistance !== '' || entryForm.runningTime !== ''
    const exerciseEntries = Object.entries(entryForm.exercises).filter(
      ([, value]) => value !== '',
    )
    const hasExercises = exerciseEntries.length > 0
    const notes = entryForm.notes.trim()

    if (!hasRun && !hasExercises && !notes) {
      return 'Add at least one training value or note.'
    }

    if (hasRun && (!entryForm.runningDistance || !entryForm.runningTime)) {
      return 'Add both running distance and time.'
    }

    if (hasRun && parseDurationSeconds(entryForm.runningTime) === null) {
      return 'Use mm:ss or h:mm:ss for running time.'
    }

    const entry: TrainingEntry = {
      id,
      date: entryForm.date,
    }

    if (hasRun) {
      entry.running = {
        distanceKm: Number(entryForm.runningDistance),
        time: entryForm.runningTime,
      }
    }

    if (hasExercises) {
      entry.exercises = Object.fromEntries(
        exerciseEntries.map(([exerciseKey, value]) => [exerciseKey, Number(value)]),
      )
    }

    if (notes) {
      entry.notes = notes
    }

    return entry
  }

  const entryToForm = (entry: TrainingEntry): TrainingForm => ({
    date: entry.date,
    runningDistance: entry.running?.distanceKm.toString() ?? '',
    runningTime: entry.running?.time ?? '',
    exercises: Object.fromEntries(
      exerciseTypes.map((exercise) => [
        exercise.key,
        getExerciseValue(entry, exercise.key)?.toString() || '',
      ]),
    ),
    notes: entry.notes ?? '',
  })

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const entry = buildEntry(form)

    if (typeof entry === 'string') {
      setError(entry)
      return
    }

    void saveEntries([entry, ...entries])
    setForm(defaultForm())
    setError('')
  }

  const startEdit = (entry: TrainingEntry) => {
    modalOpenerRef.current = document.activeElement as HTMLElement | null
    setEditingId(entry.id)
    setEditForm(entryToForm(entry))
    setEditError('')
  }

  const startDelete = (id: string) => {
    modalOpenerRef.current = document.activeElement as HTMLElement | null
    setDeleteEntryId(id)
  }

  const updateEditForm = (field: keyof TrainingForm, value: string) => {
    setEditForm((current) => ({ ...current, [field]: value }))
    setEditError('')
  }

  const updateEditFormExercise = (exerciseKey: string, value: string) => {
    setEditForm((current) => ({
      ...current,
      exercises: { ...current.exercises, [exerciseKey]: value },
    }))
    setEditError('')
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditError('')
  }

  const saveEdit = (event: FormEvent<HTMLFormElement>, id: string) => {
    event.preventDefault()

    const updatedEntry = buildEntry(editForm, id)

    if (typeof updatedEntry === 'string') {
      setEditError(updatedEntry)
      return
    }

    void saveEntries(
      entries.map((entry) => (entry.id === id ? updatedEntry : entry)),
    )
    setEditingId(null)
    setEditError('')
  }

  const confirmDeleteEntry = (id: string) => {
    const deletedEntryToRestore = entries.find((entry) => entry.id === id)

    void saveEntries(entries.filter((entry) => entry.id !== id))
    if (editingId === id) {
      cancelEdit()
    }
    setDeleteEntryId(null)

    if (deletedEntryToRestore) {
      showDeleteUndo(deletedEntryToRestore)
    }
  }

  const undoDelete = () => {
    if (!deletedEntry) {
      return
    }

    clearUndoTimeout()
    void saveEntries([deletedEntry, ...entries])
    setDeletedEntry(null)
  }

  const exportEntries = () => {
    const backup = new Blob([`${JSON.stringify(entries, null, 2)}\n`], {
      type: 'application/json',
    })
    const backupUrl = URL.createObjectURL(backup)
    const downloadLink = document.createElement('a')

    downloadLink.href = backupUrl
    downloadLink.download = `training-log-backup-${formatBackupDate()}.json`
    downloadLink.click()
    URL.revokeObjectURL(backupUrl)
  }

  const importEntries = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file) {
      return
    }

    try {
      const fileText = await file.text()
      const importedEntries =
        file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv'
          ? parseCsvEntries(fileText)
          : validateImportedEntries(JSON.parse(fileText) as unknown)

      if (typeof importedEntries === 'string') {
        setSaveStatus({
          type: 'error',
          message: importedEntries,
        })
        return
      }

      void saveEntries([...importedEntries, ...entries])
    } catch (importError) {
      setSaveStatus({
        type: 'error',
        message:
          importError instanceof Error
            ? importError.message
            : 'Could not import this JSON file.',
      })
    }
  }

  const scrollToLogDate = (date: string) => {
    const row = logRowRefs.current[date]

    if (!row) {
      return
    }

    row.scrollIntoView({ behavior: 'smooth', block: 'center' })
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
      <header className="page-heading">
        <h1>Training Log</h1>

        <div className="heading-actions">
          <p>
            {entries.length} saved {entries.length === 1 ? 'entry' : 'entries'}
          </p>

          <button
            type="button"
            className="export-button"
            onClick={exportEntries}
            disabled={entries.length === 0}
          >
            Export JSON
          </button>

          <button
            type="button"
            className="import-button"
            onClick={() => importInputRef.current?.click()}
          >
            Import
          </button>

          <input
            ref={importInputRef}
            className="visually-hidden"
            type="file"
            accept="application/json,text/csv,.json,.csv"
            onChange={importEntries}
          />

          <div className="theme-switch" aria-label="Theme">
            <button
              type="button"
              aria-label="Use light theme"
              aria-pressed={theme === 'light'}
              className={theme === 'light' ? 'active' : ''}
              onClick={() => setTheme('light')}
            >
              <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2" />
                <path d="M12 20v2" />
                <path d="m4.93 4.93 1.41 1.41" />
                <path d="m17.66 17.66 1.41 1.41" />
                <path d="M2 12h2" />
                <path d="M20 12h2" />
                <path d="m6.34 17.66-1.41 1.41" />
                <path d="m19.07 4.93-1.41 1.41" />
              </svg>
            </button>
            <button
              type="button"
              aria-label="Use dark theme"
              aria-pressed={theme === 'dark'}
              className={theme === 'dark' ? 'active' : ''}
              onClick={() => setTheme('dark')}
            >
              <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5 8.5 8.5 0 1 0 20.5 14.5Z" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <section className="entry-panel" aria-label="Add training entry">
        <form className="training-form" onSubmit={handleSubmit}>
          <div className="entry-form-layout">
            <div className="form-grid" aria-label="Training values">
              <label>
                <span>Date</span>
                <input
                  type="date"
                  value={form.date}
                  onChange={(event) => updateForm('date', event.target.value)}
                  required
                />
              </label>

              <label>
                <span>Run distance</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="km"
                  value={form.runningDistance}
                  onChange={(event) =>
                    updateForm('runningDistance', event.target.value)
                  }
                />
              </label>

              <label>
                <span>Run time</span>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="mm:ss or h:mm:ss"
                  value={form.runningTime}
                  onChange={(event) =>
                    updateForm('runningTime', event.target.value)
                  }
                />
              </label>

              {exerciseTypes.map((exercise) => (
                <label key={exercise.key}>
                  <span>{exercise.label}</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    placeholder="count"
                    value={form.exercises[exercise.key] ?? ''}
                    onChange={(event) =>
                      updateFormExercise(exercise.key, event.target.value)
                    }
                  />
                </label>
              ))}
            </div>

            <label className="note-field entry-note-field">
              <span>Notes</span>
              <textarea
                placeholder="optional"
                value={form.notes}
                onChange={(event) => updateForm('notes', event.target.value)}
              />
            </label>

            <div className="form-actions entry-form-actions">
              <button type="submit">Add entry</button>
              {error && <p role="alert">{error}</p>}
            </div>
          </div>
        </form>
        {loadError && <p className="file-error" role="alert">{loadError}</p>}
      </section>

      <h2 className="section-title" id="personal-bests-title">Personal Bests</h2>
      <section className="personal-bests-panel" aria-labelledby="personal-bests-title">
        {personalBests.map((best) => (
          <button
            type="button"
            className="personal-best-card"
            disabled={!best.date}
            key={best.label}
            onClick={() => scrollToLogDate(best.date)}
          >
            <h3>{best.label}</h3>
            <p>{best.value}</p>
            {best.date ? (
              <time dateTime={best.date}>{formatDate(best.date)}</time>
            ) : (
              <span>No record yet</span>
            )}
          </button>
        ))}
      </section>

      <h2 className="section-title" id="totals-title">Totals</h2>
      <section className="totals-panel" aria-labelledby="totals-title">
        {[
          { label: 'This Week', totals: periodTotals.week },
          { label: 'This Month', totals: periodTotals.month },
          { label: 'Total', totals: periodTotals.all },
        ].map((period) => (
          <article className="totals-card" key={period.label}>
            <h3>{period.label}</h3>
            <dl>
              <div>
                <dt>Distance</dt>
                <dd>{formatStatValue(period.totals.distance, 'km')}</dd>
              </div>
              <div>
                <dt>Run time</dt>
                <dd>{formatDurationSeconds(period.totals.runTimeSeconds)}</dd>
              </div>
              <div>
                <dt>Avg pace</dt>
                <dd>
                  {period.totals.distance > 0
                    ? `${formatDurationSeconds(
                        Math.round(
                          period.totals.runTimeSeconds / period.totals.distance,
                        ),
                      )} /km`
                    : '-'}
                </dd>
              </div>
              {exerciseTypes.map((exercise) => (
                <div key={exercise.key}>
                  <dt>{exercise.label}</dt>
                  <dd>
                    {getExerciseValue(
                      period.totals,
                      exercise.key,
                    ).toLocaleString()}
                  </dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </section>

      <div className="section-title-row">
        <h2 className="section-title" id="stats-title">
          Last {chartRange} Days
        </h2>
        <div className="chart-controls">
          <div className="chart-control-group">
            <span>View</span>
            <div className="range-control" aria-label="Chart aggregation">
              {chartAggregations.map((aggregation) => (
                <button
                  type="button"
                  aria-pressed={chartAggregation === aggregation.value}
                  className={
                    chartAggregation === aggregation.value ? 'active' : ''
                  }
                  key={aggregation.value}
                  onClick={() => {
                    setChartAggregation(aggregation.value)
                    setSelectedStatDate(null)
                  }}
                >
                  {aggregation.label}
                </button>
              ))}
            </div>
          </div>

          <div className="chart-control-group">
            <span>Range</span>
            <div className="range-control" aria-label="Chart range">
              {chartRanges.map((range) => (
                <button
                  type="button"
                  aria-pressed={chartRange === range}
                  className={chartRange === range ? 'active' : ''}
                  key={range}
                  onClick={() => {
                    setChartRange(range)
                    setSelectedStatDate(null)
                  }}
                >
                  {range}d
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <section className="stats-panel" aria-labelledby="stats-title">
        <div className="stats-card summary-stats-card">
          <svg
            className="stats-chart"
            viewBox="0 0 800 250"
            role="img"
            aria-labelledby="stats-title"
          >
            <line x1="50" y1="40" x2="50" y2="176" />
            <line x1="750" y1="40" x2="750" y2="176" />
            <line x1="50" y1="176" x2="750" y2="176" />
            {hasChartData && <line x1="50" y1="108" x2="750" y2="108" />}
            <line x1="50" y1="40" x2="750" y2="40" />

            {chartScales.distance.map((value, index) => (
              <text
                className="axis-label distance-label"
                key={`distance-${index}`}
                x="42"
                y={44 + index * 68}
              >
                {formatStatValue(value, 'km')}
              </text>
            ))}

            {hasChartData &&
              chartScales.reps.map((value, index) => (
                <text
                  className="axis-label reps-label"
                  key={`reps-${index}`}
                  x="758"
                  y={44 + index * 68}
                >
                  {Math.round(value).toLocaleString()}
                </text>
              ))}

            {chartSeries.map((series) => (
              <g className={series.className} key={series.key}>
                {series.bars.map((bar) => (
                  <Fragment key={bar.date}>
                    <rect
                      x={bar.x}
                      y={bar.y}
                      width={bar.width}
                      height={bar.height}
                      rx="1.5"
                    />
                    {chartAggregation !== 'day' && bar.value > 0 && (
                      <text
                        className="chart-value-label"
                        x={bar.x + bar.width / 2}
                        y={Math.max(14, bar.y - 6)}
                      >
                        {formatChartBarValue(bar.value, series.unit)}
                      </text>
                    )}
                  </Fragment>
                ))}
              </g>
            ))}

            {chartDayTargets.map((stat) => (
              <rect
                className="chart-hit-area"
                key={stat.date}
                tabIndex={0}
                x={stat.x}
                y="40"
                width={stat.width}
                height="136"
                onBlur={() => setSelectedStatDate(null)}
                onFocus={() => setSelectedStatDate(stat.date)}
                onMouseEnter={() => setSelectedStatDate(stat.date)}
                onMouseLeave={() => setSelectedStatDate(null)}
              />
            ))}

            {chartDateLabels.map((label) => (
              <Fragment key={label.date}>
                <line
                  className="date-tick"
                  x1={label.x}
                  x2={label.x}
                  y1="176"
                  y2="186"
                />
                <text className="date-label" x={label.x} y="205">
                  {label.label}
                </text>
              </Fragment>
            ))}
          </svg>

          {!hasChartData && (
            <div className="chart-empty-state">
              <h3>No chart data yet</h3>
              <p>
                Add an entry above to save it in data/training-log.json. Saved
                distance and exercise counts will appear here for the selected
                range.
              </p>
            </div>
          )}

          <dl className="stats-legend">
            {chartMetrics.map((metric) => {
              const series = chartSeries.find((line) => line.key === metric.key)

              return (
                <div
                  className={visibleMetrics[metric.key] ? '' : 'inactive'}
                  key={metric.key}
                >
                  <dt>
                    <button
                      type="button"
                      aria-pressed={visibleMetrics[metric.key]}
                      onClick={() => toggleMetric(metric.key)}
                    >
                      <span className={`legend-swatch ${metric.className}`} />
                      {metric.label}
                    </button>
                  </dt>
                  <dd>{formatStatValue(series?.total ?? 0, metric.unit)}</dd>
                </div>
              )
            })}
          </dl>

          {selectedStat && (
            <aside
              className="chart-tooltip"
              style={{
                left: `${Math.min(
                  74,
                  Math.max(10, (selectedStat.centerX / 800) * 100),
                )}%`,
              }}
            >
              <h3>{selectedStat.tooltipTitle}</h3>
              <dl>
                <div>
                  <dt>Distance</dt>
                  <dd>{formatStatValue(selectedStat.distance, 'km')}</dd>
                </div>
                <div>
                  <dt>Run time</dt>
                  <dd>{formatDurationSeconds(selectedStat.runTimeSeconds)}</dd>
                </div>
                <div>
                  <dt>Pace</dt>
                  <dd>
                    {selectedStat.distance > 0
                      ? `${formatDurationSeconds(
                          Math.round(
                            selectedStat.runTimeSeconds / selectedStat.distance,
                          ),
                        )} /km`
                      : '-'}
                  </dd>
                </div>
                {exerciseTypes.map((exercise) => (
                  <div key={exercise.key}>
                    <dt>{exercise.label}</dt>
                    <dd>
                      {getExerciseValue(selectedStat, exercise.key).toLocaleString()}
                    </dd>
                  </div>
                ))}
              </dl>
            </aside>
          )}
        </div>
      </section>

      <div className="section-title-row">
        <h2 className="section-title" id="running-trend-title">
          Running Trend
        </h2>
        <div className="chart-controls">
          <div className="chart-control-group">
            <span>Metric</span>
            <div className="range-control" aria-label="Running trend metric">
              {[
                { label: 'Distance', value: 'distance' as const },
                { label: 'Pace', value: 'pace' as const },
              ].map((metric) => (
                <button
                  type="button"
                  aria-pressed={runningTrendMetric === metric.value}
                  className={runningTrendMetric === metric.value ? 'active' : ''}
                  key={metric.value}
                  onClick={() => setRunningTrendMetric(metric.value)}
                >
                  {metric.label}
                </button>
              ))}
            </div>
          </div>

          <div className="chart-control-group">
            <span>Range</span>
            <div className="range-control" aria-label="Running trend range">
              {chartAggregations.map((aggregation) => (
                <button
                  type="button"
                  aria-pressed={runningTrendAggregation === aggregation.value}
                  className={
                    runningTrendAggregation === aggregation.value ? 'active' : ''
                  }
                  key={aggregation.value}
                  onClick={() => setRunningTrendAggregation(aggregation.value)}
                >
                  {aggregation.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <section className="stats-panel" aria-labelledby="running-trend-title">
        <div className="stats-card running-trend-card">
          <svg
            className="stats-chart running-trend-chart"
            viewBox="0 0 800 250"
            role="img"
            aria-labelledby="running-trend-title"
          >
            <line x1="72" y1="34" x2="72" y2="176" />
            <line x1="760" y1="34" x2="760" y2="176" />
            <line x1="72" y1="176" x2="760" y2="176" />
            {hasRunningTrendMetricData && <line x1="72" y1="105" x2="760" y2="105" />}
            <line x1="72" y1="34" x2="760" y2="34" />

            {hasRunningTrendMetricData &&
              (runningTrendMetric === 'distance'
                ? runningTrend.distanceScale
                : runningTrend.paceScale
              ).map((value, index) => (
                <text
                  className="axis-label distance-label"
                  key={`trend-scale-${index}`}
                  x="62"
                  y={38 + index * 71}
                >
                  {runningTrendMetric === 'distance'
                    ? formatStatValue(value, 'km')
                    : formatPaceSeconds(value)}
                </text>
              ))}

            {hasRunningTrendMetricData && (
              <>
                <line
                  className={`trend-average-line ${
                    runningTrendMetric === 'distance'
                      ? 'trend-distance-line'
                      : 'trend-pace-line'
                  }`}
                  x1="72"
                  x2="760"
                  y1={
                    runningTrendMetric === 'distance'
                      ? runningTrend.averageDistanceY
                      : (runningTrend.averagePaceY ?? 176)
                  }
                  y2={
                    runningTrendMetric === 'distance'
                      ? runningTrend.averageDistanceY
                      : (runningTrend.averagePaceY ?? 176)
                  }
                />
                <path
                  className={`trend-line ${
                    runningTrendMetric === 'distance'
                      ? 'trend-distance-line'
                      : 'trend-pace-line'
                  }`}
                  d={
                    runningTrendMetric === 'distance'
                      ? runningTrend.distancePath
                      : runningTrend.pacePath
                  }
                />

                {runningTrend.dateLabels.map((point) => (
                  <Fragment key={`trend-label-${point.date}`}>
                    <line
                      className="date-tick"
                      x1={point.x}
                      x2={point.x}
                      y1="176"
                      y2="186"
                    />
                    <text className="date-label" x={point.x} y="205">
                      {point.label}
                    </text>
                  </Fragment>
                ))}
              </>
            )}
          </svg>

          {!hasRunningTrendMetricData && (
            <div className="chart-empty-state">
              <h3>
                {hasRunningTrendData ? 'No pace data yet' : 'No running data yet'}
              </h3>
              <p>
                {hasRunningTrendData
                  ? 'Add running time to saved runs. Average pace will appear here.'
                  : 'Add running distance and time above. Saved running trends will appear here.'}
              </p>
            </div>
          )}

          <dl className="stats-legend trend-legend">
            <div>
              <dt>
                <span
                  className={`legend-swatch ${
                    runningTrendMetric === 'distance'
                      ? 'trend-distance-swatch'
                      : 'trend-pace-swatch'
                  }`}
                />
                {runningTrendMetric === 'distance'
                  ? `Best ${runningTrendAggregation} distance`
                  : `Best ${runningTrendAggregation} avg pace`}
              </dt>
              <dd>
                {hasRunningTrendMetricData
                  ? runningTrendMetric === 'distance'
                    ? formatStatValue(
                        Math.max(
                          ...runningTrend.points.map((point) => point.distance),
                        ),
                        'km',
                      )
                    : formatPaceSeconds(
                        Math.min(
                          ...runningTrend.points
                            .map((point) => point.paceSeconds)
                            .filter(
                              (paceSeconds): paceSeconds is number =>
                                paceSeconds !== null,
                            ),
                        ),
                      )
                  : '-'}
              </dd>
            </div>
            <div>
              <dt>
                <span
                  className={`legend-swatch ${
                    runningTrendMetric === 'distance'
                      ? 'trend-distance-swatch'
                      : 'trend-pace-swatch'
                  }`}
                />
                {runningTrendMetric === 'distance'
                  ? `Avg ${runningTrendAggregation} distance`
                  : 'Total avg pace'}
              </dt>
              <dd>
                {hasRunningTrendMetricData
                  ? runningTrendMetric === 'distance'
                    ? formatStatValue(runningTrend.averageDistance, 'km')
                    : runningTrend.averagePaceSeconds !== null
                      ? formatPaceSeconds(runningTrend.averagePaceSeconds)
                      : '-'
                  : '-'}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <h2 className="section-title" id="log-title">Log</h2>
      <section className="log-panel" aria-labelledby="log-title">
        {sortedEntries.length > 0 ? (
          <div className="table-scroll">
            <table className="entry-table">
              <thead>
                <tr>
                  <th scope="col">Week day</th>
                  <th scope="col">Date</th>
                  <th className="numeric" scope="col">Distance</th>
                  <th className="numeric" scope="col">Run time</th>
                  <th className="numeric" scope="col">Pace</th>
                  {exerciseTypes.map((exercise) => (
                    <th className="numeric" key={exercise.key} scope="col">
                      {exercise.label}
                    </th>
                  ))}
                  <th scope="col">Notes</th>
                  <th className="actions-column" scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedEntries.map((entry) => (
                  <Fragment key={entry.id}>
                    <tr
                      className={
                        highlightedLogDate === entry.date ? 'highlighted-row' : ''
                      }
                      ref={(element) => {
                        logRowRefs.current[entry.date] = element
                      }}
                    >
                      <td>{formatWeekday(entry.date)}</td>
                      <td>
                        <time dateTime={entry.date}>{formatDate(entry.date)}</time>
                      </td>
                      <td className="numeric">
                        {entry.running
                          ? `${entry.running.distanceKm.toLocaleString()} km`
                          : ''}
                      </td>
                      <td className="numeric">{entry.running?.time ?? ''}</td>
                      <td className="numeric">
                        {entry.running?.time
                          ? formatPace(
                              entry.running.distanceKm,
                              entry.running.time,
                            )
                          : ''}
                      </td>
                      {exerciseTypes.map((exercise) => (
                        <td className="numeric" key={exercise.key}>
                          {getExerciseValue(entry, exercise.key)
                            ? getExerciseValue(entry, exercise.key).toLocaleString()
                            : ''}
                        </td>
                      ))}
                      <td className="note-cell">{entry.notes ?? ''}</td>
                      <td className="actions-column">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="icon-button"
                            aria-label="Edit entry"
                            title="Edit"
                            onClick={() => startEdit(entry)}
                          >
                            <svg
                              viewBox="0 0 24 24"
                              role="presentation"
                              aria-hidden="true"
                            >
                              <path d="M12 20h9" />
                              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            aria-label="Delete entry"
                            title="Delete"
                            onClick={() => startDelete(entry.id)}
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
                        </div>
                      </td>
                    </tr>

                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty-state">
            No saved entries yet. Add an entry above and it will be saved in
            data/training-log.json, then shown in this log table.
          </p>
        )}
      </section>

      {entryToEdit && (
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
              onSubmit={(event) => saveEdit(event, entryToEdit.id)}
            >
              <label>
                <span>Date</span>
                <input
                  ref={editDateInputRef}
                  type="date"
                  value={editForm.date}
                  onChange={(event) =>
                    updateEditForm('date', event.target.value)
                  }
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
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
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
      )}

      {entryToDelete && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={() => setDeleteEntryId(null)}
        >
          <section
            aria-labelledby="delete-title"
            aria-modal="true"
            className="modal"
            role="dialog"
            ref={deleteModalRef}
            tabIndex={-1}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div>
              <h2 id="delete-title">Delete Entry</h2>
              <p>
                Delete the entry for{' '}
                <time dateTime={entryToDelete.date}>
                  {formatDate(entryToDelete.date)}
                </time>
                ?
              </p>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                ref={deleteCancelButtonRef}
                onClick={() => setDeleteEntryId(null)}
              >
                Cancel
              </button>
              <button
                className="danger-button"
                type="button"
                onClick={() => confirmDeleteEntry(entryToDelete.id)}
              >
                Delete
              </button>
            </div>
          </section>
        </div>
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
