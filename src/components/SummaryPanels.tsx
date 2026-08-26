import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import {
  formatDurationSeconds,
  getExerciseValue,
  getNonRunningExerciseTypes,
} from '../trainingData.js'
import type { ExerciseType } from '../trainingData.js'
import { formatDate, formatStatValue } from '../formatters.js'
import type {
  PeriodTotals,
  PersonalBest,
  PersonalBestMode,
} from '../appTypes.js'

type SummaryPanelsProps = {
  personalBests: PersonalBest[]
  personalBestMode: PersonalBestMode
  exerciseTypes: ExerciseType[]
  periodTotals: {
    week: PeriodTotals
    month: PeriodTotals
    year: PeriodTotals
    lastYear: PeriodTotals
    all: PeriodTotals
  }
  totalsVisibility: Record<string, boolean>
  focusSiblingControl: (
    event: ReactKeyboardEvent<Element>,
    selector: string,
    shouldClick?: boolean,
  ) => void
  setPersonalBestMode: (mode: PersonalBestMode) => void
  scrollToLogDate: (date: string) => void
}

export function SummaryPanels({
  personalBests,
  personalBestMode,
  exerciseTypes,
  periodTotals,
  totalsVisibility,
  focusSiblingControl,
  setPersonalBestMode,
  scrollToLogDate,
}: SummaryPanelsProps) {
  const distanceTimeExercises = exerciseTypes.filter(
    (exercise) =>
      exercise.kind === 'distanceTime' && totalsVisibility[exercise.key] !== false,
  )
  const countExercises = getNonRunningExerciseTypes(exerciseTypes).filter(
    (exercise) =>
      exercise.kind !== 'distanceTime' && totalsVisibility[exercise.key] !== false,
  )

  return (
    <>
      <div className="section-title-row">
        <h2 className="section-title" id="personal-bests-title">Personal Bests</h2>
        <div className="chart-controls">
          <div className="chart-control-group">
            <span>Best</span>
            <div className="range-control" aria-label="Personal best mode">
              {[
                { label: 'Set', value: 'set' as const },
                { label: 'Total', value: 'total' as const },
              ].map((mode) => (
                <button
                  type="button"
                  aria-pressed={personalBestMode === mode.value}
                  className={personalBestMode === mode.value ? 'active' : ''}
                  key={mode.value}
                  onKeyDown={(event) =>
                    focusSiblingControl(event, 'button', true)
                  }
                  onClick={() => setPersonalBestMode(mode.value)}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <section className="personal-bests-panel" aria-labelledby="personal-bests-title">
        {personalBests.map((best) => (
          <button
            type="button"
            className="personal-best-card"
            disabled={!best.date}
            key={best.label}
            onClick={() => scrollToLogDate(best.date)}
          >
            <h3>{best.label}</h3>
            {best.items ? (
              <dl className="personal-best-details">
                {best.items.map((item) => (
                  <div key={item.label}>
                    <dt>{item.label}</dt>
                    <dd>
                      <strong>{item.value}</strong>
                      {item.date ? (
                        <time dateTime={item.date}>{formatDate(item.date)}</time>
                      ) : (
                        <span>No record yet</span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <>
                <p>{best.value}</p>
                {best.date ? (
                  <time dateTime={best.date}>{formatDate(best.date)}</time>
                ) : (
                  <span>No record yet</span>
                )}
              </>
            )}
          </button>
        ))}
      </section>

      <h2 className="section-title" id="totals-title">Totals</h2>
      <section className="totals-panel" aria-labelledby="totals-title">
        {[
          { label: 'This Week', totals: periodTotals.week },
          { label: 'This Month', totals: periodTotals.month },
          { label: 'This Year', totals: periodTotals.year },
          { label: 'Last Year', totals: periodTotals.lastYear },
          { label: 'Total', totals: periodTotals.all },
        ].map((period) => (
          <article className="totals-card" key={period.label}>
            <h3>{period.label}</h3>
            <dl>
              {distanceTimeExercises.flatMap((exercise) => {
                const totals = period.totals.distanceTime[exercise.key] ?? {
                  distance: 0,
                  runTimeSeconds: 0,
                }

                return [
                  <div
                    className="totals-distance-time-heading"
                    key={`${exercise.key}-heading`}
                  >
                    <dt>{exercise.label}</dt>
                  </div>,
                  <div
                    className="totals-distance-time-metric"
                    key={`${exercise.key}-distance`}
                  >
                    <dt>Distance</dt>
                    <dd>{formatStatValue(totals.distance, 'km')}</dd>
                  </div>,
                  <div
                    className="totals-distance-time-metric"
                    key={`${exercise.key}-time`}
                  >
                    <dt>Time</dt>
                    <dd>{formatDurationSeconds(totals.runTimeSeconds)}</dd>
                  </div>,
                  <div
                    className="totals-distance-time-metric"
                    key={`${exercise.key}-pace`}
                  >
                    <dt>Pace</dt>
                    <dd>
                      {totals.distance > 0 && totals.runTimeSeconds > 0
                        ? `${formatDurationSeconds(
                            Math.round(
                              totals.runTimeSeconds / totals.distance,
                            ),
                          )} /km`
                        : '-'}
                    </dd>
                  </div>,
                ]
              })}
              {countExercises.map((exercise) => (
                <div key={exercise.key}>
                  <dt>{exercise.label}</dt>
                  <dd>
                    {formatStatValue(
                      getExerciseValue(period.totals, exercise.key),
                      exercise.kind === 'weightedSets'
                        ? 'kg'
                        : exercise.kind === 'distanceTime'
                          ? 'km'
                          : '',
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </section>
    </>
  )
}
