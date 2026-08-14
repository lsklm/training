import { useMemo, useState } from 'react'
import type { ChangeEvent } from 'react'
import { formatBackupDate } from './formatters.js'
import {
  buildImportPreviewRows,
  createTrainingLogFile,
  parseCsvEntries,
  validateTrainingLogFile,
} from './trainingData.js'
import type { ExerciseType, TrainingEntry } from './trainingData.js'
import type {
  ImportPreview,
  ImportPreviewCounts,
  SaveEntriesOptions,
  SaveStatus,
} from './appTypes.js'

type SaveEntries = (
  nextEntries: TrainingEntry[],
  options?: SaveEntriesOptions,
) => Promise<void>

type UseImportExportOptions = {
  entries: TrainingEntry[]
  saveEntries: SaveEntries
  setSaveStatus: (status: SaveStatus) => void
  saveExerciseTypes: (exerciseTypes: ExerciseType[]) => void
}

const emptyImportPreviewCounts = (): ImportPreviewCounts => ({
  add: 0,
  merge: 0,
  skip: 0,
})

const looksLikeCsv = (fileName: string, fileType: string, fileText: string) => {
  if (fileName.toLowerCase().endsWith('.csv') || fileType === 'text/csv') {
    return true
  }

  const trimmedText = fileText.trimStart()

  if (trimmedText.startsWith('{') || trimmedText.startsWith('[')) {
    return false
  }

  const firstNonEmptyLine = fileText
    .split(/\r?\n/)
    .find((line) => line.trim() !== '')

  return Boolean(firstNonEmptyLine?.includes(',') || firstNonEmptyLine?.includes(';'))
}

export function useImportExport({
  entries,
  saveEntries,
  setSaveStatus,
  saveExerciseTypes,
}: UseImportExportOptions) {
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null)

  const importPreviewCounts = useMemo(
    () =>
      importPreview
        ? importPreview.rows.reduce<ImportPreviewCounts>((counts, row) => {
            counts[row.action] += 1
            return counts
          }, emptyImportPreviewCounts())
        : emptyImportPreviewCounts(),
    [importPreview],
  )
  const importRowsToWrite =
    importPreviewCounts.add + importPreviewCounts.merge

  const exportEntries = () => {
    const backup = new Blob(
      [`${JSON.stringify(createTrainingLogFile(entries), null, 2)}\n`],
      {
        type: 'application/json',
      },
    )
    const backupUrl = URL.createObjectURL(backup)
    const downloadLink = document.createElement('a')

    downloadLink.href = backupUrl
    downloadLink.download = `training-log-backup-${formatBackupDate()}.json`
    downloadLink.click()
    URL.revokeObjectURL(backupUrl)
  }

  const importEntries = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file) {
      return
    }

    try {
      const fileText = await file.text()
      let nextExerciseTypes: ExerciseType[] | null = null
      const importedEntries =
        looksLikeCsv(file.name, file.type, fileText)
          ? parseCsvEntries(fileText, {
              onExerciseTypesChanged: (changedExerciseTypes) => {
                nextExerciseTypes = changedExerciseTypes
              },
            })
          : validateTrainingLogFile(JSON.parse(fileText) as unknown)

      if (typeof importedEntries === 'string') {
        setSaveStatus({
          type: 'error',
          message: importedEntries,
        })
        return
      }

      if (nextExerciseTypes) {
        saveExerciseTypes(nextExerciseTypes)
      }

      setImportPreview({
        fileName: file.name,
        rows: buildImportPreviewRows(entries, importedEntries),
      })
    } catch (importError) {
      setSaveStatus({
        type: 'error',
        message:
          importError instanceof Error
            ? importError.message
            : 'Could not import this JSON file.',
      })
    }
  }

  const confirmImport = () => {
    if (!importPreview) {
      return
    }

    const entriesToImport = importPreview.rows
      .filter((row) => row.action !== 'skip')
      .map((row) => row.entry)

    if (entriesToImport.length === 0) {
      setImportPreview(null)
      setSaveStatus({
        type: 'error',
        message: 'Import contains only duplicate rows. Nothing was imported.',
      })
      return
    }

    void saveEntries([...entries, ...entriesToImport], {
      backupReason: 'import',
    })
    setImportPreview(null)
  }

  return {
    importPreview,
    importPreviewCounts,
    importRowsToWrite,
    setImportPreview,
    exportEntries,
    importEntries,
    confirmImport,
  }
}
