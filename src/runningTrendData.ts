import {
  dateKeyFromDate,
  getDistanceTimeActivityValue,
  parseDurationSeconds,
  parseEntryDate,
  sumDistance,
  summarizeEntries,
} from './trainingData.js'
import type { ExerciseType, TrainingEntry } from './trainingData.js'
import type {
  ChartAggregation,
  RunningTrendMetric,
  RunningTrendRange,
} from './appTypes.js'
import { formatTrendDate, today } from './formatters.js'
import {
  buildLinePath,
  getMonthLabel,
  getMovingAverageWindow,
  getNextTrendPeriod,
  getTrendPeriodStart,
  type RunningTrendPoint,
} from './chartGeometry.js'

type RunningPeriod = {
  date: string
  distance: number
  timedDistance: number
  runTimeSeconds: number
}

const emptyRunningPeriod = (date: string): RunningPeriod => ({
  date,
  distance: 0,
  timedDistance: 0,
  runTimeSeconds: 0,
})

const getRunningTrendRangeStart = (
  range: RunningTrendRange,
  todayDate: string,
) => {
  if (range === 'all') {
    return null
  }

  const startDate = parseEntryDate(todayDate)

  startDate.setFullYear(startDate.getFullYear() - 1)

  return dateKeyFromDate(startDate)
}

export const buildRunningTrendData = ({
  entries,
  includeEmptyRunningPeriods,
  runningTrendAggregation,
  runningTrendMetric,
  runningTrendRange,
  trendExercise,
  todayDate = today(),
}: {
  entries: TrainingEntry[]
  includeEmptyRunningPeriods: boolean
  runningTrendAggregation: ChartAggregation
  runningTrendMetric: RunningTrendMetric
  runningTrendRange: RunningTrendRange
  trendExercise: ExerciseType
  todayDate?: string
}) => {
  const rangeStartDate = getRunningTrendRangeStart(runningTrendRange, todayDate)
  const periodsByDate = summarizeEntries(entries)
    .filter((entry) => !rangeStartDate || entry.date >= rangeStartDate)
    .filter((entry) => getDistanceTimeActivityValue(entry, trendExercise))
    .reduce((periods, entry) => {
      const distanceTime = getDistanceTimeActivityValue(entry, trendExercise)

      if (!distanceTime) {
        return periods
      }

      const periodDate = getTrendPeriodStart(
        parseEntryDate(entry.date),
        runningTrendAggregation,
      )
      const periodKey = dateKeyFromDate(periodDate)
      const current = periods.get(periodKey) ?? emptyRunningPeriod(periodKey)

      current.distance = sumDistance(current.distance, distanceTime.distanceKm)

      if (distanceTime.time) {
        current.timedDistance = sumDistance(
          current.timedDistance,
          distanceTime.distanceKm,
        )
        current.runTimeSeconds += parseDurationSeconds(distanceTime.time) ?? 0
      }

      periods.set(periodKey, current)
      return periods
    }, new Map<string, RunningPeriod>())
  const populatedPeriods = Array.from(periodsByDate.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  )
  const runningPeriods =
    includeEmptyRunningPeriods && populatedPeriods.length > 0
      ? (() => {
          const filledPeriods: RunningPeriod[] = []
          const endDate = parseEntryDate(populatedPeriods.at(-1)?.date ?? '')
          let currentDate = parseEntryDate(populatedPeriods[0].date)

          while (currentDate <= endDate) {
            const periodKey = dateKeyFromDate(currentDate)
            filledPeriods.push(
              periodsByDate.get(periodKey) ?? emptyRunningPeriod(periodKey),
            )
            currentDate = getNextTrendPeriod(currentDate, runningTrendAggregation)
          }

          return filledPeriods
        })()
      : populatedPeriods
  const chartPeriods =
    runningTrendMetric === 'pace' && !includeEmptyRunningPeriods
      ? runningPeriods.filter((period) => period.timedDistance > 0)
      : runningPeriods
  const distanceMaxValue = Math.max(
    ...chartPeriods.map((period) => period.distance),
    1,
  )
  const paceValues = chartPeriods
    .map((period) =>
      period.timedDistance > 0
        ? period.runTimeSeconds / period.timedDistance
        : null,
    )
    .filter((value): value is number => value !== null && Number.isFinite(value))
  const totalDistance = chartPeriods.reduce(
    (total, period) => sumDistance(total, period.distance),
    0,
  )
  const totalTimedDistance = chartPeriods.reduce(
    (total, period) => sumDistance(total, period.timedDistance),
    0,
  )
  const totalRunTimeSeconds = chartPeriods.reduce(
    (total, period) => total + period.runTimeSeconds,
    0,
  )
  const paceMaxValue = Math.max(...paceValues, 1)
  const chartLeft = 72
  const chartTop = 34
  const chartWidth = 688
  const chartHeight = 142
  const denominator = Math.max(chartPeriods.length - 1, 1)
  const movingAverageWindow = getMovingAverageWindow(runningTrendAggregation)
  const points = chartPeriods.map<RunningTrendPoint>((period, index) => {
    const distance = period.distance
    const paceSeconds =
      period.timedDistance > 0
        ? period.runTimeSeconds / period.timedDistance
        : null
    const movingAverageStart = Math.max(0, index - movingAverageWindow + 1)
    const movingAveragePeriods = chartPeriods.slice(movingAverageStart, index + 1)
    const movingAverageDistance =
      movingAveragePeriods.reduce(
        (total, movingAveragePeriod) =>
          sumDistance(total, movingAveragePeriod.distance),
        0,
      ) / movingAveragePeriods.length
    const movingAveragePaces = movingAveragePeriods
      .map((movingAveragePeriod) =>
        movingAveragePeriod.timedDistance > 0
          ? movingAveragePeriod.runTimeSeconds / movingAveragePeriod.timedDistance
          : null,
      )
      .filter(
        (movingAveragePace): movingAveragePace is number =>
          movingAveragePace !== null,
      )
    const movingAveragePace =
      paceSeconds !== null && movingAveragePaces.length > 0
        ? movingAveragePaces.reduce((total, pace) => total + pace, 0) /
          movingAveragePaces.length
        : null
    const x =
      chartPeriods.length === 1
        ? chartLeft + chartWidth / 2
        : chartLeft + (index / denominator) * chartWidth

    return {
      date: period.date,
      label:
        runningTrendAggregation === 'month'
          ? getMonthLabel(parseEntryDate(period.date))
          : formatTrendDate(period.date),
      distance,
      paceSeconds,
      movingAverageDistance,
      movingAveragePaceSeconds: movingAveragePace,
      x,
      distanceY: chartTop + chartHeight - (distance / distanceMaxValue) * chartHeight,
      paceY:
        paceSeconds !== null
          ? chartTop + chartHeight - (paceSeconds / paceMaxValue) * chartHeight
          : null,
      movingAverageDistanceY:
        chartTop +
        chartHeight -
        (movingAverageDistance / distanceMaxValue) * chartHeight,
      movingAveragePaceY:
        movingAveragePace !== null
          ? chartTop +
            chartHeight -
            (movingAveragePace / paceMaxValue) *
              chartHeight
          : null,
    }
  })
  const dateLabels = points.filter(
    (_point, index) =>
      index === 0 ||
      index === points.length - 1 ||
      index % Math.max(1, Math.ceil(points.length / 4)) === 0,
  )
  const previousLabel = dateLabels.at(-2)
  const lastLabel = dateLabels.at(-1)

  if (
    previousLabel &&
    lastLabel &&
    lastLabel !== previousLabel &&
    lastLabel.x - previousLabel.x < 118
  ) {
    dateLabels.splice(-2, 1)
  }

  const runningTrend = {
    points,
    distancePath: buildLinePath(points, (point) => point.distanceY),
    pacePath: buildLinePath(points, (point) => point.paceY),
    movingAverageDistancePath: buildLinePath(
      points,
      (point) => point.movingAverageDistanceY,
    ),
    movingAveragePacePath: buildLinePath(
      points,
      (point) => point.movingAveragePaceY,
    ),
    movingAverageWindow,
    distanceScale: [distanceMaxValue, distanceMaxValue / 2, 0],
    paceScale: [paceMaxValue, paceMaxValue / 2, 0],
    dateLabels,
    averageDistance:
      chartPeriods.length > 0 ? totalDistance / chartPeriods.length : 0,
    averagePaceSeconds:
      totalTimedDistance > 0 ? totalRunTimeSeconds / totalTimedDistance : null,
    averageDistanceY:
      chartTop +
      chartHeight -
      ((chartPeriods.length > 0 ? totalDistance / chartPeriods.length : 0) /
        distanceMaxValue) *
        chartHeight,
    averagePaceY:
      totalTimedDistance > 0
        ? chartTop +
          chartHeight -
          ((totalRunTimeSeconds / totalTimedDistance) / paceMaxValue) *
            chartHeight
        : null,
  }
  const hasRunningTrendData = runningTrend.points.length > 0
  const hasRunningTrendMetricData = runningTrend.points.some((point) =>
    runningTrendMetric === 'distance'
      ? point.distance > 0
      : point.paceSeconds !== null,
  )
  const runningTrendTargets =
    runningTrend.points.length === 0
      ? []
      : runningTrend.points.map((point, index) => {
          const previousX = runningTrend.points[index - 1]?.x
          const nextX = runningTrend.points[index + 1]?.x
          const hitX = previousX === undefined ? 72 : (previousX + point.x) / 2
          const hitRight = nextX === undefined ? 760 : (point.x + nextX) / 2

          return {
            ...point,
            centerX: point.x,
            hitX,
            hitWidth: Math.max(1, hitRight - hitX),
          }
        })

  return {
    runningTrend,
    hasRunningTrendData,
    hasRunningTrendMetricData,
    runningTrendTargets,
  }
}
