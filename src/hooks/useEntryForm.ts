import { useState } from 'react'
import type { FormEvent } from 'react'
import type { TrainingForm } from '../appTypes.js'
import {
  exerciseTypes,
  getExerciseSets,
  getExerciseValue,
  parseDurationSeconds,
  parseExerciseInput,
} from '../trainingData.js'
import type { TrainingEntry } from '../trainingData.js'
import { today } from '../formatters.js'

type SaveEntries = (nextEntries: TrainingEntry[]) => Promise<void>

const defaultForm = (): TrainingForm => ({
  date: today(),
  runningDistance: '',
  runningTime: '',
  exercises: Object.fromEntries(
    exerciseTypes.map((exercise) => [exercise.key, '']),
  ),
  notes: '',
})

const buildEntry = (
  entryForm: TrainingForm,
  id: string = crypto.randomUUID(),
): TrainingEntry | string => {
  const hasRun = entryForm.runningDistance !== '' || entryForm.runningTime !== ''
  const exerciseEntries = Object.entries(entryForm.exercises).filter(
    ([, value]) => value !== '',
  )
  const hasExercises = exerciseEntries.length > 0
  const notes = entryForm.notes.trim()

  if (!hasRun && !hasExercises && !notes) {
    return 'Add at least one training value or note.'
  }

  if (hasRun && (!entryForm.runningDistance || !entryForm.runningTime)) {
    return 'Add both running distance and time.'
  }

  if (hasRun && parseDurationSeconds(entryForm.runningTime) === null) {
    return 'Use mm:ss or h:mm:ss for running time.'
  }

  const entry: TrainingEntry = {
    id,
    date: entryForm.date,
  }

  if (hasRun) {
    entry.running = {
      distanceKm: Number(entryForm.runningDistance),
      time: entryForm.runningTime,
    }
  }

  if (hasExercises) {
    const exercises: TrainingEntry['exercises'] = {}

    for (const [exerciseKey, value] of exerciseEntries) {
      const parsedExercise = parseExerciseInput(value)

      if (typeof parsedExercise === 'string') {
        return parsedExercise
      }

      if (parsedExercise && parsedExercise.total > 0) {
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

const entryToForm = (entry: TrainingEntry): TrainingForm => ({
  date: entry.date,
  runningDistance: entry.running?.distanceKm.toString() ?? '',
  runningTime: entry.running?.time ?? '',
  exercises: Object.fromEntries(
    exerciseTypes.map((exercise) => [
      exercise.key,
      getExerciseSets(entry, exercise.key)?.join(',') ||
        getExerciseValue(entry, exercise.key)?.toString() ||
        '',
    ]),
  ),
  notes: entry.notes ?? '',
})

export function useEntryForm({
  entries,
  saveEntries,
  closeEdit,
}: {
  entries: TrainingEntry[]
  saveEntries: SaveEntries
  closeEdit: () => void
}) {
  const [form, setForm] = useState<TrainingForm>(defaultForm)
  const [error, setError] = useState('')
  const [editForm, setEditForm] = useState<TrainingForm>(defaultForm)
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

    const entry = buildEntry(form)

    if (typeof entry === 'string') {
      setError(entry)
      return
    }

    void saveEntries([...entries, entry])
    setForm(defaultForm())
    setError('')
  }

  const prepareEdit = (entry: TrainingEntry) => {
    setEditForm(entryToForm(entry))
    setEditError('')
  }

  const cancelEdit = () => {
    closeEdit()
    setEditError('')
  }

  const saveEdit = (event: FormEvent<HTMLFormElement>, id: string) => {
    event.preventDefault()

    const updatedEntry = buildEntry(editForm, id)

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
