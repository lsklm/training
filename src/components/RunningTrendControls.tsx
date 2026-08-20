import type { RunningTrendControlsProps } from './chartComponentTypes.js'

const runningTrendMetrics = [
  { label: 'Distance', value: 'distance' as const },
  { label: 'Pace', value: 'pace' as const },
]

const runningTrendRanges = [
  { label: 'All', value: 'all' as const },
  { label: '1Y', value: 'year' as const },
]

export function RunningTrendControls({
  runningTrendMetric,
  runningTrendExerciseOptions,
  selectedRunningTrendExerciseKey,
  runningTrendAggregation,
  runningTrendRange,
  chartAggregations,
  includeEmptyRunningPeriods,
  showRunningMovingAverage,
  focusSiblingControl,
  setSelectedRunningTrendDate,
  setSelectedRunningTrendExerciseKey,
  setRunningTrendMetric,
  setRunningTrendAggregation,
  setRunningTrendRange,
  setIncludeEmptyRunningPeriods,
  setShowRunningMovingAverage,
}: RunningTrendControlsProps) {
  return (
    <div className="chart-controls">
      {runningTrendExerciseOptions.length > 1 && (
        <div className="chart-control-group">
          <span>Exercise</span>
          <select
            aria-label="Trend exercise"
            value={selectedRunningTrendExerciseKey}
            onChange={(event) => {
              setSelectedRunningTrendDate(null)
              setSelectedRunningTrendExerciseKey(event.target.value)
            }}
          >
            {runningTrendExerciseOptions.map((exercise) => (
              <option value={exercise.key} key={exercise.key}>
                {exercise.label}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="chart-control-group">
        <span>Window</span>
        <div className="range-control" aria-label="Running trend window">
          {runningTrendRanges.map((range) => (
            <button
              type="button"
              aria-pressed={runningTrendRange === range.value}
              className={runningTrendRange === range.value ? 'active' : ''}
              key={range.value}
              onKeyDown={(event) => focusSiblingControl(event, 'button', true)}
              onClick={() => {
                setSelectedRunningTrendDate(null)
                setRunningTrendRange(range.value)
              }}
            >
              {range.label}
            </button>
          ))}
        </div>
      </div>

      <div className="chart-control-group">
        <span>Metric</span>
        <div className="range-control" aria-label="Running trend metric">
          {runningTrendMetrics.map((metric) => (
            <button
              type="button"
              aria-pressed={runningTrendMetric === metric.value}
              className={runningTrendMetric === metric.value ? 'active' : ''}
              key={metric.value}
              onKeyDown={(event) => focusSiblingControl(event, 'button', true)}
              onClick={() => {
                setSelectedRunningTrendDate(null)
                setRunningTrendMetric(metric.value)
              }}
            >
              {metric.label}
            </button>
          ))}
        </div>
      </div>

      <div className="chart-control-group">
        <span>Range</span>
        <div className="range-control" aria-label="Running trend range">
          {chartAggregations.map((aggregation) => (
            <button
              type="button"
              aria-pressed={runningTrendAggregation === aggregation.value}
              className={
                runningTrendAggregation === aggregation.value ? 'active' : ''
              }
              key={aggregation.value}
              onKeyDown={(event) => focusSiblingControl(event, 'button', true)}
              onClick={() => {
                setSelectedRunningTrendDate(null)
                setRunningTrendAggregation(aggregation.value)
              }}
            >
              {aggregation.label}
            </button>
          ))}
        </div>
      </div>

      <label className="chart-checkbox-control">
        <input
          type="checkbox"
          checked={includeEmptyRunningPeriods}
          onChange={(event) => {
            setSelectedRunningTrendDate(null)
            setIncludeEmptyRunningPeriods(event.target.checked)
          }}
        />
        <span>Empty periods</span>
      </label>

      <label className="chart-checkbox-control">
        <input
          type="checkbox"
          checked={showRunningMovingAverage}
          onChange={(event) => {
            setSelectedRunningTrendDate(null)
            setShowRunningMovingAverage(event.target.checked)
          }}
        />
        <span>Moving avg</span>
      </label>
    </div>
  )
}
