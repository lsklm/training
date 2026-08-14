import {
  calculatePaceSeconds,
  exerciseTypes,
  getExerciseSets,
  parseDurationSeconds,
} from './trainingData.js'
import type { TrainingEntry } from './trainingData.js'

export const trainingGoals = {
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

const trainingGoalPaceSeconds = (() => {
  const benchmarkSeconds = parseDurationSeconds(trainingGoals.runBenchmark.time)

  return benchmarkSeconds === null
    ? null
    : Math.round(benchmarkSeconds / trainingGoals.runBenchmark.distanceKm)
})()

export const isGoalPace = (running: TrainingEntry['running']) => {
  if (!running?.time || trainingGoalPaceSeconds === null) {
    return false
  }

  const paceSeconds = calculatePaceSeconds(running.distanceKm, running.time)
  const distanceDelta = Math.abs(
    running.distanceKm - trainingGoals.runBenchmark.distanceKm,
  )

  return (
    paceSeconds !== null &&
    distanceDelta <= trainingGoals.runBenchmark.distanceToleranceKm &&
    paceSeconds <= trainingGoalPaceSeconds
  )
}

export const getExerciseGoal = (exerciseKey: string) =>
  trainingGoals.exercises[exerciseKey as keyof typeof trainingGoals.exercises]

export const isExerciseGoal = (entry: TrainingEntry, exerciseKey: string) => {
  const exerciseGoal = getExerciseGoal(exerciseKey)
  const bestExerciseSet = Math.max(...(getExerciseSets(entry, exerciseKey) ?? []), 0)

  return exerciseGoal !== undefined && bestExerciseSet >= exerciseGoal
}

export const hasEntryGoalHit = (entry: TrainingEntry) =>
  isGoalPace(entry.running) ||
  exerciseTypes.some((exercise) => isExerciseGoal(entry, exercise.key))
