import { parseDurationSeconds, isValidDateKey } from './dateSummaries.js'
import { exerciseTypes, type TrainingEntry } from './entryTypes.js'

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
