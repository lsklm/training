import { useEffect, useRef, useState } from 'react'
import type {
  SaveEntriesOptions,
  SaveStatus,
} from '../appTypes.js'
import {
  summarizeEntries,
  validateTrainingLogFile,
} from '../trainingData.js'
import type { TrainingEntry } from '../trainingData.js'
import { fetchApi } from '../apiClient.js'

const entriesApiPath = '/api/entries'

export function useEntries(
  enabled = true,
  onUnauthorized?: () => void,
  apiBaseUrl = '',
) {
  const [entries, setEntries] = useState<TrainingEntry[]>([])
  const [loadError, setLoadError] = useState('')
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(null)
  const [entriesReady, setEntriesReady] = useState(false)
  const saveStatusTimeoutRef = useRef<number | null>(null)

  useEffect(() => {
    if (!enabled) {
      return
    }

    const loadEntries = async () => {
      try {
        const response = await fetchApi(entriesApiPath, apiBaseUrl)

        if (response.status === 401) {
          onUnauthorized?.()
          return
        }

        if (!response.ok) {
          throw new Error('Unable to load entries.')
        }

        const validatedEntries = validateTrainingLogFile(await response.json())

        if (typeof validatedEntries === 'string') {
          throw new Error(validatedEntries)
        }

        setEntries(summarizeEntries(validatedEntries))
        setLoadError('')
      } catch {
        setLoadError('Could not load data/training-log.json.')
      } finally {
        setEntriesReady(true)
      }
    }

    void loadEntries()
  }, [apiBaseUrl, enabled, onUnauthorized])

  useEffect(
    () => () => {
      if (saveStatusTimeoutRef.current !== null) {
        window.clearTimeout(saveStatusTimeoutRef.current)
      }
    },
    [],
  )

  const saveEntries = async (
    nextEntries: TrainingEntry[],
    options: SaveEntriesOptions = {},
  ) => {
    const summarizedEntries = summarizeEntries(nextEntries)
    setEntries(summarizedEntries)
    setSaveStatus({
      type: 'saving',
      message: options.backupReason
        ? 'Creating backup and saving data/training-log.json...'
        : 'Saving data/training-log.json...',
    })

    if (saveStatusTimeoutRef.current !== null) {
      window.clearTimeout(saveStatusTimeoutRef.current)
      saveStatusTimeoutRef.current = null
    }

    try {
      const response = await fetchApi(entriesApiPath, apiBaseUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(options.backupReason
            ? { 'X-Training-Log-Backup-Reason': options.backupReason }
            : {}),
        },
        body: JSON.stringify(summarizedEntries),
      })

      if (response.status === 401) {
        onUnauthorized?.()
        return
      }

      if (!response.ok) {
        throw new Error('Unable to save entries.')
      }

      setSaveStatus({
        type: 'saved',
        message: 'Saved to data/training-log.json.',
      })
      saveStatusTimeoutRef.current = window.setTimeout(() => {
        setSaveStatus(null)
        saveStatusTimeoutRef.current = null
      }, 3500)
    } catch {
      setSaveStatus({
        type: 'error',
        message:
          'Could not save data/training-log.json. The visible entries may not be written to disk.',
      })
    }
  }

  const replaceEntries = (nextEntries: TrainingEntry[]) => {
    setEntries(summarizeEntries(nextEntries))
  }

  return {
    entries,
    entriesReady,
    loadError,
    saveStatus,
    saveEntries,
    replaceEntries,
    setSaveStatus,
  }
}
