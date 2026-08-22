import { Fragment } from 'react'
import { formatDurationSeconds } from '../trainingData.js'
import { formatChartBarValue, formatStatValue } from '../formatters.js'
import type { ChartAggregation } from '../appTypes.js'
import type {
  FocusSiblingControl,
  SummaryChartDateLabel,
  SummaryChartSeries,
  SummaryChartTarget,
} from './chartComponentTypes.js'

type SummaryChartSvgProps = {
  chartAggregation: ChartAggregation
  chartScales: {
    distance: number[]
    reps: number[]
  }
  chartSeries: SummaryChartSeries[]
  chartDayTargets: SummaryChartTarget[]
  chartDateLabels: SummaryChartDateLabel[]
  hasChartData: boolean
  selectedStatDate: string | null
  focusSiblingControl: FocusSiblingControl
  setSelectedStatDate: (date: string | null) => void
}

export function SummaryChartSvg({
  chartAggregation,
  chartScales,
  chartSeries,
  chartDayTargets,
  chartDateLabels,
  hasChartData,
  selectedStatDate,
  focusSiblingControl,
  setSelectedStatDate,
}: SummaryChartSvgProps) {
  const selectedTarget =
    chartDayTargets.find((stat) => stat.date === selectedStatDate) ?? null

  return (
    <svg
      className="stats-chart"
      viewBox="0 0 800 250"
      role="img"
      aria-labelledby="stats-title"
    >
      <line x1="50" y1="40" x2="50" y2="176" />
      <line x1="750" y1="40" x2="750" y2="176" />
      <line x1="50" y1="176" x2="750" y2="176" />
      {hasChartData && <line x1="50" y1="108" x2="750" y2="108" />}
      <line x1="50" y1="40" x2="750" y2="40" />

      {selectedTarget && (
        <rect
          className="chart-day-highlight"
          x={selectedTarget.x}
          y="40"
          width={selectedTarget.width}
          height="136"
        />
      )}

      {chartScales.distance.map((value, index) => (
        <text
          className="axis-label distance-label"
          key={`distance-${index}`}
          x="42"
          y={44 + index * 68}
        >
          {formatStatValue(value, 'km')}
        </text>
      ))}

      {hasChartData &&
        chartScales.reps.map((value, index) => (
          <text
            className="axis-label reps-label"
            key={`reps-${index}`}
            x="758"
            y={44 + index * 68}
          >
            {Math.round(value).toLocaleString()}
          </text>
        ))}

      {chartSeries.map((series) => (
        <g
          className={series.className}
          key={series.key}
          style={series.color ? { color: series.color } : undefined}
        >
          {series.bars.map((bar) => (
            <Fragment key={bar.date}>
              <rect
                x={bar.x}
                y={bar.y}
                width={bar.width}
                height={bar.height}
                rx="1.5"
              />
              {chartAggregation !== 'day' && bar.value > 0 && (
                <text
                  className="chart-value-label"
                  x={bar.x + bar.width / 2}
                  y={Math.max(14, bar.y - 6)}
                >
                  {formatChartBarValue(bar.value, series.unit)}
                </text>
              )}
            </Fragment>
          ))}
        </g>
      ))}

      {chartDayTargets.map((stat) => (
        <rect
          className="chart-hit-area"
          key={stat.date}
          tabIndex={0}
          aria-label={`${stat.tooltipTitle}: ${formatStatValue(
            stat.distance,
            'km',
          )}, ${formatDurationSeconds(stat.runTimeSeconds)}, ${
            stat.distance > 0
              ? `${formatDurationSeconds(
                  Math.round(stat.runTimeSeconds / stat.distance),
                )} per km`
              : 'pace not available'
          }`}
          x={stat.x}
          y="40"
          width={stat.width}
          height="136"
          onBlur={() => setSelectedStatDate(null)}
          onFocus={() => setSelectedStatDate(stat.date)}
          onKeyDown={(event) => focusSiblingControl(event, '.chart-hit-area')}
          onMouseEnter={() => setSelectedStatDate(stat.date)}
          onMouseLeave={() => setSelectedStatDate(null)}
        />
      ))}

      {chartDateLabels.map((label) => (
        <Fragment key={label.date}>
          <line
            className="date-tick"
            x1={label.x}
            x2={label.x}
            y1="176"
            y2="186"
          />
          <text className="date-label" x={label.x} y="205">
            {label.label}
          </text>
        </Fragment>
      ))}
    </svg>
  )
}
