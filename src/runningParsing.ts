import {
  formatDurationSeconds,
  parseDurationSeconds,
  sumDistance,
} from './dateSummaries.js'
import { getDistanceTimeExerciseValue } from './exerciseParsing.js'
import {
  runningExerciseKey,
  type ExerciseType,
  type RunningSet,
  type TrainingEntry,
} from './entryTypes.js'

const splitRunParts = (value: string) =>
  value
    .split(/[,+]/)
    .map((part) => part.trim())
    .filter(Boolean)

const sumRunTime = (sets: RunningSet[]) => {
  const seconds = sets.map((set) =>
    set.time ? parseDurationSeconds(set.time) : null,
  )

  return seconds.every((value) => value !== null)
    ? formatDurationSeconds(
        seconds.reduce((total, value) => total + (value ?? 0), 0),
      )
    : undefined
}

export const normalizeRunning = (
  running: TrainingEntry['running'],
): TrainingEntry['running'] => {
  if (!running) {
    return undefined
  }

  const sets =
    running.sets && running.sets.length > 0
      ? running.sets.map((set) => ({
          distanceKm: set.distanceKm,
          ...(set.time ? { time: set.time } : {}),
        }))
      : [
          {
            distanceKm: running.distanceKm,
            ...(running.time ? { time: running.time } : {}),
          },
        ]
  const distanceKm = sets.reduce(
    (total, set) => sumDistance(total, set.distanceKm),
    0,
  )

  if (sets.length === 1) {
    return {
      distanceKm,
      ...(sets[0].time ? { time: sets[0].time } : {}),
    }
  }

  const time = sumRunTime(sets) ?? running.time

  return {
    distanceKm,
    ...(time ? { time } : {}),
    ...(sets.length > 1 ? { sets } : {}),
  }
}

export const parseRunningInput = (
  distanceValue: string,
  timeValue: string,
): TrainingEntry['running'] | string | null => {
  const distances = splitRunParts(distanceValue)
  const times = splitRunParts(timeValue)

  if (distances.length === 0 && times.length === 0) {
    return null
  }

  if (distances.length === 0 || times.length === 0) {
    return 'Add both running distance and time.'
  }

  if (distances.length !== times.length) {
    return 'Running distance and time need the same number of sets.'
  }

  const sets = distances.map<RunningSet | string>((distance, index) => {
    const distanceKm = Number(distance.replace(',', '.'))
    const time = times[index]

    if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
      return 'Running distance must be a positive number.'
    }

    if (!time || parseDurationSeconds(time) === null) {
      return 'Use mm:ss or h:mm:ss for running time.'
    }

    return { distanceKm, time }
  })
  const error = sets.find((set): set is string => typeof set === 'string')

  if (error) {
    return error
  }

  return normalizeRunning({
    distanceKm: 0,
    sets: sets as RunningSet[],
  })
}

export const formatRunningDistanceInput = (
  running: TrainingEntry['running'],
) => {
  const normalizedRunning = normalizeRunning(running)

  return normalizedRunning?.sets
    ?.map((set) => set.distanceKm.toString())
    .join(',') ?? normalizedRunning?.distanceKm.toString() ?? ''
}

export const formatRunningTimeInput = (running: TrainingEntry['running']) => {
  const normalizedRunning = normalizeRunning(running)

  return normalizedRunning?.sets
    ?.map((set) => set.time ?? '')
    .join(',') ?? normalizedRunning?.time ?? ''
}

export const mergeRunning = (
  currentRunning: TrainingEntry['running'],
  nextRunning: TrainingEntry['running'],
) => {
  const normalizedCurrent = normalizeRunning(currentRunning)
  const normalizedNext = normalizeRunning(nextRunning)

  if (!normalizedCurrent) {
    return normalizedNext
  }

  if (!normalizedNext) {
    return normalizedCurrent
  }

  return normalizeRunning({
    distanceKm: 0,
    ...(normalizedCurrent.time || normalizedNext.time
      ? { time: normalizedCurrent.time ?? normalizedNext.time }
      : {}),
    sets: [
      ...(normalizedCurrent.sets ?? [
        {
          distanceKm: normalizedCurrent.distanceKm,
          ...(normalizedCurrent.time ? { time: normalizedCurrent.time } : {}),
        },
      ]),
      ...(normalizedNext.sets ?? [
        {
          distanceKm: normalizedNext.distanceKm,
          ...(normalizedNext.time ? { time: normalizedNext.time } : {}),
        },
      ]),
    ],
  })
}

export const getDistanceTimeActivityValue = (
  entry: TrainingEntry,
  exercise: ExerciseType,
) =>
  getDistanceTimeExerciseValue(entry, exercise.key) ??
  (exercise.key === runningExerciseKey ? normalizeRunning(entry.running) : undefined)
