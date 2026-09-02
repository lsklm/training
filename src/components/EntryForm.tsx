import type { FormEvent } from 'react'
import { exerciseTypes } from '../trainingData.js'
import type { TrainingForm } from '../appTypes.js'
import { maxNotesLength } from '../dataLimits.js'

const getExercisePlaceholder = (kind: string) => {
  if (kind === 'checkbox') {
    return ''
  }

  if (kind === 'weightedSets') {
    return '90,95,20*60'
  }

  if (kind === 'distanceTime') {
    return '4.2,20:10 or 3.2,15:00;2.1,10:30'
  }

  return 'total or 5,6,7,8'
}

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

            {exerciseTypes.map((exercise) => (
              <label
                className={
                  exercise.kind === 'checkbox' ? 'checkbox-exercise-field' : ''
                }
                key={exercise.key}
              >
                <span>{exercise.label}</span>
                <input
                  type={exercise.kind === 'checkbox' ? 'checkbox' : 'text'}
                  inputMode={
                    exercise.kind === 'checkbox' ? undefined : 'numeric'
                  }
                  placeholder={getExercisePlaceholder(exercise.kind)}
                  checked={
                    exercise.kind === 'checkbox'
                      ? form.exercises[exercise.key] === '1'
                      : undefined
                  }
                  value={
                    exercise.kind === 'checkbox'
                      ? undefined
                      : form.exercises[exercise.key] ?? ''
                  }
                  onChange={(event) =>
                    updateFormExercise(
                      exercise.key,
                      exercise.kind === 'checkbox'
                        ? event.target.checked
                          ? '1'
                          : ''
                        : event.target.value,
                    )
                  }
                />
              </label>
            ))}
          </div>

          <label className="note-field entry-note-field">
            <span>Notes</span>
            <textarea
              maxLength={maxNotesLength}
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
