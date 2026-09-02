import { parseDurationSeconds, isValidDateKey } from './dateSummaries.js'
import {
  normalizeDistanceTimeExerciseValue,
  normalizeExerciseValue,
  normalizeWeightedExerciseValue,
} from './exerciseParsing.js'
import { normalizeRunning } from './runningParsing.js'
import {
  maxEntryIdLength,
  maxExerciseKeyLength,
  maxExercisesPerEntry,
  maxNotesLength,
  maxSetsPerExercise,
  maxTrainingEntries,
} from './dataLimits.js'
import {
  trainingLogSchemaVersion,
  runningExerciseKey,
  type DistanceTimeExerciseValue,
  type ExerciseEntryValue,
  type TrainingEntry,
  type WeightedExerciseSet,
  type WeightedExerciseValue,
} from './entryTypes.js'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const validateImportedEntries = (
  value: unknown,
): TrainingEntry[] | string => {
  if (!Array.isArray(value)) {
    return 'Import file must contain a JSON array of entries.'
  }

  if (value.length > maxTrainingEntries) {
    return `Training log cannot contain more than ${maxTrainingEntries} entries.`
  }

  return value.map((entry, index) => {
    const entryLabel = `Entry ${index + 1}`

    if (!isRecord(entry)) {
      throw new Error(`${entryLabel} must be an object.`)
    }

    if (typeof entry.id !== 'string' || entry.id.trim() === '') {
      throw new Error(`${entryLabel} needs a non-empty id.`)
    }

    if (entry.id.length > maxEntryIdLength) {
      throw new Error(
        `${entryLabel} id cannot exceed ${maxEntryIdLength} characters.`,
      )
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

      if (entry.notes.length > maxNotesLength) {
        throw new Error(
          `${entryLabel} notes cannot exceed ${maxNotesLength} characters.`,
        )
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

      const sets = Array.isArray(entry.running.sets)
        ? entry.running.sets
        : undefined

      if (sets && sets.length > maxSetsPerExercise) {
        throw new Error(
          `${entryLabel} running cannot contain more than ${maxSetsPerExercise} sets.`,
        )
      }

      if (
        sets?.some(
          (set) =>
            !isRecord(set) ||
            typeof set.distanceKm !== 'number' ||
            !Number.isFinite(set.distanceKm) ||
            set.distanceKm <= 0 ||
            (set.time !== undefined &&
              (typeof set.time !== 'string' ||
                parseDurationSeconds(set.time) === null)),
        )
      ) {
        throw new Error(
          `${entryLabel} running sets need positive distance and valid time.`,
        )
      }

      const running = normalizeRunning({
          distanceKm: entry.running.distanceKm,
          ...(entry.running.time ? { time: entry.running.time } : {}),
          ...(sets && sets.length > 0
            ? {
                sets: sets.map((set) => ({
                  distanceKm: set.distanceKm as number,
                  ...(typeof set.time === 'string' ? { time: set.time } : {}),
                })),
              }
            : {}),
        })

      if (running) {
        importedEntry.exercises = {
          ...(importedEntry.exercises ?? {}),
          [runningExerciseKey]: running,
        }
      }
    }

    if (entry.exercises !== undefined) {
      if (!isRecord(entry.exercises)) {
        throw new Error(`${entryLabel} exercises must be an object.`)
      }

      const exerciseEntries = Object.entries(entry.exercises)

      if (exerciseEntries.length > maxExercisesPerEntry) {
        throw new Error(
          `${entryLabel} cannot contain more than ${maxExercisesPerEntry} exercises.`,
        )
      }

      const exercises: Record<string, ExerciseEntryValue> = {}

      exerciseEntries.forEach(([exerciseKey, value]) => {
        if (!exerciseKey || exerciseKey.length > maxExerciseKeyLength) {
          throw new Error(
            `${entryLabel} exercise keys must contain 1-${maxExerciseKeyLength} characters.`,
          )
        }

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

        if ('distanceKm' in value) {
          const distanceTimeSets = Array.isArray(value.sets)
            ? value.sets
            : undefined

          if (distanceTimeSets && distanceTimeSets.length > maxSetsPerExercise) {
            throw new Error(
              `${entryLabel} exercise "${exerciseKey}" cannot contain more than ${maxSetsPerExercise} sets.`,
            )
          }

          if (
            typeof value.distanceKm !== 'number' ||
            !Number.isFinite(value.distanceKm) ||
            value.distanceKm <= 0
          ) {
            throw new Error(
              `${entryLabel} exercise "${exerciseKey}" distance must be a positive number.`,
            )
          }

          if (
            value.time !== undefined &&
            (typeof value.time !== 'string' ||
              parseDurationSeconds(value.time) === null)
          ) {
            throw new Error(
              `${entryLabel} exercise "${exerciseKey}" time must use mm:ss or h:mm:ss.`,
            )
          }

          if (
            distanceTimeSets?.some(
              (set) =>
                !isRecord(set) ||
                typeof set.distanceKm !== 'number' ||
                !Number.isFinite(set.distanceKm) ||
                set.distanceKm <= 0 ||
                (set.time !== undefined &&
                  (typeof set.time !== 'string' ||
                    parseDurationSeconds(set.time) === null)),
            )
          ) {
            throw new Error(
              `${entryLabel} exercise "${exerciseKey}" sets need positive distance and valid time.`,
            )
          }

          exercises[exerciseKey] = normalizeDistanceTimeExerciseValue(
            value as DistanceTimeExerciseValue,
          )
          return
        }

        const sets = Array.isArray(value.sets) ? value.sets : undefined

        if (sets && sets.length > maxSetsPerExercise) {
          throw new Error(
            `${entryLabel} exercise "${exerciseKey}" cannot contain more than ${maxSetsPerExercise} sets.`,
          )
        }

        if (sets?.some((set) => isRecord(set))) {
          const weightedSets = sets as unknown[]
          const hasInvalidWeightedSet = weightedSets.some(
            (set): boolean =>
              !isRecord(set) ||
              typeof set.reps !== 'number' ||
              !Number.isFinite(set.reps) ||
              set.reps <= 0 ||
              !Number.isInteger(set.reps) ||
              typeof set.weight !== 'number' ||
              !Number.isFinite(set.weight) ||
              set.weight <= 0,
          )

          if (hasInvalidWeightedSet) {
            throw new Error(
              `${entryLabel} exercise "${exerciseKey}" weighted sets need reps and weight.`,
            )
          }

          exercises[exerciseKey] = normalizeWeightedExerciseValue({
            total: typeof value.total === 'number' ? value.total : 0,
            sets: weightedSets as WeightedExerciseSet[],
          } satisfies WeightedExerciseValue)
          return
        }

        const repSets = sets as number[] | undefined
        const hasInvalidSet =
          repSets?.some(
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
          ...(repSets && repSets.length > 0 ? { sets: repSets } : {}),
        })
      })

      if (Object.keys(exercises).length > 0) {
        importedEntry.exercises = {
          ...(importedEntry.exercises ?? {}),
          ...exercises,
        }
      }
    }

    if (!importedEntry.exercises && !importedEntry.notes) {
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

  if (![trainingLogSchemaVersion, 2, 1].includes(value.schemaVersion as number)) {
    return `Unsupported training log schema version. Expected ${trainingLogSchemaVersion}.`
  }

  if (!Array.isArray(value.entries)) {
    return 'Training log file entries must be an array.'
  }

  return validateImportedEntries(value.entries)
}
