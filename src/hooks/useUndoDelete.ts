import { useEffect, useRef, useState } from 'react'
import type { TrainingEntry } from '../trainingData.js'

type SaveEntries = (nextEntries: TrainingEntry[]) => Promise<void>

export function useUndoDelete({
  entries,
  saveEntries,
}: {
  entries: TrainingEntry[]
  saveEntries: SaveEntries
}) {
  const [deletedEntry, setDeletedEntry] = useState<TrainingEntry | null>(null)
  const undoTimeoutRef = useRef<number | null>(null)

  const clearUndoTimeout = () => {
    if (undoTimeoutRef.current !== null) {
      window.clearTimeout(undoTimeoutRef.current)
      undoTimeoutRef.current = null
    }
  }

  const showDeleteUndo = (entry: TrainingEntry) => {
    clearUndoTimeout()
    setDeletedEntry(entry)
    undoTimeoutRef.current = window.setTimeout(() => {
      setDeletedEntry(null)
      undoTimeoutRef.current = null
    }, 7000)
  }

  const undoDelete = () => {
    if (!deletedEntry) {
      return
    }

    clearUndoTimeout()
    void saveEntries([deletedEntry, ...entries])
    setDeletedEntry(null)
  }

  useEffect(
    () => () => {
      clearUndoTimeout()
    },
    [],
  )

  return {
    deletedEntry,
    showDeleteUndo,
    undoDelete,
  }
}
