import { formatPaceSeconds, formatStatValue } from '../formatters.js'
import type {
  ChartAggregation,
  RunningTrendMetric,
} from '../appTypes.js'
import type { SelectedRunningTrendPoint } from './chartComponentTypes.js'

type RunningTrendTooltipProps = {
  selectedRunningTrendPoint: SelectedRunningTrendPoint
  runningTrendMetric: RunningTrendMetric
  runningTrendAggregation: ChartAggregation
  showRunningMovingAverage: boolean
}

export function RunningTrendTooltip({
  selectedRunningTrendPoint,
  runningTrendMetric,
  runningTrendAggregation,
  showRunningMovingAverage,
}: RunningTrendTooltipProps) {
  return (
    <aside
      className="chart-tooltip running-trend-tooltip"
      style={{
        left: `${Math.min(
          74,
          Math.max(10, (selectedRunningTrendPoint.centerX / 800) * 100),
        )}%`,
      }}
    >
      <h3>
        {runningTrendAggregation === 'week'
          ? `Week of ${selectedRunningTrendPoint.label}`
          : selectedRunningTrendPoint.label}
      </h3>
      <dl>
        <div>
          <dt>Distance</dt>
          <dd>{formatStatValue(selectedRunningTrendPoint.distance, 'km')}</dd>
        </div>
        <div>
          <dt>Pace</dt>
          <dd>
            {selectedRunningTrendPoint.paceSeconds !== null
              ? formatPaceSeconds(selectedRunningTrendPoint.paceSeconds)
              : '-'}
          </dd>
        </div>
        {showRunningMovingAverage && (
          <div>
            <dt>Moving avg</dt>
            <dd>
              {runningTrendMetric === 'distance'
                ? formatStatValue(
                    selectedRunningTrendPoint.movingAverageDistance,
                    'km',
                  )
                : selectedRunningTrendPoint.movingAveragePaceSeconds !== null
                  ? formatPaceSeconds(
                      selectedRunningTrendPoint.movingAveragePaceSeconds,
                    )
                  : '-'}
            </dd>
          </div>
        )}
      </dl>
    </aside>
  )
}
