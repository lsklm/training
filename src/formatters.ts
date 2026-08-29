import {
  calculatePaceSeconds,
  dateKeyFromDate,
  formatDurationSeconds,
  getDistanceTimeExerciseValue,
  getDistanceTimeActivityValue,
  getExerciseValue,
  getWeightedExerciseSets,
  parseEntryDate,
} from './trainingData.js'
import type { ExerciseType, TrainingEntry } from './trainingData.js'

export const today = () => dateKeyFromDate(new Date())

export const formatPace = (distanceKm: number, time: string) => {
  const seconds = calculatePaceSeconds(distanceKm, time)

  if (seconds === null) {
    return ''
  }

  return `${formatDurationSeconds(seconds)} /km`
}

export const formatPaceSeconds = (seconds: number) =>
  `${formatDurationSeconds(Math.round(seconds))} /km`

export const formatChartDate = (date: string) => {
  const parsedDate = parseEntryDate(date)
  const day = String(parsedDate.getDate()).padStart(2, '0')
  const month = String(parsedDate.getMonth() + 1).padStart(2, '0')
  return `${day}.${month}`
}

export const formatTrendDate = (date: string) => {
  const parsedDate = parseEntryDate(date)
  const day = String(parsedDate.getDate()).padStart(2, '0')
  const month = String(parsedDate.getMonth() + 1).padStart(2, '0')
  return `${day}.${month}.${parsedDate.getFullYear()}`
}

export const formatDate = (date: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(parseEntryDate(date))

export const formatBackupDate = () => today().replaceAll('-', '')

export const formatStatValue = (value: number, unit: string) =>
  `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`

export const formatRunningDetails = (running: TrainingEntry['running']) =>
  running?.sets && running.sets.length > 1
    ? `Runs: ${running.sets
        .map(
          (set) =>
            `${formatStatValue(set.distanceKm, 'km')}${
              set.time ? ` ${set.time}` : ''
            }`,
        )
        .join(', ')}`
    : ''

export const formatDistanceTimeDetails = (
  source: TrainingEntry,
  exercise: ExerciseType,
) => {
  const distanceTime = getDistanceTimeActivityValue(source, exercise)

  return distanceTime?.sets && distanceTime.sets.length > 1
    ? `Sets: ${distanceTime.sets
        .map(
          (set) =>
            `${formatStatValue(set.distanceKm, 'km')}${
              set.time ? ` ${set.time}` : ''
            }`,
        )
        .join(', ')}`
    : ''
}

export const formatDistanceTimeDistance = (
  source: TrainingEntry,
  exercise: ExerciseType,
) => {
  const distanceTime = getDistanceTimeActivityValue(source, exercise)

  return distanceTime ? formatStatValue(distanceTime.distanceKm, 'km') : ''
}

export const formatDistanceTimeTime = (
  source: TrainingEntry,
  exercise: ExerciseType,
) => getDistanceTimeActivityValue(source, exercise)?.time ?? ''

export const formatDistanceTimePace = (
  source: TrainingEntry,
  exercise: ExerciseType,
) => {
  const distanceTime = getDistanceTimeActivityValue(source, exercise)

  return distanceTime?.time
    ? formatPace(distanceTime.distanceKm, distanceTime.time)
    : ''
}

export const formatExerciseSets = (sets?: number[]) =>
  sets && sets.length > 1 ? `Sets: ${sets.join(', ')}` : ''

export const formatExerciseDetails = (
  source: { exercises?: TrainingEntry['exercises'] },
  exercise: ExerciseType,
  sets?: number[],
) => {
  if (exercise.kind === 'weightedSets') {
    const weightedSets = getWeightedExerciseSets(source, exercise.key)

    return weightedSets && weightedSets.length > 0
      ? `Sets: ${weightedSets
          .map((set) => `${set.reps} x ${set.weight}`)
          .join(', ')}`
      : ''
  }

  return formatExerciseSets(sets)
}

export const formatExerciseDisplayValue = (
  source: { exercises?: TrainingEntry['exercises'] },
  exercise: ExerciseType,
) => {
  if (exercise.kind === 'distanceTime') {
    const distanceTime = getDistanceTimeExerciseValue(source, exercise.key)

    return distanceTime
      ? `${formatStatValue(distanceTime.distanceKm, 'km')}${
          distanceTime.time ? ` ${distanceTime.time}` : ''
        }`
      : ''
  }

  if (exercise.kind === 'checkbox') {
    return getExerciseValue(source, exercise.key) > 0 ? 'Yes' : ''
  }

  const value = getExerciseValue(source, exercise.key)

  return value
    ? formatStatValue(value, exercise.kind === 'weightedSets' ? 'kg' : '')
    : ''
}

export const formatChartBarValue = (value: number, unit: string) =>
  unit
    ? value.toLocaleString(undefined, { maximumFractionDigits: 1 })
    : Math.round(value).toLocaleString()
