import type { GoalSettings, UserPreferences } from './appTypes.js'
import { defaultTrainingGoals } from './goals.js'
import type { ExerciseType } from './trainingData.js'
import { defaultExerciseTypes } from './trainingData.js'

export const trainingSettingsSchemaVersion = 1

export type TrainingSettingsFile = {
  schemaVersion: typeof trainingSettingsSchemaVersion
  userPreferences: UserPreferences
  exerciseTypes: ExerciseType[]
  goalSettings: GoalSettings
}

export const defaultUserPreferences: UserPreferences = {
  theme: 'light',
  personalBestMode: 'set',
  personalBestVisibility: {},
  totalsVisibility: {},
  chartRange: 30,
  chartAggregation: 'day',
  runningTrendRange: 'all',
  showOnlyGoalRows: false,
  logStartDate: '',
}

export const createTrainingSettingsFile = ({
  userPreferences = defaultUserPreferences,
  exerciseTypes = defaultExerciseTypes,
  goalSettings = defaultTrainingGoals,
}: Partial<Omit<TrainingSettingsFile, 'schemaVersion'>> = {}): TrainingSettingsFile => ({
  schemaVersion: trainingSettingsSchemaVersion,
  userPreferences,
  exerciseTypes,
  goalSettings,
})

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isExerciseType = (value: unknown): value is ExerciseType => {
  if (!isRecord(value)) {
    return false
  }

  return (
    typeof value.key === 'string' &&
    value.key.trim() !== '' &&
    typeof value.label === 'string' &&
    value.label.trim() !== '' &&
    (value.kind === undefined ||
      value.kind === 'sets' ||
      value.kind === 'weightedSets' ||
      value.kind === 'distanceTime' ||
      value.kind === 'checkbox')
  )
}

export const normalizeExerciseTypes = (value: unknown): ExerciseType[] => {
  if (!Array.isArray(value)) {
    throw new Error('Settings exercise types must be an array.')
  }

  const exerciseKeys = new Set<string>()
  const exerciseTypes = value.flatMap((exercise) => {
    if (!isExerciseType(exercise) || exerciseKeys.has(exercise.key)) {
      return []
    }

    exerciseKeys.add(exercise.key)
    return [
      {
        key: exercise.key.trim(),
        label: exercise.label.trim(),
        kind: exercise.kind ?? 'sets',
        showTrend:
          exercise.kind === 'distanceTime' && exercise.showTrend === true,
      },
    ]
  })

  if (exerciseTypes.length === 0) {
    throw new Error('Settings must include at least one exercise type.')
  }

  return exerciseTypes
}

export const normalizeGoalSettings = (value: unknown): GoalSettings => {
  if (!isRecord(value) || !isRecord(value.exercises) || !isRecord(value.runBenchmark)) {
    throw new Error('Settings goal configuration is invalid.')
  }

  const distanceKm = value.runBenchmark.distanceKm
  const distanceToleranceKm = value.runBenchmark.distanceToleranceKm
  const time = value.runBenchmark.time

  if (
    typeof distanceKm !== 'number' ||
    !Number.isFinite(distanceKm) ||
    distanceKm <= 0 ||
    typeof distanceToleranceKm !== 'number' ||
    !Number.isFinite(distanceToleranceKm) ||
    distanceToleranceKm < 0 ||
    typeof time !== 'string'
  ) {
    throw new Error('Settings running goal configuration is invalid.')
  }

  return {
    exercises: Object.fromEntries(
      Object.entries(value.exercises).flatMap(([key, goal]) =>
        typeof goal === 'number' &&
        Number.isFinite(goal) &&
        goal >= 0 &&
        Number.isInteger(goal)
          ? [[key, goal]]
          : [],
      ),
    ),
    runBenchmark: {
      distanceKm,
      distanceToleranceKm,
      time,
    },
  }
}

export const normalizeUserPreferences = (
  value: unknown,
  fallbackPreferences = defaultUserPreferences,
): UserPreferences => {
  if (!isRecord(value)) {
    throw new Error('Settings user preferences are invalid.')
  }

  return {
    theme:
      value.theme === 'light' || value.theme === 'dark'
        ? value.theme
        : fallbackPreferences.theme,
    personalBestMode:
      value.personalBestMode === 'set' || value.personalBestMode === 'total'
        ? value.personalBestMode
        : fallbackPreferences.personalBestMode,
    personalBestVisibility: isRecord(value.personalBestVisibility)
      ? Object.fromEntries(
          Object.entries(value.personalBestVisibility).filter(
            (entry): entry is [string, boolean] =>
              typeof entry[1] === 'boolean',
          ),
        )
      : fallbackPreferences.personalBestVisibility,
    totalsVisibility: isRecord(value.totalsVisibility)
      ? Object.fromEntries(
          Object.entries(value.totalsVisibility).filter(
            (entry): entry is [string, boolean] =>
              typeof entry[1] === 'boolean',
          ),
        )
      : fallbackPreferences.totalsVisibility,
    chartRange:
      value.chartRange === 7 || value.chartRange === 30 || value.chartRange === 90
        ? value.chartRange
        : fallbackPreferences.chartRange,
    chartAggregation:
      value.chartAggregation === 'day' ||
      value.chartAggregation === 'week' ||
      value.chartAggregation === 'month'
        ? value.chartAggregation
        : fallbackPreferences.chartAggregation,
    runningTrendRange:
      value.runningTrendRange === 'all' || value.runningTrendRange === 'year'
        ? value.runningTrendRange
        : fallbackPreferences.runningTrendRange,
    showOnlyGoalRows:
      typeof value.showOnlyGoalRows === 'boolean'
        ? value.showOnlyGoalRows
        : fallbackPreferences.showOnlyGoalRows,
    logStartDate:
      typeof value.logStartDate === 'string'
        ? value.logStartDate
        : fallbackPreferences.logStartDate,
  }
}

export const validateTrainingSettingsFile = (
  value: unknown,
  fallbackPreferences = defaultUserPreferences,
) => {
  if (!isRecord(value)) {
    throw new Error('Settings file must be an object.')
  }

  if (value.schemaVersion !== trainingSettingsSchemaVersion) {
    throw new Error(
      `Unsupported settings schema version. Expected ${trainingSettingsSchemaVersion}.`,
    )
  }

  return createTrainingSettingsFile({
    userPreferences: normalizeUserPreferences(
      value.userPreferences,
      fallbackPreferences,
    ),
    exerciseTypes: normalizeExerciseTypes(value.exerciseTypes),
    goalSettings: normalizeGoalSettings(value.goalSettings),
  })
}
