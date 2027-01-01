import type {
  KeyboardEvent as ReactKeyboardEvent,
  MutableRefObject,
} from 'react'
import { useMemo, useState } from 'react'
import {
  calculatePaceSeconds,
  exerciseTypes,
  getDistanceTimeActivityValue,
  getExerciseSets,
  getExerciseValue,
  getNonRunningExerciseTypes,
  isRunningExercise,
  parseDurationSeconds,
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
  logVisibility: Record<string, boolean>
  openExerciseSettings: () => void
  openGoalSettings: () => void
  openFilteredRunningGraph: () => void
  startEdit: (entry: TrainingEntry) => void
  startDelete: (id: string) => void
}

type SortDirection = 'asc' | 'desc'

type LogSort = {
  key: string
  direction: SortDirection
}

const sortLabel = (direction: SortDirection) =>
  direction === 'asc' ? 'ascending' : 'descending'

const getSortValue = (
  entry: TrainingEntry,
  sortKey: string,
): number | string | null => {
  if (sortKey === 'date') {
    return entry.date
  }

  const [type, exerciseKey, metric] = sortKey.split(':')

  if (type === 'distanceTime' && exerciseKey && metric) {
    const exercise = exerciseTypes.find(
      (candidate) => candidate.key === exerciseKey,
    )
    const distanceTime =
      exercise?.kind === 'distanceTime'
        ? getDistanceTimeActivityValue(entry, exercise)
        : undefined

    if (!distanceTime) {
      return null
    }

    if (metric === 'distance') {
      return distanceTime.distanceKm
    }

    if (metric === 'time') {
      return distanceTime.time ? parseDurationSeconds(distanceTime.time) : null
    }

    if (metric === 'pace') {
      return distanceTime.time
        ? calculatePaceSeconds(distanceTime.distanceKm, distanceTime.time)
        : null
    }
  }

  if (type === 'exercise' && exerciseKey) {
    const value = getExerciseValue(entry, exerciseKey)
    return value > 0 ? value : null
  }

  return null
}

const compareSortValues = (
  firstValue: number | string | null,
  secondValue: number | string | null,
  direction: SortDirection,
) => {
  if (firstValue === null && secondValue === null) {
    return 0
  }

  if (firstValue === null) {
    return 1
  }

  if (secondValue === null) {
    return -1
  }

  const comparison =
    typeof firstValue === 'number' && typeof secondValue === 'number'
      ? firstValue - secondValue
      : String(firstValue).localeCompare(String(secondValue))

  return direction === 'asc' ? comparison : -comparison
}

function SortIcon({ direction }: { direction: SortDirection | null }) {
  return (
    <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
      {direction === 'asc' ? (
        <path d="m7 14 5-5 5 5" />
      ) : direction === 'desc' ? (
        <path d="m7 10 5 5 5-5" />
      ) : (
        <>
          <path d="m8 9 4-4 4 4" />
          <path d="m8 15 4 4 4-4" />
        </>
      )}
    </svg>
  )
}

const defaultLogSort: LogSort = { key: 'date', direction: 'desc' }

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
  logVisibility,
  openExerciseSettings,
  openGoalSettings,
  openFilteredRunningGraph,
  startEdit,
  startDelete,
}: LogSectionProps) {
  const hasLogDateRange =
    logStartDate !== defaultLogStartDate || logEndDate !== defaultLogEndDate
  const hasLogSearchFilters = Boolean(logSearch.trim() || logExerciseFilter)
  const allDistanceTime = exerciseTypes.filter(
    (exercise) => exercise.kind === 'distanceTime',
  )
  const allCounts = getNonRunningExerciseTypes(exerciseTypes).filter(
    (exercise) => exercise.kind !== 'distanceTime',
  )
  const filterExerciseOptions = [...allDistanceTime, ...allCounts]
  const isVisible = ({ key }: { key: string }) => logVisibility[key] !== false
  const distanceTimeExercises = allDistanceTime.filter(isVisible)
  const countExercises = allCounts.filter(isVisible)
  const [selectedSort, setLogSort] = useState<LogSort>(defaultLogSort)
  const sortExercise = selectedSort.key.split(':')[1]
  const logSort = sortExercise && logVisibility[sortExercise] === false
    ? defaultLogSort
    : selectedSort
  const [expanded, setExpanded] = useState(
    () => typeof window === 'undefined' || window.innerWidth > 760,
  )
  const [controlsOpen, setControlsOpen] = useState(false)
  const sortedEntries = useMemo(
    () =>
      [...entries].sort((firstEntry, secondEntry) => {
        const sortComparison = compareSortValues(
          getSortValue(firstEntry, logSort.key),
          getSortValue(secondEntry, logSort.key),
          logSort.direction,
        )

        return (
          sortComparison ||
          secondEntry.date.localeCompare(firstEntry.date) ||
          secondEntry.id.localeCompare(firstEntry.id)
        )
      }),
    [entries, logSort],
  )
  const updateLogSort = (key: string) => {
    setLogSort((current) => ({
      key,
      direction:
        current.key === key && current.direction === 'desc' ? 'asc' : 'desc',
    }))
  }
  const renderSortButton = (label: string, key: string) => {
    const activeDirection = logSort.key === key ? logSort.direction : null
    const nextDirection =
      activeDirection === 'desc' ? 'asc' : 'desc'

    return (
      <button
        type="button"
        className={`sort-header-button${activeDirection ? ' active' : ''}`}
        aria-label={`Sort by ${label} ${sortLabel(nextDirection)}`}
        onClick={() => updateLogSort(key)}
      >
        <span>{label}</span>
        {activeDirection && <SortIcon direction={activeDirection} />}
      </button>
    )
  }
  const sortState = (key: string) =>
    logSort.key === key ? sortLabel(logSort.direction) : undefined

  return (
    <>
      <div className={`section-title-row collapsible-heading ${expanded ? '' : 'collapsed-heading'} ${controlsOpen ? 'controls-open' : ''}`}>
        <button
          type="button"
          className="summary-collapse-button"
          aria-label={expanded ? 'Collapse Log' : 'Expand Log'}
          aria-controls="log-panel"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
        >
          <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        <h2
          className="section-title"
          id="log-title"
          tabIndex={0}
          aria-expanded={expanded}
          aria-controls="log-panel"
          onClick={() => setExpanded((current) => !current)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              setExpanded((current) => !current)
            }
          }}
        >
          Log
        </h2>
        {expanded && (
          <>
            <button
              type="button"
              className="summary-controls-menu-button"
              aria-label={controlsOpen ? 'Close log filters' : 'Open log filters'}
              aria-expanded={controlsOpen}
              onClick={() => setControlsOpen((open) => !open)}
            >
              <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                {controlsOpen ? <path d="m6 6 12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
            <div className="collapsible-controls">
              <div className="chart-controls">
          <div className="chart-control-group">
            <span>Rows</span>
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
          <label className="chart-control-group">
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
          <label className="chart-control-group">
            <span>From</span>
            <input
              aria-label="Log start date"
              type="date"
              value={logStartDate}
              max={logEndDate || undefined}
              onChange={(event) => setLogStartDate(event.target.value)}
            />
          </label>
          <label className="chart-control-group">
            <span>To</span>
            <input
              aria-label="Log end date"
              type="date"
              value={logEndDate}
              min={logStartDate || undefined}
              onChange={(event) => setLogEndDate(event.target.value)}
            />
          </label>
          <label className="chart-control-group">
            <span>Search</span>
            <input
              aria-label="Search log"
              type="search"
              value={logSearch}
              onChange={(event) => setLogSearch(event.target.value)}
            />
          </label>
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
          <button
            type="button"
            className="icon-button log-columns-button"
            aria-label="Open exercise settings for log columns"
            title="Choose log columns"
            onClick={openExerciseSettings}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16M15 4v16" />
            </svg>
          </button>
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
              </div>
            </div>
          </>
        )}
      </div>

      <section
        className="log-panel"
        id="log-panel"
        aria-labelledby="log-title"
        hidden={!expanded}
      >
        {entries.length > 0 ? (
          <div className="table-scroll">
            <table className="entry-table">
              <thead>
                <tr>
                  <th aria-sort={sortState('date')} scope="col">
                    {renderSortButton('Date', 'date')}
                  </th>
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
                    <th
                      aria-sort={sortState(`exercise:${exercise.key}`)}
                      className="numeric"
                      key={exercise.key}
                      scope="col"
                    >
                      {renderSortButton(
                        exercise.label,
                        `exercise:${exercise.key}`,
                      )}
                    </th>
                  ))}
                  <th scope="col">Notes</th>
                </tr>
                <tr>
                  <th
                    aria-hidden="true"
                    className="metric-spacer-header"
                    scope="col"
                  />
                  {distanceTimeExercises.flatMap((exercise) => [
                    <th
                      aria-sort={sortState(
                        `distanceTime:${exercise.key}:distance`,
                      )}
                      className="numeric distance-time-metric-header"
                      key={`${exercise.key}-distance`}
                      scope="col"
                    >
                      {renderSortButton(
                        'Distance',
                        `distanceTime:${exercise.key}:distance`,
                      )}
                    </th>,
                    <th
                      aria-sort={sortState(`distanceTime:${exercise.key}:time`)}
                      className="numeric distance-time-metric-header"
                      key={`${exercise.key}-time`}
                      scope="col"
                    >
                      {renderSortButton(
                        'Time',
                        `distanceTime:${exercise.key}:time`,
                      )}
                    </th>,
                    <th
                      aria-sort={sortState(`distanceTime:${exercise.key}:pace`)}
                      className="numeric distance-time-metric-header"
                      key={`${exercise.key}-pace`}
                      scope="col"
                    >
                      {renderSortButton(
                        'Pace',
                        `distanceTime:${exercise.key}:pace`,
                      )}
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
                </tr>
              </thead>
              <tbody>
                {sortedEntries.map((entry) => {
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
                        const isCompletedCheckbox =
                          exercise.kind === 'checkbox' &&
                          getExerciseValue(entry, exercise.key) > 0

                        return (
                          <td
                            className={`numeric${exercise.kind === 'checkbox' ? ' checkbox-exercise-cell' : ''}${exerciseSetsTooltip ? ' has-multiple-sets' : ''}${isExerciseGoalHit ? ' goal-hit' : ''}`}
                            key={exercise.key}
                          >
                            {isCompletedCheckbox ? (
                              <span
                                className="log-check-icon"
                                role="img"
                                aria-label={`${exercise.label} completed`}
                              >
                                <svg
                                  viewBox="0 0 24 24"
                                  role="presentation"
                                  aria-hidden="true"
                                >
                                  <path d="m5 12 5 5L20 7" />
                                </svg>
                              </span>
                            ) : exerciseValue ? (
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
                      <td className="note-cell">
                        <span>{entry.notes ?? ''}</span>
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
