import { useState } from 'react'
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
          aria-label={expanded ? 'Collapse Running Trend' : 'Expand Running Trend'}
          aria-controls="running-trend-panel"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
        >
          <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        <h2
          className="section-title"
          id="running-trend-title"
          tabIndex={0}
          aria-expanded={expanded}
          aria-controls="running-trend-panel"
          onClick={() => setExpanded((current) => !current)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              setExpanded((current) => !current)
            }
          }}
        >
          {runningTrendExerciseLabel} Trend
        </h2>
        {expanded && (
          <button
            type="button"
            className="summary-controls-menu-button"
            aria-label={controlsOpen ? 'Close Running Trend controls' : 'Open Running Trend controls'}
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
        )}
      </div>

      <section
        className="stats-panel"
        id="running-trend-panel"
        aria-labelledby="running-trend-title"
        hidden={!expanded}
      >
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
