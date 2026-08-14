import {
  getEntryExercises,
  normalizeExerciseValue,
} from './exerciseParsing.js'
import {
  trainingLogSchemaVersion,
  type TrainingEntry,
  type TrainingLogFile,
} from './entryTypes.js'

export const dateKeyFromDate = (date: Date) => {
  const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return offsetDate.toISOString().slice(0, 10)
}

export const parseEntryDate = (date: string) => new Date(`${date}T00:00:00`)

export const parseDurationSeconds = (time: string) => {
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

export const formatDurationSeconds = (seconds: number) => {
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

export const calculatePaceSeconds = (distanceKm: number, time: string) => {
  const seconds = parseDurationSeconds(time)

  if (seconds === null || distanceKm <= 0) {
    return null
  }

  return Math.round(seconds / distanceKm)
}

export const sumDistance = (currentDistance: number, nextDistance: number) =>
  Math.round((currentDistance + nextDistance) * 100) / 100

export const getWeekStart = (date: Date) => {
  const weekStart = new Date(date)
  const day = weekStart.getDay()
  const daysSinceMonday = day === 0 ? 6 : day - 1
  weekStart.setDate(weekStart.getDate() - daysSinceMonday)
  weekStart.setHours(0, 0, 0, 0)
  return weekStart
}

export const getMonthStart = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), 1)

export const isValidDateKey = (date: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false
  }

  return dateKeyFromDate(parseEntryDate(date)) === date
}

export const normalizeEntry = (entry: TrainingEntry): TrainingEntry => {
  const exercises = Object.fromEntries(
    Object.entries(getEntryExercises(entry)).flatMap(([exerciseKey, value]) => {
      const normalizedValue = normalizeExerciseValue(value)

      return normalizedValue.total > 0 ? [[exerciseKey, normalizedValue]] : []
    }),
  )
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

export const summarizeEntries = (sourceEntries: TrainingEntry[]) => {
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
      const currentValue = current.exercises?.[exerciseKey]
      const normalizedCurrentValue = currentValue
        ? normalizeExerciseValue(currentValue)
        : null
      const normalizedValue = normalizeExerciseValue(value)
      const sets = normalizedCurrentValue
        ? [
            ...(normalizedCurrentValue.sets ?? [normalizedCurrentValue.total]),
            ...(normalizedValue.sets ?? [normalizedValue.total]),
          ]
        : (normalizedValue.sets ?? [])

      current.exercises = {
        ...(current.exercises ?? {}),
        [exerciseKey]: {
          total: (normalizedCurrentValue?.total ?? 0) + normalizedValue.total,
          ...(sets.length > 0 ? { sets } : {}),
        },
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

export const createTrainingLogFile = (
  sourceEntries: TrainingEntry[],
): TrainingLogFile => ({
  schemaVersion: trainingLogSchemaVersion,
  entries: summarizeEntries(sourceEntries),
})
