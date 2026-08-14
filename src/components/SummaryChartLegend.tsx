import { formatStatValue } from '../formatters.js'
import type { SummaryChartLegendProps } from './chartComponentTypes.js'

export function SummaryChartLegend({
  chartMetrics,
  chartSeries,
  visibleMetrics,
  focusSiblingControl,
  toggleMetric,
}: SummaryChartLegendProps) {
  return (
    <dl className="stats-legend">
      {chartMetrics.map((metric) => {
        const series = chartSeries.find((line) => line.key === metric.key)

        return (
          <div
            className={visibleMetrics[metric.key] ? '' : 'inactive'}
            key={metric.key}
          >
            <dt>
              <button
                type="button"
                aria-pressed={visibleMetrics[metric.key]}
                onKeyDown={(event) => focusSiblingControl(event, 'button')}
                onClick={() => toggleMetric(metric.key)}
              >
                <span
                  className={`legend-swatch ${metric.className}`}
                  style={
                    metric.color ? { background: metric.color } : undefined
                  }
                />
                {metric.label}
              </button>
            </dt>
            <dd>{formatStatValue(series?.total ?? 0, metric.unit)}</dd>
          </div>
        )
      })}
    </dl>
  )
}
