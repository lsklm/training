import { parseDurationSeconds, isValidDateKey } from './dateSummaries.js'
import { normalizeExerciseValue } from './exerciseParsing.js'
import {
  trainingLogSchemaVersion,
  type ExerciseValue,
  type TrainingEntry,
} from './entryTypes.js'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const validateImportedEntries = (
  value: unknown,
): TrainingEntry[] | string => {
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

      const exercises: Record<string, ExerciseValue> = {}

      Object.entries(entry.exercises).forEach(([exerciseKey, value]) => {
        if (typeof value === 'number') {
          if (!Number.isFinite(value) || value < 0 || !Number.isInteger(value)) {
            throw new Error(
              `${entryLabel} exercise "${exerciseKey}" must be a whole number.`,
            )
          }

          exercises[exerciseKey] = { total: value }
          return
        }

        if (!isRecord(value)) {
          throw new Error(
            `${entryLabel} exercise "${exerciseKey}" must be a whole number or an object with total and sets.`,
          )
        }

        const sets = Array.isArray(value.sets) ? value.sets : undefined
        const hasInvalidSet =
          sets?.some(
            (setValue) =>
              typeof setValue !== 'number' ||
              !Number.isFinite(setValue) ||
              setValue < 0 ||
              !Number.isInteger(setValue),
          ) ?? false

        if (hasInvalidSet) {
          throw new Error(
            `${entryLabel} exercise "${exerciseKey}" sets must be whole numbers.`,
          )
        }

        if (
          typeof value.total !== 'number' ||
          !Number.isFinite(value.total) ||
          value.total < 0 ||
          !Number.isInteger(value.total)
        ) {
          throw new Error(
            `${entryLabel} exercise "${exerciseKey}" total must be a whole number.`,
          )
        }

        exercises[exerciseKey] = normalizeExerciseValue({
          total: value.total,
          ...(sets && sets.length > 0 ? { sets } : {}),
        })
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

export const validateTrainingLogFile = (value: unknown): TrainingEntry[] | string => {
  if (Array.isArray(value)) {
    return validateImportedEntries(value)
  }

  if (!isRecord(value)) {
    return 'Training log file must contain a schemaVersion and entries.'
  }

  if (
    value.schemaVersion !== trainingLogSchemaVersion &&
    value.schemaVersion !== 1
  ) {
    return `Unsupported training log schema version. Expected ${trainingLogSchemaVersion}.`
  }

  if (!Array.isArray(value.entries)) {
    return 'Training log file entries must be an array.'
  }

  return validateImportedEntries(value.entries)
}
