export type TrainingEntry = {
  id: string
  date: string
  running?: {
    distanceKm: number
    time?: string
    sets?: RunningSet[]
  }
  exercises?: Record<string, ExerciseEntryValue>
  notes?: string
}

export type RunningSet = {
  distanceKm: number
  time?: string
}

export type ExerciseKind = 'sets' | 'weightedSets' | 'distanceTime' | 'checkbox'

export type ExerciseValue = {
  total: number
  sets?: number[]
}

export type WeightedExerciseSet = {
  reps: number
  weight: number
}

export type WeightedExerciseValue = {
  total: number
  sets: WeightedExerciseSet[]
}

export type DistanceTimeExerciseValue = {
  distanceKm: number
  time?: string
  sets?: RunningSet[]
}

export type ExerciseEntryValue =
  | number
  | ExerciseValue
  | WeightedExerciseValue
  | DistanceTimeExerciseValue

export const trainingLogSchemaVersion = 3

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
  kind: ExerciseKind
  showTrend?: boolean
}

export const runningExerciseKey = 'running'

export const isRunningExercise = (exercise: Pick<ExerciseType, 'key'>) =>
  exercise.key === runningExerciseKey

export const getNonRunningExerciseTypes = (sourceExerciseTypes: ExerciseType[]) =>
  sourceExerciseTypes.filter(
    (exercise) => !isRunningExercise(exercise) || exercise.kind !== 'distanceTime',
  )

export const defaultExerciseTypes: ExerciseType[] = [
  {
    key: runningExerciseKey,
    label: 'Running',
    kind: 'distanceTime',
    showTrend: true,
  },
  { key: 'pushUps', label: 'Push-ups', kind: 'sets' },
  { key: 'crunches', label: 'Crunches', kind: 'sets' },
  { key: 'pullUps', label: 'Pull-ups', kind: 'sets' },
]

export const exerciseTypes: ExerciseType[] = [...defaultExerciseTypes]
