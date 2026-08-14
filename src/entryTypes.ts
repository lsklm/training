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
