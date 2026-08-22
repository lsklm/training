import type {
  ChartAggregation,
  RunningTrendMetric,
  RunningTrendRange,
} from '../appTypes.js'
import type { ExerciseType } from '../trainingData.js'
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
  runningTrendExerciseLabel: string
  runningTrendExerciseOptions: ExerciseType[]
  selectedRunningTrendExerciseKey: string
  runningTrendAggregation: ChartAggregation
  runningTrendRange: RunningTrendRange
  chartAggregations: Array<{ label: string; value: ChartAggregation }>
  includeEmptyRunningPeriods: boolean
  showRunningMovingAverage: boolean
  hasRunningTrendData: boolean
  hasRunningTrendMetricData: boolean
  focusSiblingControl: FocusSiblingControl
  setSelectedRunningTrendDate: (date: string | null) => void
  setSelectedRunningTrendExerciseKey: (exerciseKey: string) => void
  setRunningTrendMetric: (metric: RunningTrendMetric) => void
  setRunningTrendAggregation: (aggregation: ChartAggregation) => void
  setRunningTrendRange: (range: RunningTrendRange) => void
  setIncludeEmptyRunningPeriods: (includeEmptyPeriods: boolean) => void
  setShowRunningMovingAverage: (showMovingAverage: boolean) => void
}

export function RunningTrendSection({
  runningTrend,
  runningTrendTargets,
  selectedRunningTrendPoint,
  runningTrendMetric,
  runningTrendExerciseLabel,
  runningTrendExerciseOptions,
  selectedRunningTrendExerciseKey,
  runningTrendAggregation,
  runningTrendRange,
  chartAggregations,
  includeEmptyRunningPeriods,
  showRunningMovingAverage,
  hasRunningTrendData,
  hasRunningTrendMetricData,
  focusSiblingControl,
  setSelectedRunningTrendDate,
  setSelectedRunningTrendExerciseKey,
  setRunningTrendMetric,
  setRunningTrendAggregation,
  setRunningTrendRange,
  setIncludeEmptyRunningPeriods,
  setShowRunningMovingAverage,
}: RunningTrendSectionProps) {
  return (
    <>
      <div className="section-title-row">
        <h2 className="section-title" id="running-trend-title">
          {runningTrendExerciseLabel} Trend
        </h2>
        <RunningTrendControls
          runningTrendMetric={runningTrendMetric}
          runningTrendExerciseOptions={runningTrendExerciseOptions}
          selectedRunningTrendExerciseKey={selectedRunningTrendExerciseKey}
          runningTrendAggregation={runningTrendAggregation}
          runningTrendRange={runningTrendRange}
          chartAggregations={chartAggregations}
          includeEmptyRunningPeriods={includeEmptyRunningPeriods}
          showRunningMovingAverage={showRunningMovingAverage}
          focusSiblingControl={focusSiblingControl}
          setSelectedRunningTrendDate={setSelectedRunningTrendDate}
          setSelectedRunningTrendExerciseKey={setSelectedRunningTrendExerciseKey}
          setRunningTrendMetric={setRunningTrendMetric}
          setRunningTrendAggregation={setRunningTrendAggregation}
          setRunningTrendRange={setRunningTrendRange}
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
            selectedRunningTrendDate={selectedRunningTrendPoint?.date ?? null}
            focusSiblingControl={focusSiblingControl}
            setSelectedRunningTrendDate={setSelectedRunningTrendDate}
          />

          {!hasRunningTrendMetricData && (
            <ChartEmptyState
              title={
                hasRunningTrendData
                  ? 'No pace data yet'
                  : `No ${runningTrendExerciseLabel.toLowerCase()} data yet`
              }
            >
              {hasRunningTrendData
                ? `Add time to saved ${runningTrendExerciseLabel.toLowerCase()} entries. Average pace will appear here.`
                : `Add ${runningTrendExerciseLabel.toLowerCase()} distance and time above. Saved trends will appear here.`}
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
