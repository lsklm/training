import type { SummaryChartControlsProps } from './chartComponentTypes.js'

export function SummaryChartControls({
  chartRange,
  chartAggregation,
  chartAggregations,
  chartRanges,
  focusSiblingControl,
  setChartAggregation,
  setChartRange,
  setSelectedStatDate,
}: SummaryChartControlsProps) {
  return (
    <div className="chart-controls">
      <div className="chart-control-group">
        <span>View</span>
        <div className="range-control" aria-label="Chart aggregation">
          {chartAggregations.map((aggregation) => (
            <button
              type="button"
              aria-pressed={chartAggregation === aggregation.value}
              className={chartAggregation === aggregation.value ? 'active' : ''}
              key={aggregation.value}
              onKeyDown={(event) => focusSiblingControl(event, 'button', true)}
              onClick={() => {
                setChartAggregation(aggregation.value)
                setSelectedStatDate(null)
              }}
            >
              {aggregation.label}
            </button>
          ))}
        </div>
      </div>

      <div className="chart-control-group">
        <span>Range</span>
        <div className="range-control" aria-label="Chart range">
          {chartRanges.map((range) => (
            <button
              type="button"
              aria-pressed={chartRange === range}
              className={chartRange === range ? 'active' : ''}
              key={range}
              onKeyDown={(event) => focusSiblingControl(event, 'button', true)}
              onClick={() => {
                setChartRange(range)
                setSelectedStatDate(null)
              }}
            >
              {range}d
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
