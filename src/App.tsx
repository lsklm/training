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
}

const entriesApiPath = '/api/entries'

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

function App() {
  const [entries, setEntries] = useState<TrainingEntry[]>([])
  const [form, setForm] = useState<TrainingForm>(defaultForm)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<TrainingForm>(defaultForm)
  const [editError, setEditError] = useState('')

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
          const groupWidth = 660 / last30Stats.length
          const barWidth = Math.max(2, groupWidth / chartMetrics.length - 1)
          const x =
            58 + index * groupWidth + chartMetrics.indexOf(metric) * (barWidth + 1)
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
          x: 58 + (index * 660) / last30Stats.length + 330 / last30Stats.length,
          show: index === 0 || index === last30Stats.length - 1 || index % 5 === 0,
        }))
        .filter((label) => label.show),
    [last30Stats],
  )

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

  const removeEntry = (id: string) => {
    void saveEntries(entries.filter((entry) => entry.id !== id))
    if (editingId === id) {
      cancelEdit()
    }
  }

  return (
    <main className="app-shell">
      <header className="page-heading">
        <h1>Training Log</h1>
        <p>{entries.length} saved {entries.length === 1 ? 'entry' : 'entries'}</p>
      </header>

      <section className="entry-panel" aria-label="Add training entry">
        <form className="training-form" onSubmit={handleSubmit}>
          <label>
            <span>Date</span>
            <input
              type="date"
              value={form.date}
              onChange={(event) => updateForm('date', event.target.value)}
              required
            />
          </label>

          <div className="form-grid" aria-label="Training values">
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
                placeholder="mm:ss"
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
          </div>

          <div className="form-actions">
            <button type="submit">Add entry</button>
            {error && <p role="alert">{error}</p>}
          </div>
        </form>
        {loadError && <p className="file-error" role="alert">{loadError}</p>}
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
            <line x1="58" y1="40" x2="58" y2="176" />
            <line x1="718" y1="40" x2="718" y2="176" />
            <line x1="58" y1="176" x2="718" y2="176" />
            <line x1="58" y1="108" x2="718" y2="108" />
            <line x1="58" y1="40" x2="718" y2="40" />

            {chartScales.distance.map((value, index) => (
              <text
                className="axis-label distance-label"
                key={`distance-${index}`}
                x="50"
                y={44 + index * 68}
              >
                {formatStatValue(value, 'km')}
              </text>
            ))}

            {chartScales.reps.map((value, index) => (
              <text
                className="axis-label reps-label"
                key={`reps-${index}`}
                x="726"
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
                      <td>{entry.running?.time ?? ''}</td>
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
                            onClick={() => removeEntry(entry.id)}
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

                    {editingId === entry.id && (
                      <tr className="edit-row">
                        <td colSpan={8}>
                          <form
                            className="edit-form"
                            onSubmit={(event) => saveEdit(event, entry.id)}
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
                                  updateEditForm(
                                    'runningDistance',
                                    event.target.value,
                                  )
                                }
                              />
                            </label>

                            <label>
                              <span>Run time</span>
                              <input
                                type="text"
                                inputMode="numeric"
                                placeholder="mm:ss"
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

                            <div className="row-actions">
                              <button type="submit">Save</button>
                              <button type="button" onClick={cancelEdit}>
                                Cancel
                              </button>
                            </div>
                            {editError && <p role="alert">{editError}</p>}
                          </form>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty-state">No entries yet.</p>
        )}
      </section>
    </main>
  )
}

export default App
