import { Fragment } from 'react'
import { formatPaceSeconds, formatStatValue } from '../formatters.js'
import type {
  ChartAggregation,
  RunningTrendMetric,
} from '../appTypes.js'
import type {
  FocusSiblingControl,
  RunningTrend,
  RunningTrendTarget,
} from './chartComponentTypes.js'

type RunningTrendSvgProps = {
  runningTrend: RunningTrend
  runningTrendTargets: RunningTrendTarget[]
  runningTrendMetric: RunningTrendMetric
  runningTrendAggregation: ChartAggregation
  showRunningMovingAverage: boolean
  hasRunningTrendMetricData: boolean
  selectedRunningTrendDate: string | null
  titleId?: string
  focusSiblingControl: FocusSiblingControl
  setSelectedRunningTrendDate: (date: string | null) => void
}

export function RunningTrendSvg({
  runningTrend,
  runningTrendTargets,
  runningTrendMetric,
  runningTrendAggregation,
  showRunningMovingAverage,
  hasRunningTrendMetricData,
  selectedRunningTrendDate,
  titleId = 'running-trend-title',
  focusSiblingControl,
  setSelectedRunningTrendDate,
}: RunningTrendSvgProps) {
  const scale =
    runningTrendMetric === 'distance'
      ? runningTrend.distanceScale
      : runningTrend.paceScale
  const trendLineClass =
    runningTrendMetric === 'distance' ? 'trend-distance-line' : 'trend-pace-line'
  const selectedTarget =
    runningTrendTargets.find((point) => point.date === selectedRunningTrendDate) ??
    null

  return (
    <svg
      className="stats-chart running-trend-chart"
      viewBox="0 0 800 250"
      role="img"
      aria-labelledby={titleId}
    >
      <line x1="72" y1="34" x2="72" y2="176" />
      <line x1="760" y1="34" x2="760" y2="176" />
      <line x1="72" y1="176" x2="760" y2="176" />
      {hasRunningTrendMetricData && <line x1="72" y1="105" x2="760" y2="105" />}
      <line x1="72" y1="34" x2="760" y2="34" />

      {selectedTarget && (
        <rect
          className="chart-day-highlight"
          x={selectedTarget.hitX}
          y="34"
          width={selectedTarget.hitWidth}
          height="142"
        />
      )}

      {hasRunningTrendMetricData &&
        scale.map((value, index) => (
          <text
            className="axis-label distance-label"
            key={`trend-scale-${index}`}
            x="62"
            y={38 + index * 71}
          >
            {runningTrendMetric === 'distance'
              ? formatStatValue(value, 'km')
              : formatPaceSeconds(value)}
          </text>
        ))}

      {hasRunningTrendMetricData && (
        <>
          <line
            className={`trend-average-line ${trendLineClass}`}
            x1="72"
            x2="760"
            y1={
              runningTrendMetric === 'distance'
                ? runningTrend.averageDistanceY
                : (runningTrend.averagePaceY ?? 176)
            }
            y2={
              runningTrendMetric === 'distance'
                ? runningTrend.averageDistanceY
                : (runningTrend.averagePaceY ?? 176)
            }
          />
          <path
            className={`trend-line ${trendLineClass} ${
              showRunningMovingAverage ? 'trend-raw-line-muted' : ''
            }`}
            d={
              runningTrendMetric === 'distance'
                ? runningTrend.distancePath
                : runningTrend.pacePath
            }
          />

          {showRunningMovingAverage && (
            <path
              className={`trend-line trend-moving-average-line ${trendLineClass}`}
              d={
                runningTrendMetric === 'distance'
                  ? runningTrend.movingAverageDistancePath
                  : runningTrend.movingAveragePacePath
              }
            />
          )}

          {runningTrendTargets.map((point) => (
            <rect
              className="chart-hit-area"
              key={`running-hit-${point.date}`}
              tabIndex={0}
              aria-label={`${
                runningTrendAggregation === 'week'
                  ? `Week of ${point.label}`
                  : point.label
              }: ${formatStatValue(point.distance, 'km')}, pace ${
                point.paceSeconds !== null
                  ? formatPaceSeconds(point.paceSeconds)
                  : 'not available'
              }`}
              x={point.hitX}
              y="34"
              width={point.hitWidth}
              height="142"
              onBlur={() => setSelectedRunningTrendDate(null)}
              onFocus={() => setSelectedRunningTrendDate(point.date)}
              onKeyDown={(event) =>
                focusSiblingControl(event, '.chart-hit-area')
              }
              onMouseEnter={() => setSelectedRunningTrendDate(point.date)}
              onMouseLeave={(event) => {
                if (document.activeElement !== event.currentTarget) {
                  setSelectedRunningTrendDate(null)
                }
              }}
            />
          ))}

          {runningTrend.dateLabels.map((point) => (
            <Fragment key={`trend-label-${point.date}`}>
              <line
                className="date-tick"
                x1={point.x}
                x2={point.x}
                y1="176"
                y2="186"
              />
              <text className="date-label" x={point.x} y="205">
                {point.label}
              </text>
            </Fragment>
          ))}
        </>
      )}
    </svg>
  )
}
