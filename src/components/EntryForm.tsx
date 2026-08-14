import type { FormEvent } from 'react'
import { exerciseTypes } from '../trainingData.js'
import type { TrainingForm } from '../appTypes.js'

type EntryFormProps = {
  form: TrainingForm
  error: string
  loadError: string
  handleSubmit: (event: FormEvent<HTMLFormElement>) => void
  updateForm: (
    field: keyof Omit<TrainingForm, 'exercises'>,
    value: string,
  ) => void
  updateFormExercise: (exerciseKey: string, value: string) => void
}

export function EntryForm({
  form,
  error,
  loadError,
  handleSubmit,
  updateForm,
  updateFormExercise,
}: EntryFormProps) {
  return (
    <section className="entry-panel" aria-label="Add training entry">
      <form className="training-form" onSubmit={handleSubmit}>
        <div className="entry-form-layout">
          <div className="form-grid" aria-label="Training values">
            <label>
              <span>Date</span>
              <input
                type="date"
                value={form.date}
                onChange={(event) => updateForm('date', event.target.value)}
                required
              />
            </label>

            <label>
              <span>Run distance</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="km"
                value={form.runningDistance}
                onChange={(event) =>
                  updateForm('runningDistance', event.target.value)
                }
              />
            </label>

            <label>
              <span>Run time</span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="mm:ss or h:mm:ss"
                value={form.runningTime}
                onChange={(event) =>
                  updateForm('runningTime', event.target.value)
                }
              />
            </label>

            {exerciseTypes.map((exercise) => (
              <label key={exercise.key}>
                <span>{exercise.label}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="total or 5,6,7,8"
                  value={form.exercises[exercise.key] ?? ''}
                  onChange={(event) =>
                    updateFormExercise(exercise.key, event.target.value)
                  }
                />
              </label>
            ))}
          </div>

          <label className="note-field entry-note-field">
            <span>Notes</span>
            <textarea
              placeholder="optional"
              value={form.notes}
              onChange={(event) => updateForm('notes', event.target.value)}
            />
          </label>

          <div className="form-actions entry-form-actions">
            <button type="submit">Add entry</button>
            {error && <p role="alert">{error}</p>}
          </div>
        </div>
      </form>
      {loadError && <p className="file-error" role="alert">{loadError}</p>}
    </section>
  )
}
