import {
  exerciseTypes,
  formatDurationSeconds,
  getExerciseValue,
  getNonRunningExerciseTypes,
} from '../trainingData.js'
import { formatStatValue } from '../formatters.js'
import type { SummarySelectedStat } from './chartComponentTypes.js'

type SummaryChartTooltipProps = {
  selectedStat: SummarySelectedStat
}

export function SummaryChartTooltip({ selectedStat }: SummaryChartTooltipProps) {
  return (
    <aside
      className="chart-tooltip"
      style={{
        left: `${Math.min(74, Math.max(10, (selectedStat.centerX / 800) * 100))}%`,
      }}
    >
      <h3>{selectedStat.tooltipTitle}</h3>
      <dl>
        <div>
          <dt>Distance</dt>
          <dd>{formatStatValue(selectedStat.distance, 'km')}</dd>
        </div>
        <div>
          <dt>Run time</dt>
          <dd>{formatDurationSeconds(selectedStat.runTimeSeconds)}</dd>
        </div>
        <div>
          <dt>Pace</dt>
          <dd>
            {selectedStat.distance > 0
              ? `${formatDurationSeconds(
                  Math.round(selectedStat.runTimeSeconds / selectedStat.distance),
                )} /km`
              : '-'}
          </dd>
        </div>
        {getNonRunningExerciseTypes(exerciseTypes).map((exercise) => (
          <div key={exercise.key}>
            <dt>{exercise.label}</dt>
            <dd>{getExerciseValue(selectedStat, exercise.key).toLocaleString()}</dd>
          </div>
        ))}
      </dl>
    </aside>
  )
}
