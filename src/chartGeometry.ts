import {
  exerciseTypes,
  getNonRunningExerciseTypes,
  getExerciseValue,
  getMonthStart,
  getWeekStart,
  isRunningExercise,
} from './trainingData.js'
import type {
  ChartAggregation,
  ChartMetric,
  ChartRange,
} from './appTypes.js'

export type DailyStat = {
  date: string
  distance: number
  runTimeSeconds: number
  exercises: Record<string, number>
}

export type ChartStat = DailyStat & {
  label: string
  tooltipTitle: string
}

export type RunningTrendPoint = {
  date: string
  label: string
  distance: number
  paceSeconds: number | null
  movingAverageDistance: number
  movingAveragePaceSeconds: number | null
  x: number
  distanceY: number
  paceY: number | null
  movingAverageDistanceY: number
  movingAveragePaceY: number | null
}

export const chartRanges: ChartRange[] = [7, 30, 90]
export const chartAggregations: Array<{
  label: string
  value: ChartAggregation
}> = [
  { label: 'Day', value: 'day' },
  { label: 'Week', value: 'week' },
  { label: 'Month', value: 'month' },
]

const exerciseMetricColors = [
  '#f59e0b',
  '#dc2626',
  '#16a34a',
  '#db2777',
  '#0891b2',
  '#ea580c',
  '#7c3aed',
  '#65a30d',
]

const getExerciseMetricColor = (index: number) =>
  exerciseMetricColors[index % exerciseMetricColors.length]

export const buildChartMetrics = (
  sourceExerciseTypes = exerciseTypes,
): ChartMetric[] => {
  const runningExercise = sourceExerciseTypes.find(
    (exercise) => isRunningExercise(exercise) && exercise.kind === 'distanceTime',
  )

  return [
    {
      key: 'distance',
      label: runningExercise?.label ?? 'Running',
      unit: 'km',
      className: 'distance',
      type: 'distance',
    },
    ...getNonRunningExerciseTypes(sourceExerciseTypes)
      .filter((exercise) => exercise.kind !== 'checkbox')
      .map((exercise, index) => ({
        key: exercise.key,
        label: exercise.label,
        unit:
          exercise.kind === 'distanceTime'
            ? 'km'
            : exercise.kind === 'weightedSets'
              ? 'kg'
              : '',
        className: 'exercise-metric',
        color: getExerciseMetricColor(index),
        type: 'exercise' as const,
      })),
  ]
}

export const chartMetrics: ChartMetric[] = buildChartMetrics()

export const getMetricValue = (stat: DailyStat, metric: ChartMetric) =>
  metric.type === 'distance' ? stat.distance : getExerciseValue(stat, metric.key)

export const buildLinePath = (
  points: RunningTrendPoint[],
  getY: (point: RunningTrendPoint) => number | null,
) =>
  points
    .reduce<{ commands: string[]; hasOpenLine: boolean }>(
      (path, point) => {
        const y = getY(point)

        if (y === null) {
          return { ...path, hasOpenLine: false }
        }

        path.commands.push(`${path.hasOpenLine ? 'L' : 'M'} ${point.x} ${y}`)
        path.hasOpenLine = true
        return path
      },
      { commands: [], hasOpenLine: false },
    )
    .commands
    .join(' ')

export const getMonthLabel = (date: Date) =>
  new Intl.DateTimeFormat(undefined, {
    month: 'short',
    year: 'numeric',
  }).format(date)

export const getTrendPeriodStart = (
  date: Date,
  aggregation: ChartAggregation,
) => {
  if (aggregation === 'day') {
    return date
  }

  return aggregation === 'week' ? getWeekStart(date) : getMonthStart(date)
}

export const getNextTrendPeriod = (
  date: Date,
  aggregation: ChartAggregation,
) => {
  const nextDate = new Date(date)

  if (aggregation === 'day') {
    nextDate.setDate(nextDate.getDate() + 1)
  } else if (aggregation === 'week') {
    nextDate.setDate(nextDate.getDate() + 7)
  } else {
    nextDate.setMonth(nextDate.getMonth() + 1)
  }

  return nextDate
}

export const getMovingAverageWindow = (aggregation: ChartAggregation) => {
  if (aggregation === 'day') {
    return 7
  }

  return aggregation === 'week' ? 4 : 3
}
