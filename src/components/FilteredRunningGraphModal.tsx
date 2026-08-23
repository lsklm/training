import { useState } from 'react'
import type { MutableRefObject } from 'react'
import type { ChartAggregation } from '../appTypes.js'
import { ChartEmptyState } from './ChartEmptyState.js'
import { RunningTrendLegend } from './RunningTrendLegend.js'
import { RunningTrendSvg } from './RunningTrendSvg.js'
import { RunningTrendTooltip } from './RunningTrendTooltip.js'
import type {
  FocusSiblingControl,
  RunningTrend,
  RunningTrendTarget,
  SelectedRunningTrendPoint,
} from './chartComponentTypes.js'

type FilteredRunningGraphModalProps = {
  runningExerciseLabel: string
  runningTrendAggregation: ChartAggregation
  distanceTrend: RunningTrend
  distanceTargets: RunningTrendTarget[]
  hasDistanceData: boolean
  paceTrend: RunningTrend
  paceTargets: RunningTrendTarget[]
  hasPaceData: boolean
  filteredEntryCount: number
  graphModalRef: MutableRefObject<HTMLElement | null>
  graphCloseButtonRef: MutableRefObject<HTMLButtonElement | null>
  focusSiblingControl: FocusSiblingControl
  closeGraph: () => void
}

export function FilteredRunningGraphModal({
  runningExerciseLabel,
  runningTrendAggregation,
  distanceTrend,
  distanceTargets,
  hasDistanceData,
  paceTrend,
  paceTargets,
  hasPaceData,
  filteredEntryCount,
  graphModalRef,
  graphCloseButtonRef,
  focusSiblingControl,
  closeGraph,
}: FilteredRunningGraphModalProps) {
  const [selectedDistanceDate, setSelectedDistanceDate] = useState<string | null>(
    null,
  )
  const [selectedPaceDate, setSelectedPaceDate] = useState<string | null>(null)
  const selectedDistancePoint =
    distanceTargets.find((point) => point.date === selectedDistanceDate) ??
    null
  const selectedPacePoint =
    paceTargets.find((point) => point.date === selectedPaceDate) ?? null

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={closeGraph}>
      <section
        aria-labelledby="filtered-running-graph-title"
        aria-modal="true"
        className="modal graph-modal"
        role="dialog"
        ref={graphModalRef}
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div>
          <h2 id="filtered-running-graph-title">
            Filtered {runningExerciseLabel} Graph
          </h2>
          <p>{filteredEntryCount} filtered log entries</p>
        </div>

        <div className="filtered-graph-grid">
          <section
            className="stats-card running-trend-card filtered-graph-card"
            aria-labelledby="filtered-running-distance-title"
          >
            <h3 id="filtered-running-distance-title">Distance</h3>
            <RunningTrendSvg
              runningTrend={distanceTrend}
              runningTrendTargets={distanceTargets}
              runningTrendMetric="distance"
              runningTrendAggregation={runningTrendAggregation}
              showRunningMovingAverage={true}
              hasRunningTrendMetricData={hasDistanceData}
              selectedRunningTrendDate={selectedDistanceDate}
              titleId="filtered-running-distance-title"
              focusSiblingControl={focusSiblingControl}
              setSelectedRunningTrendDate={setSelectedDistanceDate}
            />

            {!hasDistanceData && (
              <ChartEmptyState title="No distance data">
                {`No filtered ${runningExerciseLabel.toLowerCase()} distance entries.`}
              </ChartEmptyState>
            )}

            {selectedDistancePoint && (
              <RunningTrendTooltip
                selectedRunningTrendPoint={
                  selectedDistancePoint as SelectedRunningTrendPoint
                }
                runningTrendMetric="distance"
                runningTrendAggregation={runningTrendAggregation}
                showRunningMovingAverage={true}
              />
            )}

            <RunningTrendLegend
              runningTrend={distanceTrend}
              runningTrendMetric="distance"
              runningTrendAggregation={runningTrendAggregation}
              showRunningMovingAverage={true}
              hasRunningTrendMetricData={hasDistanceData}
            />
          </section>

          <section
            className="stats-card running-trend-card filtered-graph-card"
            aria-labelledby="filtered-running-pace-title"
          >
            <h3 id="filtered-running-pace-title">Pace</h3>
            <RunningTrendSvg
              runningTrend={paceTrend}
              runningTrendTargets={paceTargets}
              runningTrendMetric="pace"
              runningTrendAggregation={runningTrendAggregation}
              showRunningMovingAverage={true}
              hasRunningTrendMetricData={hasPaceData}
              selectedRunningTrendDate={selectedPaceDate}
              titleId="filtered-running-pace-title"
              focusSiblingControl={focusSiblingControl}
              setSelectedRunningTrendDate={setSelectedPaceDate}
            />

            {!hasPaceData && (
              <ChartEmptyState title="No pace data">
                {`No filtered ${runningExerciseLabel.toLowerCase()} entries include time.`}
              </ChartEmptyState>
            )}

            {selectedPacePoint && (
              <RunningTrendTooltip
                selectedRunningTrendPoint={
                  selectedPacePoint as SelectedRunningTrendPoint
                }
                runningTrendMetric="pace"
                runningTrendAggregation={runningTrendAggregation}
                showRunningMovingAverage={true}
              />
            )}

            <RunningTrendLegend
              runningTrend={paceTrend}
              runningTrendMetric="pace"
              runningTrendAggregation={runningTrendAggregation}
              showRunningMovingAverage={true}
              hasRunningTrendMetricData={hasPaceData}
            />
          </section>
        </div>

        <div className="modal-actions">
          <button type="button" ref={graphCloseButtonRef} onClick={closeGraph}>
            Close
          </button>
        </div>
      </section>
    </div>
  )
}
