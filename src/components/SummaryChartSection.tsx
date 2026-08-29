import { useState } from 'react'
import type {
  ChartAggregation,
  ChartMetric,
  ChartRange,
} from '../appTypes.js'
import { ChartEmptyState } from './ChartEmptyState.js'
import { SummaryChartControls } from './SummaryChartControls.js'
import { SummaryChartLegend } from './SummaryChartLegend.js'
import { SummaryChartSvg } from './SummaryChartSvg.js'
import { SummaryChartTooltip } from './SummaryChartTooltip.js'
import type {
  FocusSiblingControl,
  SummaryChartDateLabel,
  SummaryChartSeries,
  SummaryChartTarget,
  SummarySelectedStat,
} from './chartComponentTypes.js'

type SummaryChartSectionProps = {
  chartRange: ChartRange
  chartAggregation: ChartAggregation
  chartAggregations: Array<{ label: string; value: ChartAggregation }>
  chartRanges: ChartRange[]
  chartMetrics: ChartMetric[]
  chartScales: {
    distance: number[]
    reps: number[]
  }
  chartSeries: SummaryChartSeries[]
  chartDayTargets: SummaryChartTarget[]
  chartDateLabels: SummaryChartDateLabel[]
  visibleMetrics: Record<string, boolean>
  hasChartData: boolean
  selectedStat: SummarySelectedStat | null
  focusSiblingControl: FocusSiblingControl
  setChartAggregation: (aggregation: ChartAggregation) => void
  setChartRange: (range: ChartRange) => void
  setSelectedStatDate: (date: string | null) => void
  toggleMetric: (metricKey: string) => void
}

export function SummaryChartSection({
  chartRange,
  chartAggregation,
  chartAggregations,
  chartRanges,
  chartMetrics,
  chartScales,
  chartSeries,
  chartDayTargets,
  chartDateLabels,
  visibleMetrics,
  hasChartData,
  selectedStat,
  focusSiblingControl,
  setChartAggregation,
  setChartRange,
  setSelectedStatDate,
  toggleMetric,
}: SummaryChartSectionProps) {
  const [expanded, setExpanded] = useState(
    () => typeof window === 'undefined' || window.innerWidth > 760,
  )
  const [controlsOpen, setControlsOpen] = useState(false)

  return (
    <>
      <div className={`section-title-row collapsible-heading ${expanded ? '' : 'collapsed-heading'} ${controlsOpen ? 'controls-open' : ''}`}>
        <button
          type="button"
          className="summary-collapse-button"
          aria-label={expanded ? 'Collapse Last 30 Days' : 'Expand Last 30 Days'}
          aria-controls="stats-panel"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
        >
          <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        <h2
          className="section-title"
          id="stats-title"
          tabIndex={0}
          aria-expanded={expanded}
          aria-controls="stats-panel"
          onClick={() => setExpanded((current) => !current)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              setExpanded((current) => !current)
            }
          }}
        >
          Last {chartRange} Days
        </h2>
        {expanded && (
          <button
            type="button"
            className="summary-controls-menu-button"
            aria-label={controlsOpen ? 'Close chart controls' : 'Open chart controls'}
            aria-expanded={controlsOpen}
            onClick={() => setControlsOpen((open) => !open)}
          >
            <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
              {controlsOpen ? <path d="m6 6 12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        )}
        {expanded && (
          <div className="collapsible-controls">
            <SummaryChartControls
            chartRange={chartRange}
            chartAggregation={chartAggregation}
            chartAggregations={chartAggregations}
            chartRanges={chartRanges}
            focusSiblingControl={focusSiblingControl}
            setChartAggregation={setChartAggregation}
            setChartRange={setChartRange}
            setSelectedStatDate={setSelectedStatDate}
            />
          </div>
        )}
      </div>

      <section
        className="stats-panel"
        id="stats-panel"
        aria-labelledby="stats-title"
        hidden={!expanded}
      >
        <div className="stats-card summary-stats-card">
          <SummaryChartSvg
            chartAggregation={chartAggregation}
            chartScales={chartScales}
            chartSeries={chartSeries}
            chartDayTargets={chartDayTargets}
            chartDateLabels={chartDateLabels}
            hasChartData={hasChartData}
            selectedStatDate={selectedStat?.date ?? null}
            focusSiblingControl={focusSiblingControl}
            setSelectedStatDate={setSelectedStatDate}
          />

          {!hasChartData && (
            <ChartEmptyState title="No chart data yet">
              Add an entry above to save it in data/training-log.json. Saved
              distance and exercise totals will appear here for the selected
              range.
            </ChartEmptyState>
          )}

          <SummaryChartLegend
            chartMetrics={chartMetrics}
            chartSeries={chartSeries}
            visibleMetrics={visibleMetrics}
            focusSiblingControl={focusSiblingControl}
            toggleMetric={toggleMetric}
          />

          {selectedStat && <SummaryChartTooltip selectedStat={selectedStat} />}
        </div>
      </section>
    </>
  )
}
