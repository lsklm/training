import type {
  KeyboardEvent as ReactKeyboardEvent,
  MutableRefObject,
} from 'react'
import {
  exerciseTypes,
  getDistanceTimeActivityValue,
  getExerciseSets,
  getNonRunningExerciseTypes,
  isRunningExercise,
} from '../trainingData.js'
import type { TrainingEntry } from '../trainingData.js'
import type { GoalSettings } from '../appTypes.js'
import {
  formatDate,
  formatDistanceTimeDetails,
  formatDistanceTimeDistance,
  formatDistanceTimePace,
  formatDistanceTimeTime,
  formatExerciseDetails,
  formatExerciseDisplayValue,
} from '../formatters.js'
import { isExerciseGoal, isGoalPace } from '../goals.js'

type LogSectionProps = {
  entries: TrainingEntry[]
  totalEntryCount: number
  showOnlyGoalRows: boolean
  goalSettings: GoalSettings
  logStartDate: string
  logEndDate: string
  defaultLogStartDate: string
  defaultLogEndDate: string
  logSearch: string
  logExerciseFilter: string
  highlightedLogDate: string | null
  logRowRefs: MutableRefObject<Record<string, HTMLTableRowElement | null>>
  focusSiblingControl: (
    event: ReactKeyboardEvent<Element>,
    selector: string,
    shouldClick?: boolean,
  ) => void
  setShowOnlyGoalRows: (showOnlyGoalRows: boolean) => void
  setLogStartDate: (date: string) => void
  setLogEndDate: (date: string) => void
  setLogSearch: (search: string) => void
  setLogExerciseFilter: (exerciseKey: string) => void
  openGoalSettings: () => void
  openFilteredRunningGraph: () => void
  startEdit: (entry: TrainingEntry) => void
  startDelete: (id: string) => void
}

export function LogSection({
  entries,
  totalEntryCount,
  showOnlyGoalRows,
  goalSettings,
  logStartDate,
  logEndDate,
  defaultLogStartDate,
  defaultLogEndDate,
  logSearch,
  logExerciseFilter,
  highlightedLogDate,
  logRowRefs,
  focusSiblingControl,
  setShowOnlyGoalRows,
  setLogStartDate,
  setLogEndDate,
  setLogSearch,
  setLogExerciseFilter,
  openGoalSettings,
  openFilteredRunningGraph,
  startEdit,
  startDelete,
}: LogSectionProps) {
  const hasLogDateRange =
    logStartDate !== defaultLogStartDate || logEndDate !== defaultLogEndDate
  const hasLogSearchFilters = Boolean(logSearch.trim() || logExerciseFilter)
  const distanceTimeExercises = exerciseTypes.filter(
    (exercise) => exercise.kind === 'distanceTime',
  )
  const filterExerciseOptions = [
    ...distanceTimeExercises,
    ...getNonRunningExerciseTypes(exerciseTypes).filter(
      (exercise) => exercise.kind !== 'distanceTime',
    ),
  ]
  const countExercises = getNonRunningExerciseTypes(exerciseTypes).filter(
    (exercise) => exercise.kind !== 'distanceTime',
  )

  return (
    <>
      <div className="section-title-row">
        <h2 className="section-title" id="log-title">Log</h2>
        <div className="chart-controls log-controls">
          <div className="chart-control-group log-control-group">
            <span className="log-control-heading">Rows</span>
            <div className="range-control log-row-filter" aria-label="Log row filter">
              {[
                { label: 'All', value: false },
                { label: 'Goals', value: true },
              ].map((filter) => (
                <button
                  type="button"
                  aria-pressed={showOnlyGoalRows === filter.value}
                  className={[
                    showOnlyGoalRows === filter.value ? 'active' : '',
                    filter.value && showOnlyGoalRows ? 'goal-filter-active' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  key={filter.label}
                  onKeyDown={(event) =>
                    focusSiblingControl(event, 'button', true)
                  }
                  onClick={() => setShowOnlyGoalRows(filter.value)}
                >
                  {filter.label}
                </button>
              ))}
              <button
                type="button"
                className={[
                  'icon-button log-goal-settings-button',
                  showOnlyGoalRows ? 'active' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-label="Open goal settings"
                title="Goal settings"
                onClick={openGoalSettings}
              >
                <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                  <path d="M12 15.5A3.5 3.5 0 1 0 12 8a3.5 3.5 0 0 0 0 7.5Z" />
                  <path d="m19.4 15 .2 2.2-2 1.2-1.9-1a7.8 7.8 0 0 1-1.7 1l-.3 2.1h-3.4l-.3-2.1a7.8 7.8 0 0 1-1.7-1l-1.9 1-2-1.2.2-2.2a7.4 7.4 0 0 1-.9-1.5L2 12l1.7-1.5c.2-.5.5-1 .9-1.5l-.2-2.2 2-1.2 1.9 1a7.8 7.8 0 0 1 1.7-1l.3-2.1h3.4l.3 2.1a7.8 7.8 0 0 1 1.7 1l1.9-1 2 1.2-.2 2.2c.4.5.7 1 .9 1.5L22 12l-1.7 1.5c-.2.5-.5 1-.9 1.5Z" />
                </svg>
              </button>
            </div>
          </div>
          <label className="log-filter-field">
            <span>Exercise</span>
            <select
              aria-label="Exercise filter"
              value={logExerciseFilter}
              onChange={(event) => setLogExerciseFilter(event.target.value)}
            >
              <option value="">All exercises</option>
              {filterExerciseOptions.map((exercise) => (
                <option value={exercise.key} key={exercise.key}>
                  {exercise.label}
                </option>
              ))}
            </select>
          </label>
          <label className="log-filter-field">
            <span>From</span>
            <input
              aria-label="Log start date"
              type="date"
              value={logStartDate}
              max={logEndDate || undefined}
              onChange={(event) => setLogStartDate(event.target.value)}
            />
          </label>
          <label className="log-filter-field">
            <span>To</span>
            <input
              aria-label="Log end date"
              type="date"
              value={logEndDate}
              min={logStartDate || undefined}
              onChange={(event) => setLogEndDate(event.target.value)}
            />
          </label>
          <label className="log-filter-field">
            <span>Search</span>
            <input
              aria-label="Search log"
              type="search"
              value={logSearch}
              onChange={(event) => setLogSearch(event.target.value)}
            />
          </label>
          {(showOnlyGoalRows || hasLogDateRange || hasLogSearchFilters) && (
            <button
              type="button"
              className="icon-button clear-filter-button"
              aria-label="Clear filters"
              title="Clear filters"
              onClick={() => {
                setShowOnlyGoalRows(false)
                setLogExerciseFilter('')
                setLogSearch('')
                setLogStartDate(defaultLogStartDate)
                setLogEndDate(defaultLogEndDate)
              }}
            >
              <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          )}
          <button
            type="button"
            className="icon-button log-graph-button"
            aria-label="Open filtered running graph"
            title="Filtered running graph"
            onClick={openFilteredRunningGraph}
          >
            <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
              <path d="M4 19V5" />
              <path d="M4 19h16" />
              <path d="m7 15 3-4 3 2 4-7 3 5" />
            </svg>
          </button>
        </div>
      </div>

      <section className="log-panel" aria-labelledby="log-title">
        {entries.length > 0 ? (
          <div className="table-scroll">
            <table className="entry-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  {distanceTimeExercises.map((exercise) => (
                    <th
                      className="numeric distance-time-group-header"
                      colSpan={3}
                      key={exercise.key}
                      scope="colgroup"
                    >
                      {exercise.label}
                    </th>
                  ))}
                  {countExercises.map((exercise) => (
                    <th className="numeric" key={exercise.key} scope="col">
                      {exercise.label}
                    </th>
                  ))}
                  <th scope="col">Notes</th>
                  <th className="actions-column" scope="col">Actions</th>
                </tr>
                <tr>
                  <th
                    aria-hidden="true"
                    className="metric-spacer-header"
                    scope="col"
                  />
                  {distanceTimeExercises.flatMap((exercise) => [
                    <th
                      className="numeric distance-time-metric-header"
                      key={`${exercise.key}-distance`}
                      scope="col"
                    >
                      Distance
                    </th>,
                    <th
                      className="numeric distance-time-metric-header"
                      key={`${exercise.key}-time`}
                      scope="col"
                    >
                      Time
                    </th>,
                    <th
                      className="numeric distance-time-metric-header"
                      key={`${exercise.key}-pace`}
                      scope="col"
                    >
                      Pace
                    </th>,
                  ])}
                  {countExercises.map((exercise) => (
                    <th
                      aria-hidden="true"
                      className="metric-spacer-header"
                      key={`${exercise.key}-metric-spacer`}
                      scope="col"
                    />
                  ))}
                  <th
                    aria-hidden="true"
                    className="metric-spacer-header"
                    scope="col"
                  />
                  <th
                    aria-hidden="true"
                    className="actions-column metric-spacer-header"
                    scope="col"
                  />
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => {
                  return (
                    <tr
                      className={
                        highlightedLogDate === entry.date ? 'highlighted-row' : ''
                      }
                      key={entry.id}
                      ref={(element) => {
                        logRowRefs.current[entry.date] = element
                      }}
                    >
                      <td>
                        <time dateTime={entry.date}>{formatDate(entry.date)}</time>
                      </td>
                      {distanceTimeExercises.map((exercise) => {
                        const details = formatDistanceTimeDetails(entry, exercise)
                        const isGoalHit = isRunningExercise(exercise)
                          ? isGoalPace(
                              getDistanceTimeActivityValue(entry, exercise),
                              goalSettings,
                            )
                          : isExerciseGoal(entry, exercise, goalSettings)

                        return [
                          <td
                            className={`numeric distance-time-metric-cell distance-time-distance-cell${details ? ' has-multiple-sets' : ''}${isGoalHit ? ' goal-hit' : ''}`}
                            key={`${exercise.key}-distance`}
                          >
                            {formatDistanceTimeDistance(entry, exercise) ? (
                              <span
                                className="exercise-total-wrap"
                                tabIndex={details ? 0 : undefined}
                              >
                                <span className="exercise-total">
                                  {formatDistanceTimeDistance(entry, exercise)}
                                </span>
                                {details && (
                                  <span className="set-tooltip" role="tooltip">
                                    {details}
                                  </span>
                                )}
                              </span>
                            ) : (
                              ''
                            )}
                          </td>,
                          <td
                            className={`numeric distance-time-metric-cell distance-time-time-cell${isGoalHit ? ' goal-hit' : ''}`}
                            key={`${exercise.key}-time`}
                          >
                            {formatDistanceTimeTime(entry, exercise)}
                          </td>,
                          <td
                            className={`numeric distance-time-metric-cell distance-time-pace-cell${isGoalHit ? ' goal-hit' : ''}`}
                            key={`${exercise.key}-pace`}
                          >
                            {formatDistanceTimePace(entry, exercise)}
                          </td>,
                        ]
                      })}
                      {countExercises.map((exercise) => {
                        const exerciseSets = getExerciseSets(entry, exercise.key)
                        const exerciseSetsTooltip =
                          formatExerciseDetails(entry, exercise, exerciseSets)
                        const exerciseValue = formatExerciseDisplayValue(
                          entry,
                          exercise,
                        )
                        const isExerciseGoalHit = isExerciseGoal(
                          entry,
                          exercise,
                          goalSettings,
                        )

                        return (
                          <td
                            className={`numeric${exerciseSetsTooltip ? ' has-multiple-sets' : ''}${isExerciseGoalHit ? ' goal-hit' : ''}`}
                            key={exercise.key}
                          >
                            {exerciseValue ? (
                              <span
                                className="exercise-total-wrap"
                                tabIndex={exerciseSetsTooltip ? 0 : undefined}
                              >
                                <span className="exercise-total">
                                  {exerciseValue}
                                </span>
                                {exerciseSetsTooltip && (
                                  <span className="set-tooltip" role="tooltip">
                                    {exerciseSetsTooltip}
                                  </span>
                                )}
                              </span>
                            ) : (
                              ''
                            )}
                          </td>
                        )
                      })}
                      <td className="note-cell">{entry.notes ?? ''}</td>
                      <td className="actions-column">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="icon-button"
                            aria-label="Edit entry"
                            title="Edit"
                            onClick={() => startEdit(entry)}
                          >
                            <svg
                              viewBox="0 0 24 24"
                              role="presentation"
                              aria-hidden="true"
                            >
                              <path d="M12 20h9" />
                              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            aria-label="Delete entry"
                            title="Delete"
                            onClick={() => startDelete(entry.id)}
                          >
                            <svg
                              viewBox="0 0 24 24"
                              role="presentation"
                              aria-hidden="true"
                            >
                              <path d="M3 6h18" />
                              <path d="M8 6V4h8v2" />
                              <path d="M19 6l-1 14H6L5 6" />
                              <path d="M10 11v5" />
                              <path d="M14 11v5" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty-state">
            {totalEntryCount > 0 &&
            (showOnlyGoalRows || hasLogDateRange || hasLogSearchFilters)
              ? 'No entries match these log filters.'
              : 'No saved entries yet. Add an entry above and it will be saved in data/training-log.json, then shown in this log table.'}
          </p>
        )}
      </section>
    </>
  )
}
