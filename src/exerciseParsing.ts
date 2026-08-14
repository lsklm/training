import type {
  ExerciseEntryValue,
  ExerciseValue,
  TrainingEntry,
} from './entryTypes.js'

const sumExerciseSets = (sets: number[]) =>
  sets.reduce((total, setValue) => total + setValue, 0)

export const normalizeExerciseValue = (value: ExerciseEntryValue) => {
  if (typeof value === 'number') {
    return { total: value }
  }

  if (value.sets && value.sets.length > 0) {
    return {
      total: sumExerciseSets(value.sets),
      sets: [...value.sets],
    }
  }

  return { total: value.total }
}

export const parseExerciseInput = (value: string): ExerciseValue | string | null => {
  const trimmedValue = value.trim()

  if (!trimmedValue) {
    return null
  }

  const parts = trimmedValue.split(',').map((part) => part.trim())

  if (parts.some((part) => part === '')) {
    return 'Use whole numbers like 40 or sets like 5,6,7,8.'
  }

  const parsedParts = parts.map(Number)
  const hasInvalidPart = parsedParts.some(
    (part) => !Number.isInteger(part) || part < 0,
  )

  if (hasInvalidPart) {
    return 'Exercise counts and sets must be whole numbers.'
  }

  if (parsedParts.length === 1) {
    return { sets: parsedParts, total: parsedParts[0] }
  }

  return {
    sets: parsedParts,
    total: sumExerciseSets(parsedParts),
  }
}

export const getEntryExercises = (entry: TrainingEntry) => {
  return { ...(entry.exercises ?? {}) }
}

export const getExerciseValue = (
  source: { exercises?: TrainingEntry['exercises'] },
  exerciseKey: string,
) => {
  const value = source.exercises?.[exerciseKey]

  return value ? normalizeExerciseValue(value).total : 0
}

export const getExerciseSets = (
  source: { exercises?: TrainingEntry['exercises'] },
  exerciseKey: string,
) => {
  const value = source.exercises?.[exerciseKey]

  return value ? normalizeExerciseValue(value).sets : undefined
}
