import { Fragment, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import './App.css'

type TrainingEntry = {
  id: string
  date: string
  running?: {
    distanceKm: number
    time: string
  }
  pushUps?: number
  pullUps?: number
  crunches?: number
}

type TrainingForm = {
  date: string
  runningDistance: string
  runningTime: string
  pushUps: string
  pullUps: string
  crunches: string
}

type StatKey = 'distance' | 'pushUps' | 'crunches' | 'pullUps'

type DailyStat = Record<StatKey, number> & {
  date: string
  runTimeSeconds: number
}

type PeriodTotals = Record<StatKey, number> & {
  runTimeSeconds: number
}

type Theme = 'light' | 'dark'

const entriesApiPath = '/api/entries'
const themeStorageKey = 'training-log:theme'

const chartMetrics: Array<{
  key: StatKey
  label: string
  unit: string
  className: string
}> = [
  { key: 'distance', label: 'Distance', unit: 'km', className: 'distance' },
  { key: 'pushUps', label: 'Push-ups', unit: '', className: 'pushups' },
  { key: 'crunches', label: 'Crunches', unit: '', className: 'crunches' },
  { key: 'pullUps', label: 'Pull-ups', unit: '', className: 'pullups' },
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
  pushUps: '',
  pullUps: '',
  crunches: '',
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

const sumDistance = (currentDistance: number, nextDistance: number) =>
  Math.round((currentDistance + nextDistance) * 100) / 100

const summarizeEntries = (sourceEntries: TrainingEntry[]) => {
  const entriesByDate = new Map<string, TrainingEntry>()

  sourceEntries.forEach((entry) => {
    const current = entriesByDate.get(entry.date)

    if (!current) {
      entriesByDate.set(entry.date, { ...entry })
      return
    }

    if (entry.running) {
      if (current.running) {
        const currentSeconds = parseDurationSeconds(current.running.time)
        const entrySeconds = parseDurationSeconds(entry.running.time)

        current.running = {
          distanceKm: sumDistance(
            current.running.distanceKm,
            entry.running.distanceKm,
          ),
          time:
            currentSeconds !== null && entrySeconds !== null
              ? formatDurationSeconds(currentSeconds + entrySeconds)
              : entry.running.time,
        }
      } else {
        current.running = { ...entry.running }
      }
    }

    if (entry.pushUps !== undefined) {
      current.pushUps = (current.pushUps ?? 0) + entry.pushUps
    }

    if (entry.pullUps !== undefined) {
      current.pullUps = (current.pullUps ?? 0) + entry.pullUps
    }

    if (entry.crunches !== undefined) {
      current.crunches = (current.crunches ?? 0) + entry.crunches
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

const formatStatValue = (value: number, unit: string) =>
  `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`

const emptyTotals = (): PeriodTotals => ({
  distance: 0,
  runTimeSeconds: 0,
  pushUps: 0,
  crunches: 0,
  pullUps: 0,
})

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

const getTotalsSince = (sourceEntries: TrainingEntry[], startDate: Date) =>
  sourceEntries.reduce((totals, entry) => {
    if (parseEntryDate(entry.date) < startDate) {
      return totals
    }

    totals.distance += entry.running?.distanceKm ?? 0
    totals.runTimeSeconds += entry.running
      ? (parseDurationSeconds(entry.running.time) ?? 0)
      : 0
    totals.pushUps += entry.pushUps ?? 0
    totals.crunches += entry.crunches ?? 0
    totals.pullUps += entry.pullUps ?? 0

    return totals
  }, emptyTotals())

const getPreferredTheme = (): Theme => {
  const storedTheme = window.localStorage.getItem(themeStorageKey)

  if (storedTheme === 'light' || storedTheme === 'dark') {
    return storedTheme
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

function App() {
  const [entries, setEntries] = useState<TrainingEntry[]>([])
  const [theme, setTheme] = useState<Theme>(getPreferredTheme)
  const [form, setForm] = useState<TrainingForm>(defaultForm)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<TrainingForm>(defaultForm)
  const [editError, setEditError] = useState('')
  const [deleteEntryId, setDeleteEntryId] = useState<string | null>(null)
  const [selectedStatDate, setSelectedStatDate] = useState<string | null>(null)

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
    if (!deleteEntryId && !editingId) {
      return undefined
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (deleteEntryId) {
          setDeleteEntryId(null)
        } else {
          setEditingId(null)
          setEditError('')
        }
      }
    }

    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [deleteEntryId, editingId])

  const sortedEntries = useMemo(
    () =>
      [...entries].sort((a, b) => {
        const dateSort = b.date.localeCompare(a.date)
        return dateSort || b.id.localeCompare(a.id)
      }),
    [entries],
  )

  const last30Stats = useMemo<DailyStat[]>(() => {
    const entriesByDate = new Map(entries.map((entry) => [entry.date, entry]))
    const endDate = parseEntryDate(today())

    return Array.from({ length: 30 }, (_, index) => {
      const date = new Date(endDate)
      date.setDate(endDate.getDate() - (29 - index))
      const dateKey = dateKeyFromDate(date)
      const entry = entriesByDate.get(dateKey)

      return {
        date: dateKey,
        distance: entry?.running?.distanceKm ?? 0,
        runTimeSeconds: entry?.running
          ? (parseDurationSeconds(entry.running.time) ?? 0)
          : 0,
        pushUps: entry?.pushUps ?? 0,
        crunches: entry?.crunches ?? 0,
        pullUps: entry?.pullUps ?? 0,
      }
    })
  }, [entries])

  const chartSeries = useMemo(
    () => {
      const distanceMaxValue = Math.max(
        ...last30Stats.map((stat) => stat.distance),
        1,
      )
      const repsMaxValue = Math.max(
        ...last30Stats.flatMap((stat) => [
          stat.pushUps,
          stat.crunches,
          stat.pullUps,
        ]),
        1,
      )

      return chartMetrics.map((metric) => {
        const maxValue = metric.key === 'distance' ? distanceMaxValue : repsMaxValue
        const total = last30Stats.reduce(
          (sum, stat) => sum + stat[metric.key],
          0,
        )
        const bars = last30Stats.map((stat, index) => {
          const groupWidth = 700 / last30Stats.length
          const barWidth = Math.max(2, groupWidth / chartMetrics.length - 1)
          const x =
            50 + index * groupWidth + chartMetrics.indexOf(metric) * (barWidth + 1)
          const height = (stat[metric.key] / maxValue) * 136

          return {
            x,
            y: 176 - height,
            width: barWidth,
            height,
            value: stat[metric.key],
            date: stat.date,
          }
        })

        return { ...metric, bars, total }
      })
    },
    [last30Stats],
  )

  const chartDateLabels = useMemo(
    () =>
      last30Stats
        .map((stat, index) => ({
          date: stat.date,
          x: 50 + (index * 700) / last30Stats.length + 350 / last30Stats.length,
          show: index === 0 || index === last30Stats.length - 1 || index % 5 === 0,
        }))
        .filter((label) => label.show),
    [last30Stats],
  )

  const chartDayTargets = useMemo(
    () =>
      last30Stats.map((stat, index) => {
        const groupWidth = 700 / last30Stats.length

        return {
          ...stat,
          x: 50 + index * groupWidth,
          centerX: 50 + index * groupWidth + groupWidth / 2,
          width: groupWidth,
        }
      }),
    [last30Stats],
  )

  const selectedStat =
    chartDayTargets.find((stat) => stat.date === selectedStatDate) ?? null

  const chartScales = useMemo(() => {
    const distanceMaxValue = Math.max(
      ...last30Stats.map((stat) => stat.distance),
      1,
    )
    const repsMaxValue = Math.max(
      ...last30Stats.flatMap((stat) => [
        stat.pushUps,
        stat.crunches,
        stat.pullUps,
      ]),
      1,
    )

    return {
      distance: [distanceMaxValue, distanceMaxValue / 2, 0],
      reps: [repsMaxValue, repsMaxValue / 2, 0],
    }
  }, [last30Stats])

  const periodTotals = useMemo(() => {
    const currentDate = parseEntryDate(today())

    return {
      week: getTotalsSince(entries, getWeekStart(currentDate)),
      month: getTotalsSince(entries, getMonthStart(currentDate)),
      all: getTotalsSince(entries, new Date(0)),
    }
  }, [entries])

  const saveEntries = async (nextEntries: TrainingEntry[]) => {
    const summarizedEntries = summarizeEntries(nextEntries)
    setEntries(summarizedEntries)

    try {
      const response = await fetch(entriesApiPath, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(summarizedEntries),
      })

      if (!response.ok) {
        throw new Error('Unable to save entries.')
      }

      setLoadError('')
    } catch {
      setLoadError('Could not save data/training-log.json.')
    }
  }

  const updateForm = (field: keyof TrainingForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }))
    setError('')
  }

  const buildEntry = (
    entryForm: TrainingForm,
    id: string = crypto.randomUUID(),
  ): TrainingEntry | string => {
    const hasRun =
      entryForm.runningDistance !== '' || entryForm.runningTime !== ''
    const hasPushUps = entryForm.pushUps !== ''
    const hasPullUps = entryForm.pullUps !== ''
    const hasCrunches = entryForm.crunches !== ''

    if (!hasRun && !hasPushUps && !hasPullUps && !hasCrunches) {
      return 'Add at least one exercise value.'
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

    if (hasPushUps) {
      entry.pushUps = Number(entryForm.pushUps)
    }

    if (hasPullUps) {
      entry.pullUps = Number(entryForm.pullUps)
    }

    if (hasCrunches) {
      entry.crunches = Number(entryForm.crunches)
    }

    return entry
  }

  const entryToForm = (entry: TrainingEntry): TrainingForm => ({
    date: entry.date,
    runningDistance: entry.running?.distanceKm.toString() ?? '',
    runningTime: entry.running?.time ?? '',
    pushUps: entry.pushUps?.toString() ?? '',
    pullUps: entry.pullUps?.toString() ?? '',
    crunches: entry.crunches?.toString() ?? '',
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
    setEditingId(entry.id)
    setEditForm(entryToForm(entry))
    setEditError('')
  }

  const updateEditForm = (field: keyof TrainingForm, value: string) => {
    setEditForm((current) => ({ ...current, [field]: value }))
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
    void saveEntries(entries.filter((entry) => entry.id !== id))
    if (editingId === id) {
      cancelEdit()
    }
    setDeleteEntryId(null)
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
                onChange={(event) => updateForm('runningTime', event.target.value)}
              />
            </label>

            <label>
              <span>Push-ups</span>
              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                placeholder="count"
                value={form.pushUps}
                onChange={(event) => updateForm('pushUps', event.target.value)}
              />
            </label>

            <label>
              <span>Crunches</span>
              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                placeholder="count"
                value={form.crunches}
                onChange={(event) => updateForm('crunches', event.target.value)}
              />
            </label>

            <label>
              <span>Pull-ups</span>
              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                placeholder="count"
                value={form.pullUps}
                onChange={(event) => updateForm('pullUps', event.target.value)}
              />
            </label>

            <div className="form-actions">
              <button type="submit">Add entry</button>
              {error && <p role="alert">{error}</p>}
            </div>
          </div>
        </form>
        {loadError && <p className="file-error" role="alert">{loadError}</p>}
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
                <dt>Push-ups</dt>
                <dd>{period.totals.pushUps.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Crunches</dt>
                <dd>{period.totals.crunches.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Pull-ups</dt>
                <dd>{period.totals.pullUps.toLocaleString()}</dd>
              </div>
            </dl>
          </article>
        ))}
      </section>

      <h2 className="section-title" id="stats-title">Last 30 Days</h2>
      <section className="stats-panel" aria-labelledby="stats-title">
        <div className="stats-card">
          <svg
            className="stats-chart"
            viewBox="0 0 800 250"
            role="img"
            aria-labelledby="stats-title"
          >
            <line x1="50" y1="40" x2="50" y2="176" />
            <line x1="750" y1="40" x2="750" y2="176" />
            <line x1="50" y1="176" x2="750" y2="176" />
            <line x1="50" y1="108" x2="750" y2="108" />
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

            {chartScales.reps.map((value, index) => (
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
                  <rect
                    key={bar.date}
                    x={bar.x}
                    y={bar.y}
                    width={bar.width}
                    height={bar.height}
                    rx="1.5"
                  >
                    <title>
                      {formatDate(bar.date)}: {formatStatValue(bar.value, series.unit)}
                    </title>
                  </rect>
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
              >
                <title>
                  {formatDate(stat.date)}: {formatStatValue(stat.distance, 'km')},{' '}
                  {formatDurationSeconds(stat.runTimeSeconds)},{' '}
                  {stat.pushUps.toLocaleString()} push-ups,{' '}
                  {stat.crunches.toLocaleString()} crunches,{' '}
                  {stat.pullUps.toLocaleString()} pull-ups
                </title>
              </rect>
            ))}

            {chartDateLabels.map((label) => (
              <text
                className="date-label"
                key={label.date}
                x={label.x}
                y="194"
                transform={`rotate(90 ${label.x} 194)`}
              >
                {formatDate(label.date).slice(0, 5)}
              </text>
            ))}
          </svg>

          <dl className="stats-legend">
            {chartSeries.map((line) => (
              <div key={line.key}>
                <dt>
                  <span className={`legend-swatch ${line.className}`} />
                  {line.label}
                </dt>
                <dd>{formatStatValue(line.total, line.unit)}</dd>
              </div>
            ))}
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
              <h3>{formatDate(selectedStat.date)}</h3>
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
                <div>
                  <dt>Push-ups</dt>
                  <dd>{selectedStat.pushUps.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>Crunches</dt>
                  <dd>{selectedStat.crunches.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>Pull-ups</dt>
                  <dd>{selectedStat.pullUps.toLocaleString()}</dd>
                </div>
              </dl>
            </aside>
          )}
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
                  <th scope="col">Distance</th>
                  <th scope="col">Run time</th>
                  <th scope="col">Pace</th>
                  <th scope="col">Push-ups</th>
                  <th scope="col">Crunches</th>
                  <th scope="col">Pull-ups</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedEntries.map((entry) => (
                  <Fragment key={entry.id}>
                    <tr>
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
                        {entry.running
                          ? formatPace(
                              entry.running.distanceKm,
                              entry.running.time,
                            )
                          : ''}
                      </td>
                      <td className="numeric">
                        {entry.pushUps?.toLocaleString() ?? ''}
                      </td>
                      <td className="numeric">
                        {entry.crunches?.toLocaleString() ?? ''}
                      </td>
                      <td className="numeric">
                        {entry.pullUps?.toLocaleString() ?? ''}
                      </td>
                      <td>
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
                            onClick={() => setDeleteEntryId(entry.id)}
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
          <p className="empty-state">No entries yet.</p>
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

              <label>
                <span>Push-ups</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  value={editForm.pushUps}
                  onChange={(event) =>
                    updateEditForm('pushUps', event.target.value)
                  }
                />
              </label>

              <label>
                <span>Crunches</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  value={editForm.crunches}
                  onChange={(event) =>
                    updateEditForm('crunches', event.target.value)
                  }
                />
              </label>

              <label>
                <span>Pull-ups</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  value={editForm.pullUps}
                  onChange={(event) =>
                    updateEditForm('pullUps', event.target.value)
                  }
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
              <button type="button" onClick={() => setDeleteEntryId(null)}>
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
    </main>
  )
}

export default App
