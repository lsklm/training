import './componentTestSetup.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import App from '../src/App.js'
import { createTrainingLogFile } from '../src/trainingData.js'
import type { TrainingEntry } from '../src/trainingData.js'

type PutRequest = {
  body: unknown
  headers: Headers
}

const setupFetch = (initialEntries: TrainingEntry[] = []) => {
  const putRequests: PutRequest[] = []

  globalThis.fetch = async (_input, init) => {
    if (init?.method === 'PUT') {
      const headers = new Headers(init.headers)
      const body = JSON.parse(String(init.body)) as unknown

      putRequests.push({ body, headers })

      return new Response(JSON.stringify(Array.isArray(body) ? body : []), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      })
    }

    return new Response(JSON.stringify(createTrainingLogFile(initialEntries)), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    })
  }

  return { putRequests }
}

const renderApp = async (initialEntries: TrainingEntry[] = []) => {
  const fetchMock = setupFetch(initialEntries)

  render(<App />)

  if (initialEntries.length > 0) {
    await waitFor(() => {
      assert.equal(getEntryRows().length, initialEntries.length)
    })
  } else {
    await screen.findByText(/No saved entries yet/i)
  }

  return fetchMock
}

const getEntryRows = () =>
  Array.from(document.querySelectorAll<HTMLTableRowElement>('.entry-table tbody tr'))

test.afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

test('component flow adds, edits, deletes, and restores an entry', async () => {
  const user = userEvent.setup()
  const { putRequests } = await renderApp()

  await user.clear(screen.getByLabelText(/^Date$/i))
  await user.type(screen.getByLabelText(/^Date$/i), '2026-08-12')
  await user.type(screen.getByLabelText(/Run distance/i), '2.8')
  await user.type(screen.getByLabelText(/^Run time$/i), '15:00')
  await user.type(screen.getByLabelText(/Push-ups/i), '40')
  await user.type(screen.getByLabelText(/^Notes$/i), 'Morning')
  await user.click(screen.getByRole('button', { name: /Add entry/i }))

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /12 Aug 2026/)
  assert.match(getEntryRows()[0].textContent ?? '', /2\.8 km/)
  assert.match(getEntryRows()[0].textContent ?? '', /40/)
  assert.equal(putRequests.length, 1)

  await user.click(screen.getByRole('button', { name: /Edit entry/i }))
  const editDialog = await screen.findByRole('dialog', { name: /Edit Entry/i })

  await user.clear(within(editDialog).getByLabelText(/Run km/i))
  await user.type(within(editDialog).getByLabelText(/Run km/i), '3.1')
  await user.clear(within(editDialog).getByLabelText(/Push-ups/i))
  await user.type(within(editDialog).getByLabelText(/Push-ups/i), '45')
  await user.click(within(editDialog).getByRole('button', { name: /Save/i }))

  await waitFor(() => {
    assert.match(getEntryRows()[0].textContent ?? '', /3\.1 km/)
    assert.match(getEntryRows()[0].textContent ?? '', /45/)
  })

  await user.click(screen.getByRole('button', { name: /Delete entry/i }))
  const deleteDialog = await screen.findByRole('dialog', { name: /Delete Entry/i })

  await user.click(within(deleteDialog).getByRole('button', { name: /^Delete$/i }))
  await screen.findByText(/Deleted entry for/i)
  await screen.findByText(/No saved entries yet/i)

  const deleteRequest = putRequests.at(-1)
  assert.equal(deleteRequest?.headers.get('x-training-log-backup-reason'), 'delete')

  await user.click(screen.getByRole('button', { name: /Undo/i }))
  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /3\.1 km/)
})

test('component flow previews and imports add, merge, and skip rows', async () => {
  const user = userEvent.setup()
  const existingEntries: TrainingEntry[] = [
    {
      id: 'existing-run',
      date: '2026-08-12',
      running: { distanceKm: 2.8, time: '15:00' },
    },
  ]
  const { putRequests } = await renderApp(existingEntries)
  const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]')

  assert.ok(fileInput)

  const importFile = new File(
    [
      JSON.stringify({
        schemaVersion: 1,
        entries: [
          {
            id: 'duplicate-run',
            date: '2026-08-12',
            running: { distanceKm: 2.8, time: '15:00' },
          },
          {
            id: 'same-date-counts',
            date: '2026-08-12',
            exercises: { pushUps: 50 },
          },
          {
            id: 'new-note',
            date: '2026-08-13',
            notes: 'Rest',
          },
        ],
      }),
    ],
    'training-log.json',
    { type: 'application/json' },
  )

  await user.upload(fileInput, importFile)

  const importDialog = await screen.findByRole('dialog', {
    name: /Preview Import/i,
  })
  assert.match(importDialog.textContent ?? '', /1 add, 1 merge, 1 skip/)
  assert.match(importDialog.textContent ?? '', /add/i)
  assert.match(importDialog.textContent ?? '', /merge/i)
  assert.match(importDialog.textContent ?? '', /skip/i)

  await user.click(within(importDialog).getByRole('button', { name: /Import 2/i }))

  await waitFor(() => {
    assert.equal(getEntryRows().length, 2)
    assert.match(getEntryRows().map((row) => row.textContent).join(' '), /50/)
    assert.match(getEntryRows().map((row) => row.textContent).join(' '), /13 Aug 2026/)
  })

  const importRequest = putRequests.at(-1)
  assert.equal(importRequest?.headers.get('x-training-log-backup-reason'), 'import')
})

test('component flow exports the current log as a versioned JSON backup', async () => {
  const user = userEvent.setup()
  const initialEntries: TrainingEntry[] = [
    {
      id: 'entry-1',
      date: '2026-08-12',
      running: { distanceKm: 2.8, time: '15:00' },
    },
  ]
  const exportState: { blob?: Blob; fileName: string } = { fileName: '' }
  const originalCreateObjectUrl = URL.createObjectURL
  const originalRevokeObjectUrl = URL.revokeObjectURL
  const originalAnchorClick = HTMLAnchorElement.prototype.click

  URL.createObjectURL = (blob) => {
    if (blob instanceof Blob) {
      exportState.blob = blob
    }
    return 'blob:test-export'
  }
  URL.revokeObjectURL = () => undefined
  HTMLAnchorElement.prototype.click = function click() {
    exportState.fileName = this.download
  }

  try {
    await renderApp(initialEntries)
    await user.click(screen.getByRole('button', { name: /Export JSON/i }))

    assert.equal(exportState.fileName, 'training-log-backup-20260813.json')
    const backupBlob = exportState.blob
    assert.ok(backupBlob)
    assert.deepEqual(JSON.parse(await backupBlob.text()) as unknown, {
      schemaVersion: 1,
      entries: initialEntries,
    })
  } finally {
    URL.createObjectURL = originalCreateObjectUrl
    URL.revokeObjectURL = originalRevokeObjectUrl
    HTMLAnchorElement.prototype.click = originalAnchorClick
  }
})
