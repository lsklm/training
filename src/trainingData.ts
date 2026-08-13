export type TrainingEntry = {
  id: string
  date: string
  running?: {
    distanceKm: number
    time?: string
  }
  exercises?: Record<string, ExerciseEntryValue>
  notes?: string
}

export type ExerciseValue = {
  total: number
  sets?: number[]
}

export type ExerciseEntryValue = number | ExerciseValue

export const trainingLogSchemaVersion = 2

export type TrainingLogFile = {
  schemaVersion: typeof trainingLogSchemaVersion
  entries: TrainingEntry[]
}

export type ImportPreviewAction = 'add' | 'merge' | 'skip'

export type ImportPreviewRow = {
  action: ImportPreviewAction
  entry: TrainingEntry
}

export type ExerciseType = {
  key: string
  label: string
  className: string
}

export const exerciseTypes: ExerciseType[] = [
  { key: 'pushUps', label: 'Push-ups', className: 'pushups' },
  { key: 'crunches', label: 'Crunches', className: 'crunches' },
  { key: 'pullUps', label: 'Pull-ups', className: 'pullups' },
]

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

const sumExerciseSets = (sets: number[]) =>
  sets.reduce((total, setValue) => total + setValue, 0)

export const normalizeExerciseValue = (value: number | ExerciseValue) => {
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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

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

export const parseCsvEntries = (csvText: string): TrainingEntry[] => {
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

        return [[exercise.key, { total: count }]]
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

const getDuplicateKey = (entry: TrainingEntry) => {
  const normalizedEntry = normalizeEntry(entry)
  const exerciseKey = Object.entries(getEntryExercises(normalizedEntry))
    .sort(([firstKey], [secondKey]) => firstKey.localeCompare(secondKey))
    .map(([exerciseKey, value]) => {
      const normalizedValue = normalizeExerciseValue(value)
      return `${exerciseKey}:${normalizedValue.total}:${normalizedValue.sets?.join(',') ?? ''}`
    })
    .join(',')

  return [
    normalizedEntry.date,
    normalizedEntry.running?.distanceKm ?? '',
    normalizedEntry.running?.time ?? '',
    exerciseKey,
    normalizedEntry.notes ?? '',
  ].join('|')
}

export const buildImportPreviewRows = (
  existingEntries: TrainingEntry[],
  importedEntries: TrainingEntry[],
) => {
  const seenDuplicateKeys = new Set<string>()
  const seenDates = new Set<string>()

  existingEntries.forEach((entry) => {
    seenDuplicateKeys.add(getDuplicateKey(entry))
    seenDates.add(entry.date)
  })

  return importedEntries.map<ImportPreviewRow>((entry) => {
    const normalizedEntry = normalizeEntry(entry)
    const duplicateKey = getDuplicateKey(entry)

    if (seenDuplicateKeys.has(duplicateKey)) {
      return {
        action: 'skip',
        entry: normalizedEntry,
      }
    }

    const action = seenDates.has(normalizedEntry.date) ? 'merge' : 'add'
    seenDuplicateKeys.add(duplicateKey)
    seenDates.add(normalizedEntry.date)

    return {
      action,
      entry: normalizedEntry,
    }
  })
}

export const findDuplicateImportEntries = (
  existingEntries: TrainingEntry[],
  importedEntries: TrainingEntry[],
) =>
  buildImportPreviewRows(existingEntries, importedEntries)
    .filter((row) => row.action === 'skip')
    .map((row) => row.entry)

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
