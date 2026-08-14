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
}

export const defaultExerciseTypes: ExerciseType[] = [
  { key: 'pushUps', label: 'Push-ups' },
  { key: 'crunches', label: 'Crunches' },
  { key: 'pullUps', label: 'Pull-ups' },
]

export const exerciseTypes: ExerciseType[] = [...defaultExerciseTypes]
