import type { MutableRefObject } from 'react'
import {
  exerciseTypes,
  getExerciseSets,
  getNonRunningExerciseTypes,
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
  confirmImport: () => void
}

export function ImportPreviewModal({
  importPreview,
  importPreviewCounts,
  importRowsToWrite,
  importModalRef,
  importCancelButtonRef,
  cancelImport,
  confirmImport,
}: ImportPreviewModalProps) {
  const distanceTimeExercises = exerciseTypes.filter(
    (exercise) => exercise.kind === 'distanceTime',
  )
  const countExercises = getNonRunningExerciseTypes(exerciseTypes).filter(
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

        <div className="import-preview-table-wrap">
          <table className="import-preview-table">
            <thead>
              <tr>
                <th scope="col">Action</th>
                <th scope="col">Date</th>
                {distanceTimeExercises.flatMap((exercise) => [
                  <th className="numeric" key={`${exercise.key}-distance`} scope="col">
                    {exercise.label} distance
                  </th>,
                  <th className="numeric" key={`${exercise.key}-time`} scope="col">
                    {exercise.label} time
                  </th>,
                  <th className="numeric" key={`${exercise.key}-pace`} scope="col">
                    {exercise.label} pace
                  </th>,
                ])}
                {countExercises.map((exercise) => (
                  <th className="numeric" key={exercise.key} scope="col">
                    {exercise.label}
                  </th>
                ))}
                <th scope="col">Notes</th>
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
                        className={`numeric${details ? ' has-multiple-sets' : ''}`}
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
                      <td className="numeric" key={`${exercise.key}-time`}>
                        {formatDistanceTimeTime(row.entry, exercise)}
                      </td>,
                      <td className="numeric" key={`${exercise.key}-pace`}>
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
