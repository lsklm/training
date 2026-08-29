import {
  calculatePaceSeconds,
  exerciseTypes,
  getDistanceTimeActivityValue,
  getExerciseSets,
  getWeightedExerciseSets,
  parseDurationSeconds,
  runningExerciseKey,
} from './trainingData.js'
import type {
  DistanceTimeExerciseValue,
  ExerciseType,
  TrainingEntry,
} from './trainingData.js'
import type { GoalSettings } from './appTypes.js'

export const defaultTrainingGoals: GoalSettings = {
  exercises: {
    pushUps: 70,
    crunches: 71,
    pullUps: 10,
  },
  runBenchmark: {
    distanceKm: 3.2,
    distanceToleranceKm: 0.2,
    time: '14:42',
  },
}

export const trainingGoals: GoalSettings = {
  exercises: { ...defaultTrainingGoals.exercises },
  runBenchmark: { ...defaultTrainingGoals.runBenchmark },
}

export const syncTrainingGoals = (nextGoals: GoalSettings) => {
  trainingGoals.exercises = { ...nextGoals.exercises }
  trainingGoals.runBenchmark = { ...nextGoals.runBenchmark }
}

const getTrainingGoalPaceSeconds = (sourceGoals: GoalSettings) => {
  const benchmarkSeconds = parseDurationSeconds(sourceGoals.runBenchmark.time)

  return benchmarkSeconds === null
    ? null
    : Math.round(benchmarkSeconds / sourceGoals.runBenchmark.distanceKm)
}

export const isGoalPace = (
  running: DistanceTimeExerciseValue | undefined,
  sourceGoals: GoalSettings = trainingGoals,
) => {
  const trainingGoalPaceSeconds = getTrainingGoalPaceSeconds(sourceGoals)

  if (!running?.time || trainingGoalPaceSeconds === null) {
    return false
  }

  const paceSeconds = calculatePaceSeconds(running.distanceKm, running.time)
  const distanceDelta = Math.abs(
    running.distanceKm - sourceGoals.runBenchmark.distanceKm,
  )

  return (
    paceSeconds !== null &&
    distanceDelta <= sourceGoals.runBenchmark.distanceToleranceKm &&
    paceSeconds <= trainingGoalPaceSeconds
  )
}

export const getExerciseGoal = (
  exerciseKey: string,
  sourceGoals: GoalSettings = trainingGoals,
) => sourceGoals.exercises[exerciseKey]

export const isExerciseGoal = (
  entry: TrainingEntry,
  exercise: ExerciseType | string,
  sourceGoals: GoalSettings = trainingGoals,
) => {
  const exerciseKey = typeof exercise === 'string' ? exercise : exercise.key

  if (typeof exercise !== 'string' && exercise.kind === 'checkbox') {
    return false
  }

  const exerciseGoal = getExerciseGoal(exerciseKey, sourceGoals)
  const bestExerciseSet =
    typeof exercise !== 'string' && exercise.kind === 'weightedSets'
      ? Math.max(
          ...(getWeightedExerciseSets(entry, exercise.key)?.map(
            (set) => set.weight,
          ) ?? []),
          0,
        )
      : typeof exercise !== 'string' && exercise.kind === 'distanceTime'
        ? (getDistanceTimeActivityValue(entry, exercise)?.distanceKm ?? 0)
        : Math.max(...(getExerciseSets(entry, exerciseKey) ?? []), 0)

  return exerciseGoal !== undefined && bestExerciseSet >= exerciseGoal
}

export const hasEntryGoalHit = (
  entry: TrainingEntry,
  sourceExerciseTypes: ExerciseType[] = exerciseTypes,
  sourceGoals: GoalSettings = trainingGoals,
) => {
  const runningExercise = sourceExerciseTypes.find(
    (exercise) =>
      exercise.key === runningExerciseKey && exercise.kind === 'distanceTime',
  )

  return (
    (runningExercise &&
      isGoalPace(getDistanceTimeActivityValue(entry, runningExercise), sourceGoals)) ||
    sourceExerciseTypes.some((exercise) =>
      isExerciseGoal(entry, exercise, sourceGoals),
    )
  )
}
