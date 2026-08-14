import type {
  ChartAggregation,
  RunningTrendMetric,
} from '../appTypes.js'
import { ChartEmptyState } from './ChartEmptyState.js'
import { RunningTrendControls } from './RunningTrendControls.js'
import { RunningTrendLegend } from './RunningTrendLegend.js'
import { RunningTrendSvg } from './RunningTrendSvg.js'
import { RunningTrendTooltip } from './RunningTrendTooltip.js'
import type {
  FocusSiblingControl,
  RunningTrend,
  RunningTrendTarget,
  SelectedRunningTrendPoint,
} from './chartComponentTypes.js'

type RunningTrendSectionProps = {
  runningTrend: RunningTrend
  runningTrendTargets: RunningTrendTarget[]
  selectedRunningTrendPoint: SelectedRunningTrendPoint | null
  runningTrendMetric: RunningTrendMetric
  runningTrendAggregation: ChartAggregation
  chartAggregations: Array<{ label: string; value: ChartAggregation }>
  includeEmptyRunningPeriods: boolean
  showRunningMovingAverage: boolean
  hasRunningTrendData: boolean
  hasRunningTrendMetricData: boolean
  focusSiblingControl: FocusSiblingControl
  setSelectedRunningTrendDate: (date: string | null) => void
  setRunningTrendMetric: (metric: RunningTrendMetric) => void
  setRunningTrendAggregation: (aggregation: ChartAggregation) => void
  setIncludeEmptyRunningPeriods: (includeEmptyPeriods: boolean) => void
  setShowRunningMovingAverage: (showMovingAverage: boolean) => void
}

export function RunningTrendSection({
  runningTrend,
  runningTrendTargets,
  selectedRunningTrendPoint,
  runningTrendMetric,
  runningTrendAggregation,
  chartAggregations,
  includeEmptyRunningPeriods,
  showRunningMovingAverage,
  hasRunningTrendData,
  hasRunningTrendMetricData,
  focusSiblingControl,
  setSelectedRunningTrendDate,
  setRunningTrendMetric,
  setRunningTrendAggregation,
  setIncludeEmptyRunningPeriods,
  setShowRunningMovingAverage,
}: RunningTrendSectionProps) {
  return (
    <>
      <div className="section-title-row">
        <h2 className="section-title" id="running-trend-title">
          Running Trend
        </h2>
        <RunningTrendControls
          runningTrendMetric={runningTrendMetric}
          runningTrendAggregation={runningTrendAggregation}
          chartAggregations={chartAggregations}
          includeEmptyRunningPeriods={includeEmptyRunningPeriods}
          showRunningMovingAverage={showRunningMovingAverage}
          focusSiblingControl={focusSiblingControl}
          setSelectedRunningTrendDate={setSelectedRunningTrendDate}
          setRunningTrendMetric={setRunningTrendMetric}
          setRunningTrendAggregation={setRunningTrendAggregation}
          setIncludeEmptyRunningPeriods={setIncludeEmptyRunningPeriods}
          setShowRunningMovingAverage={setShowRunningMovingAverage}
        />
      </div>

      <section className="stats-panel" aria-labelledby="running-trend-title">
        <div className="stats-card running-trend-card">
          <RunningTrendSvg
            runningTrend={runningTrend}
            runningTrendTargets={runningTrendTargets}
            runningTrendMetric={runningTrendMetric}
            runningTrendAggregation={runningTrendAggregation}
            showRunningMovingAverage={showRunningMovingAverage}
            hasRunningTrendMetricData={hasRunningTrendMetricData}
            focusSiblingControl={focusSiblingControl}
            setSelectedRunningTrendDate={setSelectedRunningTrendDate}
          />

          {!hasRunningTrendMetricData && (
            <ChartEmptyState
              title={
                hasRunningTrendData ? 'No pace data yet' : 'No running data yet'
              }
            >
              {hasRunningTrendData
                ? 'Add running time to saved runs. Average pace will appear here.'
                : 'Add running distance and time above. Saved running trends will appear here.'}
            </ChartEmptyState>
          )}

          {selectedRunningTrendPoint && (
            <RunningTrendTooltip
              selectedRunningTrendPoint={selectedRunningTrendPoint}
              runningTrendMetric={runningTrendMetric}
              runningTrendAggregation={runningTrendAggregation}
              showRunningMovingAverage={showRunningMovingAverage}
            />
          )}

          <RunningTrendLegend
            runningTrend={runningTrend}
            runningTrendMetric={runningTrendMetric}
            runningTrendAggregation={runningTrendAggregation}
            showRunningMovingAverage={showRunningMovingAverage}
            hasRunningTrendMetricData={hasRunningTrendMetricData}
          />
        </div>
      </section>
    </>
  )
}
