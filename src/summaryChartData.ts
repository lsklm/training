import {
  dateKeyFromDate,
  exerciseTypes,
  getDistanceTimeActivityValue,
  getNonRunningExerciseTypes,
  getExerciseValue,
  getMonthStart,
  getWeekStart,
  parseDurationSeconds,
  parseEntryDate,
  sumDistance,
} from './trainingData.js'
import type { TrainingEntry } from './trainingData.js'
import type { ChartAggregation, ChartRange } from './appTypes.js'
import { formatChartDate, formatDate } from './formatters.js'
import {
  chartMetrics,
  getMetricValue,
  getMonthLabel,
  type ChartStat,
  type DailyStat,
} from './chartGeometry.js'

const emptyExerciseTotals = () =>
  Object.fromEntries(
    getNonRunningExerciseTypes(exerciseTypes).map((exercise) => [
      exercise.key,
      0,
    ]),
  )

const emptyChartStat = (
  date: string,
  label: string,
  tooltipTitle: string,
): ChartStat => ({
  date,
  label,
  tooltipTitle,
  distance: 0,
  runTimeSeconds: 0,
  exercises: emptyExerciseTotals(),
})

const addStatValues = (target: ChartStat, source: DailyStat) => {
  target.distance = sumDistance(target.distance, source.distance)
  target.runTimeSeconds += source.runTimeSeconds
  getNonRunningExerciseTypes(exerciseTypes).forEach((exercise) => {
    target.exercises[exercise.key] =
      getExerciseValue(target, exercise.key) + getExerciseValue(source, exercise.key)
  })
}

const aggregateChartStats = (
  sourceStats: DailyStat[],
  aggregation: ChartAggregation,
) => {
  if (aggregation === 'day') {
    return sourceStats.map((stat) => ({
      ...stat,
      label: formatChartDate(stat.date),
      tooltipTitle: formatDate(stat.date),
    }))
  }

  const statsByPeriod = new Map<string, ChartStat>()

  sourceStats.forEach((stat) => {
    const statDate = parseEntryDate(stat.date)
    const periodStart =
      aggregation === 'week' ? getWeekStart(statDate) : getMonthStart(statDate)
    const periodKey = dateKeyFromDate(periodStart)
    const label =
      aggregation === 'week'
        ? formatChartDate(periodKey)
        : getMonthLabel(periodStart)
    const tooltipTitle =
      aggregation === 'week'
        ? `Week of ${formatDate(periodKey)}`
        : getMonthLabel(periodStart)
    const current =
      statsByPeriod.get(periodKey) ??
      emptyChartStat(periodKey, label, tooltipTitle)

    addStatValues(current, stat)
    statsByPeriod.set(periodKey, current)
  })

  return Array.from(statsByPeriod.values())
}

export const buildSummaryChartData = ({
  entries,
  chartRange,
  chartAggregation,
  visibleMetrics,
  todayDate,
  sourceChartMetrics = chartMetrics,
}: {
  entries: TrainingEntry[]
  chartRange: ChartRange
  chartAggregation: ChartAggregation
  visibleMetrics: Record<string, boolean>
  todayDate: string
  sourceChartMetrics?: typeof chartMetrics
}) => {
  const entriesByDate = new Map(entries.map((entry) => [entry.date, entry]))
  const endDate = parseEntryDate(todayDate)
  const dailyChartStats = Array.from({ length: chartRange }, (_, index) => {
    const date = new Date(endDate)
    date.setDate(endDate.getDate() - (chartRange - 1 - index))
    const dateKey = dateKeyFromDate(date)
    const entry = entriesByDate.get(dateKey)
    const runningExercise = exerciseTypes.find(
      (exercise) => exercise.key === 'running' && exercise.kind === 'distanceTime',
    )
    const running = entry && runningExercise
      ? getDistanceTimeActivityValue(entry, runningExercise)
      : undefined

    return {
      date: dateKey,
      distance: running?.distanceKm ?? 0,
      runTimeSeconds: running?.time
        ? (parseDurationSeconds(running.time) ?? 0)
        : 0,
      exercises: Object.fromEntries(
        getNonRunningExerciseTypes(exerciseTypes).map((exercise) => [
          exercise.key,
          entry ? getExerciseValue(entry, exercise.key) : 0,
        ]),
      ),
    }
  })
  const chartStats = aggregateChartStats(dailyChartStats, chartAggregation)
  const distanceMaxValue = Math.max(
    ...chartStats.map((stat) => stat.distance),
    1,
  )
  const repsMaxValue = Math.max(
    ...chartStats.flatMap((stat) =>
      getNonRunningExerciseTypes(exerciseTypes).map((exercise) =>
        getExerciseValue(stat, exercise.key),
      ),
    ),
    1,
  )
  const visibleChartMetrics = sourceChartMetrics.filter(
    (metric) => visibleMetrics[metric.key],
  )
  const chartSeries = visibleChartMetrics.map((metric) => {
    const maxValue = metric.key === 'distance' ? distanceMaxValue : repsMaxValue
    const total = chartStats.reduce(
      (sum, stat) => sum + getMetricValue(stat, metric),
      0,
    )
    const bars = chartStats.map((stat, index) => {
      const groupWidth = 700 / chartStats.length
      const barWidth = Math.max(2, groupWidth / visibleChartMetrics.length - 1)
      const x =
        50 +
        index * groupWidth +
        visibleChartMetrics.indexOf(metric) * (barWidth + 1)
      const value = getMetricValue(stat, metric)
      const height = (value / maxValue) * 136

      return {
        x,
        y: 176 - height,
        width: barWidth,
        height,
        value,
        date: stat.date,
        tooltipTitle: stat.tooltipTitle,
      }
    })

    return { ...metric, bars, total }
  })
  const chartDateLabels = chartStats
    .map((stat, index) => ({
      date: stat.date,
      label: stat.label,
      x: 50 + (index * 700) / chartStats.length + 350 / chartStats.length,
      show:
        index === 0 ||
        index === chartStats.length - 1 ||
        index % Math.max(1, Math.ceil(chartStats.length / 6)) === 0,
    }))
    .filter((label) => label.show)
  const chartDayTargets = chartStats.map((stat, index) => {
    const groupWidth = 700 / chartStats.length

    return {
      ...stat,
      x: 50 + index * groupWidth,
      centerX: 50 + index * groupWidth + groupWidth / 2,
      width: groupWidth,
    }
  })
  const hasChartData = chartStats.some((stat) =>
    sourceChartMetrics.some(
      (metric) => visibleMetrics[metric.key] && getMetricValue(stat, metric) > 0,
    ),
  )
  const visibleRepKeys = sourceChartMetrics
    .filter((metric) => metric.type === 'exercise' && visibleMetrics[metric.key])
    .map((metric) => metric.key)
  const visibleRepsMaxValue = Math.max(
    ...chartStats.flatMap((stat) =>
      visibleRepKeys.map((metricKey) => getExerciseValue(stat, metricKey)),
    ),
    1,
  )

  return {
    chartStats,
    chartSeries,
    chartDateLabels,
    chartDayTargets,
    hasChartData,
    chartScales: {
      distance: visibleMetrics.distance
        ? [distanceMaxValue, distanceMaxValue / 2, 0]
        : [],
      reps: [visibleRepsMaxValue, visibleRepsMaxValue / 2, 0],
    },
  }
}
