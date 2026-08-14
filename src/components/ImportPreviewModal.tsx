import type { MutableRefObject } from 'react'
import {
  exerciseTypes,
  getExerciseSets,
  getExerciseValue,
} from '../trainingData.js'
import { formatDate, formatExerciseSets } from '../formatters.js'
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
                <th className="numeric" scope="col">Distance</th>
                <th className="numeric" scope="col">Run time</th>
                {exerciseTypes.map((exercise) => (
                  <th className="numeric" key={exercise.key} scope="col">
                    {exercise.label}
                  </th>
                ))}
                <th scope="col">Notes</th>
              </tr>
            </thead>
            <tbody>
              {importPreview.rows.map((row, index) => (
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
                  <td className="numeric">
                    {row.entry.running
                      ? `${row.entry.running.distanceKm.toLocaleString()} km`
                      : ''}
                  </td>
                  <td className="numeric">{row.entry.running?.time ?? ''}</td>
                  {exerciseTypes.map((exercise) => {
                    const exerciseSets = getExerciseSets(
                      row.entry,
                      exercise.key,
                    )
                    const exerciseSetsTooltip = formatExerciseSets(exerciseSets)
                    const exerciseValue = getExerciseValue(
                      row.entry,
                      exercise.key,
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
                              {exerciseValue.toLocaleString()}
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
              ))}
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
