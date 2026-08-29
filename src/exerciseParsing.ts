import type {
  DistanceTimeExerciseValue,
  ExerciseEntryValue,
  ExerciseKind,
  ExerciseValue,
  RunningSet,
  TrainingEntry,
  WeightedExerciseSet,
  WeightedExerciseValue,
} from './entryTypes.js'

const sumExerciseSets = (sets: number[]) =>
  sets.reduce((total, setValue) => total + setValue, 0)

const sumWeightedSets = (sets: WeightedExerciseSet[]) =>
  sets.reduce((total, setValue) => total + setValue.reps, 0)

const sumWeightedVolume = (sets: WeightedExerciseSet[]) =>
  sets.reduce((total, setValue) => total + setValue.reps * setValue.weight, 0)

const parseTimeSeconds = (time: string) => {
  const parts = time.split(':').map(Number)
  const isValid =
    parts.length >= 2 &&
    parts.length <= 3 &&
    parts.every((part) => Number.isInteger(part) && part >= 0) &&
    parts.slice(1).every((part) => part < 60)

  return isValid ? parts.reduce((total, part) => total * 60 + part, 0) : null
}

const formatTimeSeconds = (seconds: number) => {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainingSeconds = seconds % 60

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(
        remainingSeconds,
      ).padStart(2, '0')}`
    : `${minutes}:${String(remainingSeconds).padStart(2, '0')}`
}

const sumDistanceValues = (currentDistance: number, nextDistance: number) =>
  Math.round((currentDistance + nextDistance) * 100) / 100

export const isWeightedExerciseValue = (
  value: ExerciseEntryValue,
): value is WeightedExerciseValue =>
  typeof value === 'object' &&
  value !== null &&
  'sets' in value &&
  Array.isArray(value.sets) &&
  value.sets.some((set) => typeof set === 'object')

export const isDistanceTimeExerciseValue = (
  value: ExerciseEntryValue,
): value is DistanceTimeExerciseValue =>
  typeof value === 'object' &&
  value !== null &&
  'distanceKm' in value

export const normalizeWeightedExerciseValue = (
  value: WeightedExerciseValue,
): WeightedExerciseValue => ({
  total: sumWeightedSets(value.sets),
  sets: value.sets.map((set) => ({
    reps: set.reps,
    weight: set.weight,
  })),
})

export const normalizeDistanceTimeExerciseValue = (
  value: DistanceTimeExerciseValue,
): DistanceTimeExerciseValue => {
  const sets =
    value.sets && value.sets.length > 0
      ? value.sets.map((set) => ({
          distanceKm: set.distanceKm,
          ...(set.time ? { time: set.time } : {}),
        }))
      : [
          {
            distanceKm: value.distanceKm,
            ...(value.time ? { time: value.time } : {}),
          },
        ]
  const distanceKm = sets.reduce(
    (total, set) => sumDistanceValues(total, set.distanceKm),
    0,
  )

  if (sets.length === 1) {
    return {
      distanceKm,
      ...(sets[0].time ? { time: sets[0].time } : {}),
    }
  }

  const seconds = sets.map((set) => (set.time ? parseTimeSeconds(set.time) : null))
  const time =
    seconds.every((value) => value !== null)
      ? formatTimeSeconds(
          seconds.reduce((total, value) => total + (value ?? 0), 0),
        )
      : value.time

  return {
    distanceKm,
    ...(time ? { time } : {}),
    ...(sets.length > 1 ? { sets } : {}),
  }
}

export const normalizeExerciseEntryValue = (value: ExerciseEntryValue) => {
  if (typeof value !== 'number' && isDistanceTimeExerciseValue(value)) {
    return normalizeDistanceTimeExerciseValue(value)
  }

  if (typeof value !== 'number' && isWeightedExerciseValue(value)) {
    return normalizeWeightedExerciseValue(value)
  }

  return normalizeExerciseValue(value)
}

export const normalizeExerciseValue = (value: ExerciseEntryValue): ExerciseValue => {
  if (typeof value === 'number') {
    return { total: value }
  }

  if (isDistanceTimeExerciseValue(value)) {
    return { total: value.distanceKm }
  }

  if (isWeightedExerciseValue(value)) {
    return { total: sumWeightedVolume(value.sets) }
  }

  if (value.sets && value.sets.length > 0) {
    return {
      total: sumExerciseSets(value.sets),
      sets: [...value.sets],
    }
  }

  return { total: value.total }
}

const parseSetsExerciseInput = (value: string): ExerciseValue | string | null => {
  const trimmedValue = value.trim()

  if (!trimmedValue) {
    return null
  }

  const parts = trimmedValue.split(',').map((part) => part.trim())

  if (parts.some((part) => part === '')) {
    return 'Use whole numbers like 40 or sets like 5,6,7,8.'
  }

  const parsedParts = parts.map(Number)
  const hasInvalidPart = parsedParts.some(
    (part) => !Number.isInteger(part) || part < 0,
  )

  if (hasInvalidPart) {
    return 'Exercise counts and sets must be whole numbers.'
  }

  if (parsedParts.length === 1) {
    return { sets: parsedParts, total: parsedParts[0] }
  }

  return {
    sets: parsedParts,
    total: sumExerciseSets(parsedParts),
  }
}

const splitWeightedParts = (value: string) => {
  const parts: string[] = []
  let current = ''
  let parenthesisDepth = 0

  for (const character of value) {
    if (character === '(') {
      parenthesisDepth += 1
    } else if (character === ')') {
      parenthesisDepth -= 1
    }

    if ((character === '+' || character === ',') && parenthesisDepth === 0) {
      parts.push(current.trim())
      current = ''
      continue
    }

    current += character
  }

  parts.push(current.trim())

  return parenthesisDepth === 0 ? parts : null
}

const isPositiveInteger = (value: number) =>
  Number.isInteger(value) && value > 0

const isPositiveNumber = (value: number) => Number.isFinite(value) && value > 0

const normalizeDecimal = (value: string) => Number(value.replace(',', '.'))

const stripWrappingParentheses = (value: string) => {
  if (!value.startsWith('(') || !value.endsWith(')')) {
    return value
  }

  let parenthesisDepth = 0

  for (let index = 0; index < value.length; index += 1) {
    const character = value[index]

    if (character === '(') {
      parenthesisDepth += 1
    } else if (character === ')') {
      parenthesisDepth -= 1
    }

    if (parenthesisDepth === 0 && index < value.length - 1) {
      return value
    }
  }

  return value.slice(1, -1).trim()
}

const parseWeightedReps = (value: string) => {
  const parsedValue = normalizeDecimal(value.trim())

  return isPositiveInteger(parsedValue) ? parsedValue : null
}

const parseWeightedExpression = (value: string): WeightedExerciseSet[] | null => {
  const parts = splitWeightedParts(value)

  if (!parts || parts.some((part) => part === '')) {
    return null
  }

  const parsedParts = parts.map(parseWeightedPart)

  return parsedParts.some((parsedPart) => parsedPart === null)
    ? null
    : parsedParts.flatMap((parsedPart) => parsedPart ?? [])
}

const parseWeightedPart = (part: string): WeightedExerciseSet[] | null => {
  const trimmedPart = part.trim()
  const groupedRepsMatch = /^\((.*)\)\s*\*\s*(\d+(?:[.,]\d+)?)$/.exec(
    trimmedPart,
  )

  if (groupedRepsMatch) {
    const reps = splitWeightedParts(groupedRepsMatch[1])?.map(parseWeightedReps)
    const weight = normalizeDecimal(groupedRepsMatch[2])

    return reps?.every((rep) => rep !== null) && isPositiveNumber(weight)
      ? reps.map((rep) => ({ reps: rep ?? 0, weight }))
      : null
  }

  const unwrappedPart = stripWrappingParentheses(trimmedPart)

  if (unwrappedPart !== trimmedPart) {
    return parseWeightedExpression(unwrappedPart)
  }

  const factors = trimmedPart.split('*').map((factor) => factor.trim())

  if (factors.some((factor) => factor === '')) {
    return null
  }

  const numbers = factors.map(normalizeDecimal)

  if (numbers.some((number) => !isPositiveNumber(number))) {
    return null
  }

  if (numbers.length === 1) {
    return [{ reps: 1, weight: numbers[0] }]
  }

  if (numbers.length === 2) {
    const [first, second] = numbers

    if (first > 30 && isPositiveInteger(second)) {
      return [{ reps: second, weight: first }]
    }

    return isPositiveInteger(first) ? [{ reps: first, weight: second }] : null
  }

  if (numbers.length === 3) {
    const [setCount, reps, weight] = numbers

    if (!isPositiveInteger(setCount) || !isPositiveInteger(reps)) {
      return null
    }

    return Array.from({ length: setCount }, () => ({ reps, weight }))
  }

  return null
}

const parseWeightedExerciseInput = (
  value: string,
): WeightedExerciseValue | string | null => {
  const trimmedValue = value.trim()

  if (!trimmedValue) {
    return null
  }

  const sets = parseWeightedExpression(trimmedValue)

  return sets && sets.length > 0
    ? normalizeWeightedExerciseValue({ total: 0, sets })
    : 'Use weighted sets like 90,95,20*60, 4*5*72.5, or (5,5,5,5)*70,5*80.'
}

const parseDistanceTimeExerciseInput = (
  value: string,
): DistanceTimeExerciseValue | string | null => {
  const trimmedValue = value.trim()

  if (!trimmedValue) {
    return null
  }

  const parts = trimmedValue.split(';').map((part) => part.trim())
  const sets = parts.map<{ distanceKm: number; time?: string } | string>((part) => {
    const [distanceValue, timeValue = ''] = part
      .split(',')
      .map((partValue) => partValue.trim())
    const distanceKm = Number(distanceValue?.replace(',', '.'))

    if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
      return 'Use distance/time like 4.2,20:10 or 3.2,15:00;2.1,10:30.'
    }

    if (timeValue && parseTimeSeconds(timeValue) === null) {
      return 'Distance/time exercise time must use mm:ss or h:mm:ss.'
    }

    return {
      distanceKm,
      ...(timeValue ? { time: timeValue } : {}),
    }
  })
  const error = sets.find((set): set is string => typeof set === 'string')

  if (error) {
    return error
  }

  return normalizeDistanceTimeExerciseValue({
    distanceKm: 0,
    sets: sets as Array<{ distanceKm: number; time?: string }>,
  })
}

export const parseExerciseInput = (
  value: string,
  kind: ExerciseKind = 'sets',
) => {
  if (kind === 'checkbox') {
    return value.trim() ? { total: 1 } : null
  }

  if (kind === 'weightedSets') {
    return parseWeightedExerciseInput(value)
  }

  if (kind === 'distanceTime') {
    return parseDistanceTimeExerciseInput(value)
  }

  return parseSetsExerciseInput(value)
}

export const getEntryExercises = (entry: TrainingEntry) => {
  return { ...(entry.exercises ?? {}) }
}

export const getExerciseValue = (
  source: { exercises?: TrainingEntry['exercises'] },
  exerciseKey: string,
) => {
  const value = source.exercises?.[exerciseKey]

  return value ? normalizeExerciseValue(value).total : 0
}

export const getExerciseSets = (
  source: { exercises?: TrainingEntry['exercises'] },
  exerciseKey: string,
) => {
  const value = source.exercises?.[exerciseKey]

  if (
    !value ||
    typeof value !== 'object' ||
    isWeightedExerciseValue(value) ||
    isDistanceTimeExerciseValue(value)
  ) {
    return undefined
  }

  return normalizeExerciseValue(value).sets
}

export const getWeightedExerciseSets = (
  source: { exercises?: TrainingEntry['exercises'] },
  exerciseKey: string,
) => {
  const value = source.exercises?.[exerciseKey]

  return value && typeof value !== 'number' && isWeightedExerciseValue(value)
    ? normalizeWeightedExerciseValue(value).sets
    : undefined
}

export const getWeightedExerciseVolume = (
  source: { exercises?: TrainingEntry['exercises'] },
  exerciseKey: string,
) => {
  const weightedSets = getWeightedExerciseSets(source, exerciseKey)

  return weightedSets ? sumWeightedVolume(weightedSets) : 0
}

export const getDistanceTimeExerciseValue = (
  source: { exercises?: TrainingEntry['exercises'] },
  exerciseKey: string,
) => {
  const value = source.exercises?.[exerciseKey]

  return value && typeof value !== 'number' && isDistanceTimeExerciseValue(value)
    ? normalizeDistanceTimeExerciseValue(value)
    : undefined
}

export const formatExerciseInputValue = (
  source: { exercises?: TrainingEntry['exercises'] },
  exerciseKey: string,
  kind: ExerciseKind = 'sets',
) => {
  const value = source.exercises?.[exerciseKey]

  if (!value) {
    return ''
  }

  if (kind === 'weightedSets') {
    return getWeightedExerciseSets(source, exerciseKey)
      ?.map((set) => `${set.reps}*${set.weight}`)
      .join(',') ?? ''
  }

  if (kind === 'distanceTime') {
    const distanceTime = getDistanceTimeExerciseValue(source, exerciseKey)

    return distanceTime?.sets
      ?.map((set) => [set.distanceKm, set.time].filter(Boolean).join(','))
      .join(';') ??
      (distanceTime
      ? [distanceTime.distanceKm, distanceTime.time].filter(Boolean).join(',')
      : '')
  }

  if (kind === 'checkbox') {
    return getExerciseValue(source, exerciseKey) > 0 ? '1' : ''
  }

  return (
    getExerciseSets(source, exerciseKey)?.join(',') ||
    getExerciseValue(source, exerciseKey)?.toString() ||
    ''
  )
}

export const mergeExerciseValues = (
  currentValue: ExerciseEntryValue | undefined,
  nextValue: ExerciseEntryValue,
) => {
  if (!currentValue) {
    return nextValue
  }

  if (
    typeof currentValue !== 'number' &&
    typeof nextValue !== 'number' &&
    isWeightedExerciseValue(currentValue) &&
    isWeightedExerciseValue(nextValue)
  ) {
    const sets = [
      ...normalizeWeightedExerciseValue(currentValue).sets,
      ...normalizeWeightedExerciseValue(nextValue).sets,
    ]

    return normalizeWeightedExerciseValue({ total: 0, sets })
  }

  if (
    typeof currentValue !== 'number' &&
    typeof nextValue !== 'number' &&
    isDistanceTimeExerciseValue(currentValue) &&
    isDistanceTimeExerciseValue(nextValue)
  ) {
    const currentDistanceTime = normalizeDistanceTimeExerciseValue(currentValue)
    const nextDistanceTime = normalizeDistanceTimeExerciseValue(nextValue)
    const currentSets: RunningSet[] = currentDistanceTime.sets ?? [
      {
        distanceKm: currentDistanceTime.distanceKm,
        ...(currentDistanceTime.time ? { time: currentDistanceTime.time } : {}),
      },
    ]
    const nextSets: RunningSet[] = nextDistanceTime.sets ?? [
      {
        distanceKm: nextDistanceTime.distanceKm,
        ...(nextDistanceTime.time ? { time: nextDistanceTime.time } : {}),
      },
    ]

    return normalizeDistanceTimeExerciseValue({
      distanceKm: 0,
      ...(currentDistanceTime.time || nextDistanceTime.time
        ? { time: currentDistanceTime.time ?? nextDistanceTime.time }
        : {}),
      sets: [...currentSets, ...nextSets],
    })
  }

  const normalizedCurrentValue = normalizeExerciseValue(currentValue)
  const normalizedValue = normalizeExerciseValue(nextValue)
  const currentSets =
    'sets' in normalizedCurrentValue && Array.isArray(normalizedCurrentValue.sets)
      ? normalizedCurrentValue.sets
      : [normalizedCurrentValue.total]
  const nextSets =
    'sets' in normalizedValue && Array.isArray(normalizedValue.sets)
      ? normalizedValue.sets
      : [normalizedValue.total]

  return {
    total: normalizedCurrentValue.total + normalizedValue.total,
    sets: [...currentSets, ...nextSets],
  }
}
