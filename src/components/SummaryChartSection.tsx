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
  return (
    <>
      <div className="section-title-row">
        <h2 className="section-title" id="stats-title">
          Last {chartRange} Days
        </h2>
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

      <section className="stats-panel" aria-labelledby="stats-title">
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
