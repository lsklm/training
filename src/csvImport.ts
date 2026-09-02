import { isValidDateKey, sumDistance } from './dateSummaries.js'
import { normalizeExerciseValue, parseExerciseInput } from './exerciseParsing.js'
import { parseRunningInput } from './runningParsing.js'
import { validateImportedEntries } from './trainingValidation.js'
import {
  exerciseTypes,
  runningExerciseKey,
  type ExerciseKind,
  type ExerciseType,
  type TrainingEntry,
} from './entryTypes.js'
import {
  maxCsvColumns,
  maxExerciseLabelLength,
  maxExerciseTypes,
  maxTrainingEntries,
  maxTrainingLogFileBytes,
} from './dataLimits.js'

const parseDistanceOnlyRunning = (value: string): TrainingEntry['running'] | null => {
  const distances = value.split('+').map((part) => Number(part.trim()))

  if (
    distances.length === 0 ||
    distances.some((distance) => !Number.isFinite(distance) || distance <= 0)
  ) {
    return null
  }

  return {
    distanceKm: distances.reduce((total, distance) => sumDistance(total, distance), 0),
    ...(distances.length > 1
      ? { sets: distances.map((distanceKm) => ({ distanceKm })) }
      : {}),
  }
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

  existingKeys.add(key)
  return key
}

const parseCsvRows = (csvText: string) => {
  if (new TextEncoder().encode(csvText).byteLength > maxTrainingLogFileBytes) {
    throw new Error('Import file must be 2 MiB or smaller.')
  }

  const firstLine = csvText.split('\n')[0] ?? ''
  const delimiter = firstLine.includes('\t')
    ? '\t'
    : firstLine.includes(';')
      ? ';'
      : ','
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
      if (currentRow.length >= maxCsvColumns) {
        throw new Error(`CSV cannot contain more than ${maxCsvColumns} columns.`)
      }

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
        if (rows.length > maxTrainingEntries) {
          throw new Error(
            `CSV cannot contain more than ${maxTrainingEntries} entries.`,
          )
        }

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

  if (rows.length > maxTrainingEntries + 1) {
    throw new Error(`CSV cannot contain more than ${maxTrainingEntries} entries.`)
  }

  return rows
}

const inferExerciseKind = (values: string[]): ExerciseKind => {
  if (
    values.some(
      (value) =>
        /[()*]/.test(value) &&
        typeof parseExerciseInput(value, 'weightedSets') !== 'string',
    )
  ) {
    return 'weightedSets'
  }

  if (
    values.some(
      (value) =>
        value.includes(':') &&
        typeof parseExerciseInput(value, 'distanceTime') !== 'string',
    )
  ) {
    return 'distanceTime'
  }

  return 'sets'
}

const discoverExerciseTypes = (
  headers: string[],
  rows: string[][],
  sourceExerciseTypes: ExerciseType[],
) => {
  const configuredHeaderKeys = new Set(
    sourceExerciseTypes.flatMap((exercise) => [
      normalizeHeader(exercise.label),
      normalizeHeader(exercise.key),
    ]),
  )
  const reservedHeaderKeys = new Set(
    ['', 'date', 'runkm', 'rundistance', 'distance', 'time', 'runtime', 'notes', 'note'],
  )
  const existingKeys = new Set(sourceExerciseTypes.map((exercise) => exercise.key))

  return headers.flatMap<ExerciseType>((header, index) => {
    const normalizedHeader = normalizeHeader(header)

    if (
      reservedHeaderKeys.has(normalizedHeader) ||
      configuredHeaderKeys.has(normalizedHeader)
    ) {
      return []
    }

    if (header.length > maxExerciseLabelLength) {
      throw new Error(
        `CSV exercise labels cannot exceed ${maxExerciseLabelLength} characters.`,
      )
    }

    const values = rows
      .map((row) => (row[index] ?? '').trim())
      .filter((value) => value !== '')

    if (values.length === 0) {
      return []
    }

    return [
      {
        key: createExerciseKey(header, existingKeys),
        label: header.trim(),
        kind: inferExerciseKind(values),
      },
    ]
  })
}

const parseCsvSetsValue = (rawExerciseValue: string) => {
  const count = parseCsvNumber(rawExerciseValue)

  if (count !== null && Number.isInteger(count) && count >= 0) {
    return { total: count }
  }

  const parts = rawExerciseValue
    .split(/[+,]/)
    .map((part) => part.trim())
    .filter(Boolean)
  let hasInvalidSetPart = false
  const sets = parts.flatMap<number>((part) => {
    const repeatedSetMatch = /^(\d+)\s*\*\s*(\d+)$/.exec(part)

    if (!repeatedSetMatch) {
      const parsedSet = Number(part)

      if (Number.isInteger(parsedSet) && parsedSet >= 0) {
        return [parsedSet]
      }

      hasInvalidSetPart = true
      return []
    }

    const first = Number(repeatedSetMatch[1])
    const second = Number(repeatedSetMatch[2])
    const setCount = Math.min(first, second)
    const reps = Math.max(first, second)

    if (setCount > 0 && setCount <= 20) {
      return Array.from({ length: setCount }, () => reps)
    }

    hasInvalidSetPart = true
    return []
  })

  if (hasInvalidSetPart || sets.length === 0) {
    return 'Exercise counts and sets must be whole numbers.'
  }

  return {
    total: sets.reduce((total, set) => total + set, 0),
    sets,
  }
}

const parseCsvExerciseValue = (
  rawExerciseValue: string,
  exercise: ExerciseType,
) => {
  if (exercise.kind === 'checkbox') {
    return parseExerciseInput(rawExerciseValue, exercise.kind)
  }

  if (exercise.kind === 'sets') {
    return parseCsvSetsValue(rawExerciseValue)
  }

  const count = parseCsvNumber(rawExerciseValue)

  if (count !== null && Number.isInteger(count) && count >= 0) {
    return { total: count }
  }

  return parseExerciseInput(rawExerciseValue, exercise.kind)
}

export const parseCsvEntries = (
  csvText: string,
  options?: {
    sourceExerciseTypes?: ExerciseType[]
    onExerciseTypesDiscovered?: (discoveredExerciseTypes: ExerciseType[]) => void
    onExerciseTypesChanged?: (nextExerciseTypes: ExerciseType[]) => void
  },
): TrainingEntry[] => {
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
  const baseExerciseTypes = options?.sourceExerciseTypes ?? exerciseTypes
  const discoveredExerciseTypes = discoverExerciseTypes(
    headers,
    rows,
    baseExerciseTypes,
  )
  const sourceExerciseTypes = [...baseExerciseTypes, ...discoveredExerciseTypes]

  if (sourceExerciseTypes.length > maxExerciseTypes) {
    throw new Error(
      `CSV cannot contain more than ${maxExerciseTypes} exercise types.`,
    )
  }

  if (discoveredExerciseTypes.length > 0) {
    options?.onExerciseTypesDiscovered?.(discoveredExerciseTypes)
  }
  if (discoveredExerciseTypes.length > 0) {
    options?.onExerciseTypesChanged?.(sourceExerciseTypes)
  }

  const parsedEntries = rows.flatMap((row, index) => {
    const entryLabel = `CSV row ${index + 2}`
    const date = parseImportedDate(row[dateIndex] ?? '')

    if (!date) {
      throw new Error(`${entryLabel} needs a date like 2.01.2025 or 2025-01-02.`)
    }

    const importedEntry: TrainingEntry = {
      id: crypto.randomUUID(),
      date,
    }
    const distanceValue =
      distanceIndex !== undefined ? (row[distanceIndex] ?? '').trim() : ''
    const normalizedDistanceValue =
      distanceValue.includes('+') || distanceValue.includes('.')
        ? distanceValue
        : distanceValue.replace(',', '.')
    const time = timeIndex !== undefined ? (row[timeIndex] ?? '').trim() : ''

    if (distanceValue || time) {
      const running = time
        ? parseRunningInput(normalizedDistanceValue, time)
        : parseDistanceOnlyRunning(normalizedDistanceValue)

      if (typeof running === 'string' || !running) {
        throw new Error(
          `${entryLabel} ${
            typeof running === 'string'
              ? running
              : 'running distance and time are required.'
          }`,
        )
      }

      importedEntry.exercises = {
        ...(importedEntry.exercises ?? {}),
        [runningExerciseKey]: running,
      }
    }

    const exercises = Object.fromEntries(
      sourceExerciseTypes.flatMap((exercise) => {
        const exerciseIndex = getColumnIndex([exercise.label, exercise.key])
        const rawExerciseValue =
          exerciseIndex !== undefined ? (row[exerciseIndex] ?? '').trim() : ''

        if (!rawExerciseValue) {
          return []
        }

        const parsedExercise = parseCsvExerciseValue(rawExerciseValue, exercise)

        if (typeof parsedExercise === 'string') {
          throw new Error(`${entryLabel} ${exercise.label}: ${parsedExercise}`)
        }

        if (!parsedExercise || normalizeExerciseValue(parsedExercise).total <= 0) {
          return []
        }

        return [[exercise.key, parsedExercise]]
      }),
    )

    if (Object.keys(exercises).length > 0) {
      importedEntry.exercises = {
        ...(importedEntry.exercises ?? {}),
        ...exercises,
      }
    }

    const notes = notesIndex !== undefined ? (row[notesIndex] ?? '').trim() : ''
    if (notes) {
      importedEntry.notes = notes
    }

    if (!importedEntry.exercises && !importedEntry.notes) {
      return []
    }

    return [importedEntry]
  })

  const validatedEntries = validateImportedEntries(parsedEntries)

  if (typeof validatedEntries === 'string') {
    throw new Error(validatedEntries)
  }

  return validatedEntries
}
