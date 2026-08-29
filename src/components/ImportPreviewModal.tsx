import type { MutableRefObject } from 'react'
import {
  exerciseTypes,
  getExerciseSets,
  getNonRunningExerciseTypes,
  type ExerciseKind,
} from '../trainingData.js'
import {
  formatDate,
  formatDistanceTimeDetails,
  formatDistanceTimeDistance,
  formatDistanceTimePace,
  formatDistanceTimeTime,
  formatExerciseDetails,
  formatExerciseDisplayValue,
} from '../formatters.js'
import type {
  ImportPreview,
  ImportPreviewCounts,
} from '../appTypes.js'

type ImportPreviewModalProps = {
  importPreview: ImportPreview
  importPreviewCounts: ImportPreviewCounts
  importRowsToWrite: number
  importModalRef: MutableRefObject<HTMLElement | null>
  importCancelButtonRef: MutableRefObject<HTMLButtonElement | null>
  cancelImport: () => void
  updateImportPreviewExerciseKind: (
    exerciseKey: string,
    kind: ExerciseKind,
  ) => void
  confirmImport: () => void
}

const exerciseKindLabels: Record<ExerciseKind, string> = {
  sets: 'Sets',
  weightedSets: 'Sets + weight',
  distanceTime: 'Distance + time',
  checkbox: 'Checkbox',
}

export function ImportPreviewModal({
  importPreview,
  importPreviewCounts,
  importRowsToWrite,
  importModalRef,
  importCancelButtonRef,
  cancelImport,
  updateImportPreviewExerciseKind,
  confirmImport,
}: ImportPreviewModalProps) {
  const previewExerciseTypes = importPreview.exerciseTypes ?? exerciseTypes
  const discoveredExercises = previewExerciseTypes.filter((exercise) =>
    importPreview.discoveredExerciseKeys.includes(exercise.key),
  )
  const distanceTimeExercises = previewExerciseTypes.filter(
    (exercise) => exercise.kind === 'distanceTime',
  )
  const countExercises = getNonRunningExerciseTypes(previewExerciseTypes).filter(
    (exercise) => exercise.kind !== 'distanceTime',
  )

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={cancelImport}
    >
      <section
        aria-labelledby="import-title"
        aria-modal="true"
        className="modal import-modal"
        role="dialog"
        ref={importModalRef}
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div>
          <h2 id="import-title">Preview Import</h2>
          <p>
            {importPreview.fileName}: {importPreviewCounts.add} add,{' '}
            {importPreviewCounts.merge} merge, {importPreviewCounts.skip} skip.
          </p>
        </div>

        <div className="import-preview-summary" aria-label="Import summary">
          <span className="import-action add">Add {importPreviewCounts.add}</span>
          <span className="import-action merge">
            Merge {importPreviewCounts.merge}
          </span>
          <span className="import-action skip">
            Skip {importPreviewCounts.skip}
          </span>
        </div>

        {discoveredExercises.length > 0 && (
          <div
            className="import-discovered-exercises"
            aria-label="New exercise types"
          >
            {discoveredExercises.map((exercise) => (
              <label key={exercise.key}>
                <span>{exercise.label}</span>
                <select
                  aria-label={`${exercise.label} type`}
                  value={exercise.kind}
                  onChange={(event) =>
                    updateImportPreviewExerciseKind(
                      exercise.key,
                      event.target.value as ExerciseKind,
                    )
                  }
                >
                  {Object.entries(exerciseKindLabels).map(([kind, label]) => (
                    <option value={kind} key={kind}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        )}

        <div className="import-preview-table-wrap">
          <table className="import-preview-table">
            <thead>
              <tr>
                <th scope="col">Action</th>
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
              </tr>
              <tr>
                <th
                  aria-hidden="true"
                  className="metric-spacer-header"
                  scope="col"
                />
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
              </tr>
            </thead>
            <tbody>
              {importPreview.rows.map((row, index) => {
                return (
                <tr key={`${row.entry.date}-${row.action}-${index}`}>
                  <td>
                    <span className={`import-action ${row.action}`}>
                      {row.action}
                    </span>
                  </td>
                  <td>
                    <time dateTime={row.entry.date}>
                      {formatDate(row.entry.date)}
                    </time>
                  </td>
                  {distanceTimeExercises.map((exercise) => {
                    const details = formatDistanceTimeDetails(row.entry, exercise)

                    return [
                      <td
                        className={`numeric distance-time-metric-cell${details ? ' has-multiple-sets' : ''}`}
                        key={`${exercise.key}-distance`}
                      >
                        {formatDistanceTimeDistance(row.entry, exercise) ? (
                          <span
                            className="exercise-total-wrap"
                            tabIndex={details ? 0 : undefined}
                          >
                            <span className="exercise-total">
                              {formatDistanceTimeDistance(row.entry, exercise)}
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
                        className="numeric distance-time-metric-cell"
                        key={`${exercise.key}-time`}
                      >
                        {formatDistanceTimeTime(row.entry, exercise)}
                      </td>,
                      <td
                        className="numeric distance-time-metric-cell"
                        key={`${exercise.key}-pace`}
                      >
                        {formatDistanceTimePace(row.entry, exercise)}
                      </td>,
                    ]
                  })}
                  {countExercises.map((exercise) => {
                    const exerciseSets = getExerciseSets(
                      row.entry,
                      exercise.key,
                    )
                    const exerciseSetsTooltip = formatExerciseDetails(
                      row.entry,
                      exercise,
                      exerciseSets,
                    )
                    const exerciseValue = formatExerciseDisplayValue(
                      row.entry,
                      exercise,
                    )

                    return (
                      <td
                        className={`numeric${exerciseSetsTooltip ? ' has-multiple-sets' : ''}`}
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
                  <td className="note-cell">{row.entry.notes ?? ''}</td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <div className="modal-actions">
          <button
            type="button"
            ref={importCancelButtonRef}
            onClick={cancelImport}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirmImport}
            disabled={importRowsToWrite === 0}
          >
            Import {importRowsToWrite}
          </button>
        </div>
      </section>
    </div>
  )
}
