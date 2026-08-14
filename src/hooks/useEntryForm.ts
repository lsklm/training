import { useState } from 'react'
import type { FormEvent } from 'react'
import type { TrainingForm } from '../appTypes.js'
import {
  formatExerciseInputValue,
  formatRunningDistanceInput,
  formatRunningTimeInput,
  getNonRunningExerciseTypes,
  normalizeExerciseValue,
  parseExerciseInput,
  parseRunningInput,
} from '../trainingData.js'
import type { ExerciseType, TrainingEntry } from '../trainingData.js'
import { today } from '../formatters.js'

type SaveEntries = (nextEntries: TrainingEntry[]) => Promise<void>

const defaultForm = (exerciseTypes: ExerciseType[]): TrainingForm => ({
  date: today(),
  runningDistance: '',
  runningTime: '',
  exercises: Object.fromEntries(
    getNonRunningExerciseTypes(exerciseTypes).map((exercise) => [exercise.key, '']),
  ),
  notes: '',
})

const buildEntry = (
  entryForm: TrainingForm,
  exerciseTypes: ExerciseType[],
  id: string = crypto.randomUUID(),
): TrainingEntry | string => {
  const hasRun = entryForm.runningDistance !== '' || entryForm.runningTime !== ''
  const activeExerciseKeys = new Set(
    getNonRunningExerciseTypes(exerciseTypes).map((exercise) => exercise.key),
  )
  const exerciseEntries = Object.entries(entryForm.exercises).filter(
    ([exerciseKey, value]) => activeExerciseKeys.has(exerciseKey) && value !== '',
  )
  const hasExercises = exerciseEntries.length > 0
  const notes = entryForm.notes.trim()

  if (!hasRun && !hasExercises && !notes) {
    return 'Add at least one training value or note.'
  }

  const running = parseRunningInput(entryForm.runningDistance, entryForm.runningTime)

  if (typeof running === 'string') {
    return running
  }

  const entry: TrainingEntry = {
    id,
    date: entryForm.date,
  }

  if (running) {
    entry.running = running
  }

  if (hasExercises) {
    const exercises: TrainingEntry['exercises'] = {}

    for (const [exerciseKey, value] of exerciseEntries) {
      const exerciseKind =
        exerciseTypes.find((exercise) => exercise.key === exerciseKey)?.kind ??
        'sets'
      const parsedExercise = parseExerciseInput(value, exerciseKind)

      if (typeof parsedExercise === 'string') {
        return parsedExercise
      }

      if (parsedExercise && normalizeExerciseValue(parsedExercise).total > 0) {
        exercises[exerciseKey] = parsedExercise
      }
    }

    if (Object.keys(exercises).length > 0) {
      entry.exercises = exercises
    }
  }

  if (!entry.running && !entry.exercises && !notes) {
    return 'Add at least one training value or note.'
  }

  if (notes) {
    entry.notes = notes
  }

  return entry
}

const entryToForm = (
  entry: TrainingEntry,
  exerciseTypes: ExerciseType[],
): TrainingForm => ({
  date: entry.date,
  runningDistance: formatRunningDistanceInput(entry.running),
  runningTime: formatRunningTimeInput(entry.running),
  exercises: Object.fromEntries(
    getNonRunningExerciseTypes(exerciseTypes).map((exercise) => [
      exercise.key,
      formatExerciseInputValue(entry, exercise.key, exercise.kind),
    ]),
  ),
  notes: entry.notes ?? '',
})

export function useEntryForm({
  entries,
  exerciseTypes,
  saveEntries,
  closeEdit,
}: {
  entries: TrainingEntry[]
  exerciseTypes: ExerciseType[]
  saveEntries: SaveEntries
  closeEdit: () => void
}) {
  const [form, setForm] = useState<TrainingForm>(() => defaultForm(exerciseTypes))
  const [error, setError] = useState('')
  const [editForm, setEditForm] = useState<TrainingForm>(() =>
    defaultForm(exerciseTypes),
  )
  const [editError, setEditError] = useState('')

  const updateForm = (field: keyof TrainingForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }))
    setError('')
  }

  const updateFormExercise = (exerciseKey: string, value: string) => {
    setForm((current) => ({
      ...current,
      exercises: { ...current.exercises, [exerciseKey]: value },
    }))
    setError('')
  }

  const updateEditForm = (field: keyof TrainingForm, value: string) => {
    setEditForm((current) => ({ ...current, [field]: value }))
    setEditError('')
  }

  const updateEditFormExercise = (exerciseKey: string, value: string) => {
    setEditForm((current) => ({
      ...current,
      exercises: { ...current.exercises, [exerciseKey]: value },
    }))
    setEditError('')
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const entry = buildEntry(form, exerciseTypes)

    if (typeof entry === 'string') {
      setError(entry)
      return
    }

    void saveEntries([...entries, entry])
    setForm(defaultForm(exerciseTypes))
    setError('')
  }

  const prepareEdit = (entry: TrainingEntry) => {
    setEditForm(entryToForm(entry, exerciseTypes))
    setEditError('')
  }

  const cancelEdit = () => {
    closeEdit()
    setEditError('')
  }

  const saveEdit = (event: FormEvent<HTMLFormElement>, id: string) => {
    event.preventDefault()

    const updatedEntry = buildEntry(editForm, exerciseTypes, id)

    if (typeof updatedEntry === 'string') {
      setEditError(updatedEntry)
      return
    }

    void saveEntries(
      entries.map((entry) => (entry.id === id ? updatedEntry : entry)),
    )
    closeEdit()
    setEditError('')
  }

  return {
    form,
    error,
    editForm,
    editError,
    updateForm,
    updateFormExercise,
    prepareEdit,
    updateEditForm,
    updateEditFormExercise,
    cancelEdit,
    saveEdit,
    handleSubmit,
  }
}
