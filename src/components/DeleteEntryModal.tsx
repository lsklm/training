import type { MutableRefObject } from 'react'
import type { TrainingEntry } from '../trainingData.js'
import { formatDate } from '../formatters.js'

type DeleteEntryModalProps = {
  entry: TrainingEntry
  deleteModalRef: MutableRefObject<HTMLElement | null>
  deleteCancelButtonRef: MutableRefObject<HTMLButtonElement | null>
  cancelDelete: () => void
  confirmDeleteEntry: (id: string) => void
}

export function DeleteEntryModal({
  entry,
  deleteModalRef,
  deleteCancelButtonRef,
  cancelDelete,
  confirmDeleteEntry,
}: DeleteEntryModalProps) {
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={cancelDelete}
    >
      <section
        aria-labelledby="delete-title"
        aria-modal="true"
        className="modal"
        role="dialog"
        ref={deleteModalRef}
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div>
          <h2 id="delete-title">Delete Entry</h2>
          <p>
            Delete the entry for{' '}
            <time dateTime={entry.date}>{formatDate(entry.date)}</time>?
          </p>
        </div>

        <div className="modal-actions">
          <button
            type="button"
            ref={deleteCancelButtonRef}
            onClick={cancelDelete}
          >
            Cancel
          </button>
          <button
            className="danger-button"
            type="button"
            onClick={() => confirmDeleteEntry(entry.id)}
          >
            Delete
          </button>
        </div>
      </section>
    </div>
  )
}
