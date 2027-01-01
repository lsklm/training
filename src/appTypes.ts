import type { ExerciseType, ImportPreviewRow } from './trainingData.js'

export type TrainingForm = {
  date: string
  runningDistance: string
  runningTime: string
  exercises: Record<string, string>
  notes: string
}

export type PeriodTotals = {
  distance: number
  runTimeSeconds: number
  distanceTime: Record<
    string,
    {
      distance: number
      runTimeSeconds: number
    }
  >
  exercises: Record<string, number>
}

export type PersonalBestItem = {
  label: string
  value: string
  date: string
}

export type PersonalBest = {
  key: string
  label: string
  value?: string
  date: string
  items?: PersonalBestItem[]
}

export type GoalSettings = {
  exercises: Record<string, number>
  runBenchmark: {
    distanceKm: number
    distanceToleranceKm: number
    time: string
  }
}

export type Theme = 'light' | 'dark'
export type PersonalBestMode = 'set' | 'total'
export type ChartRange = 7 | 30 | 90
export type ChartAggregation = 'day' | 'week' | 'month'
export type RunningTrendMetric = 'distance' | 'pace'
export type RunningTrendRange = 'all' | 'year'

export type UserPreferences = {
  theme: Theme
  personalBestMode: PersonalBestMode
  personalBestVisibility: Record<string, boolean>
  totalsVisibility: Record<string, boolean>
  logVisibility: Record<string, boolean>
  chartRange: ChartRange
  chartAggregation: ChartAggregation
  runningTrendRange: RunningTrendRange
  showOnlyGoalRows: boolean
  logStartDate: string
}

export type ChartMetric = {
  key: string
  label: string
  unit: string
  className: string
  color?: string
  type: 'distance' | 'exercise'
}

export type SaveStatus = {
  type: 'saving' | 'saved' | 'error'
  message: string
} | null

export type SaveEntriesOptions = {
  backupReason?: 'import' | 'delete' | 'clear' | 'restore' | 'manual'
}

export type TrainingLogBackup = {
  fileName: string
  reason: 'import' | 'delete' | 'clear' | 'restore' | 'manual'
  createdAt: string
  size: number
}

export type ImportPreview = {
  fileName: string
  rows: ImportPreviewRow[]
  exerciseTypes: ExerciseType[] | null
  sourceText: string | null
  discoveredExerciseKeys: string[]
}

export type ImportPreviewCounts = {
  add: number
  merge: number
  skip: number
}
