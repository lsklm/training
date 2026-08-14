import { normalizeEntry } from './dateSummaries.js'
import {
  getEntryExercises,
  normalizeExerciseEntryValue,
} from './exerciseParsing.js'
import type {
  ImportPreviewRow,
  TrainingEntry,
} from './entryTypes.js'

const getDuplicateKey = (entry: TrainingEntry) => {
  const normalizedEntry = normalizeEntry(entry)
  const exerciseKey = Object.entries(getEntryExercises(normalizedEntry))
    .sort(([firstKey], [secondKey]) => firstKey.localeCompare(secondKey))
    .map(([exerciseKey, value]) => {
      const normalizedValue = normalizeExerciseEntryValue(value)
      return `${exerciseKey}:${JSON.stringify(normalizedValue)}`
    })
    .join(',')

  return [
    normalizedEntry.date,
    normalizedEntry.running?.distanceKm ?? '',
    normalizedEntry.running?.time ?? '',
    JSON.stringify(normalizedEntry.running?.sets ?? []),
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
