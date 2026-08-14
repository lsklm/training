import { formatPaceSeconds, formatStatValue } from '../formatters.js'
import type {
  ChartAggregation,
  RunningTrendMetric,
} from '../appTypes.js'
import type { RunningTrend } from './chartComponentTypes.js'

type RunningTrendLegendProps = {
  runningTrend: RunningTrend
  runningTrendMetric: RunningTrendMetric
  runningTrendAggregation: ChartAggregation
  showRunningMovingAverage: boolean
  hasRunningTrendMetricData: boolean
}

const getAggregationAbbreviation = (aggregation: ChartAggregation) => {
  if (aggregation === 'day') {
    return 'd'
  }

  return aggregation === 'week' ? 'w' : 'mo'
}

export function RunningTrendLegend({
  runningTrend,
  runningTrendMetric,
  runningTrendAggregation,
  showRunningMovingAverage,
  hasRunningTrendMetricData,
}: RunningTrendLegendProps) {
  const swatchClass =
    runningTrendMetric === 'distance'
      ? 'trend-distance-swatch'
      : 'trend-pace-swatch'
  const timedPaces = runningTrend.points
    .map((point) => point.paceSeconds)
    .filter((paceSeconds): paceSeconds is number => paceSeconds !== null)

  return (
    <dl className="stats-legend trend-legend">
      <div>
        <dt>
          <span className={`legend-swatch ${swatchClass}`} />
          {runningTrendMetric === 'distance'
            ? `Best ${runningTrendAggregation} distance`
            : `Best ${runningTrendAggregation} avg pace`}
        </dt>
        <dd>
          {hasRunningTrendMetricData
            ? runningTrendMetric === 'distance'
              ? formatStatValue(
                  Math.max(...runningTrend.points.map((point) => point.distance)),
                  'km',
                )
              : formatPaceSeconds(Math.min(...timedPaces))
            : '-'}
        </dd>
      </div>
      <div>
        <dt>
          <span className={`legend-swatch ${swatchClass}`} />
          {runningTrendMetric === 'distance'
            ? `Avg ${runningTrendAggregation} distance`
            : 'Total avg pace'}
        </dt>
        <dd>
          {hasRunningTrendMetricData
            ? runningTrendMetric === 'distance'
              ? formatStatValue(runningTrend.averageDistance, 'km')
              : runningTrend.averagePaceSeconds !== null
                ? formatPaceSeconds(runningTrend.averagePaceSeconds)
                : '-'
            : '-'}
        </dd>
      </div>
      {showRunningMovingAverage && (
        <div>
          <dt>
            <span className={`legend-swatch ${swatchClass}`} />
            Moving avg
          </dt>
          <dd>
            {runningTrend.movingAverageWindow}
            {getAggregationAbbreviation(runningTrendAggregation)}
          </dd>
        </div>
      )}
    </dl>
  )
}
