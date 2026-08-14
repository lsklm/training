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
  await user.type(screen.getByLabelText(/Push-ups/i), '5,6,7,8')
  await user.type(screen.getByLabelText(/^Notes$/i), 'Morning')
  await user.click(screen.getByRole('button', { name: /Add entry/i }))

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /12 Aug 2026/)
  assert.match(getEntryRows()[0].textContent ?? '', /2\.8 km/)
  assert.match(getEntryRows()[0].textContent ?? '', /26/)
  assert.equal(putRequests.length, 1)
  assert.deepEqual(
    (putRequests[0].body as TrainingEntry[])[0].exercises?.pushUps,
    { total: 26, sets: [5, 6, 7, 8] },
  )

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

  await user.clear(screen.getByLabelText(/^Date$/i))
  await user.type(screen.getByLabelText(/^Date$/i), '2026-08-12')
  await user.type(screen.getByLabelText(/Push-ups/i), '5')
  await user.click(screen.getByRole('button', { name: /Add entry/i }))

  await waitFor(() => {
    assert.match(getEntryRows()[0].textContent ?? '', /50/)
  })
  assert.deepEqual(
    (putRequests.at(-1)?.body as TrainingEntry[])[0].exercises?.pushUps,
    { total: 50, sets: [45, 5] },
  )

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
        schemaVersion: 3,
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

test('component flow previews CSV-shaped uploads without csv metadata', async () => {
  const user = userEvent.setup()
  await renderApp()
  const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]')

  assert.ok(fileInput)

  const importFile = new File(
    [[',Distance,Run Time', '14.01.2023,3.79,0:31:04'].join('\n')],
    'running-export',
    { type: 'text/plain' },
  )

  await user.upload(fileInput, importFile)

  const importDialog = await screen.findByRole('dialog', {
    name: /Preview Import/i,
  })
  assert.match(importDialog.textContent ?? '', /1 add, 0 merge, 0 skip/)
  assert.match(importDialog.textContent ?? '', /3\.79 km/)
  assert.match(importDialog.textContent ?? '', /0:31:04/)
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

    assert.equal(exportState.fileName, 'training-log-backup-20260814.json')
    const backupBlob = exportState.blob
    assert.ok(backupBlob)
    assert.deepEqual(JSON.parse(await backupBlob.text()) as unknown, {
      schemaVersion: 3,
      entries: initialEntries,
    })
  } finally {
    URL.createObjectURL = originalCreateObjectUrl
    URL.revokeObjectURL = originalRevokeObjectUrl
    HTMLAnchorElement.prototype.click = originalAnchorClick
  }
})

test('personal bests default to best set and can switch to best total', async () => {
  const user = userEvent.setup()
  const initialEntries: TrainingEntry[] = [
    {
      id: 'set-best',
      date: '2026-08-12',
      exercises: { pushUps: { total: 20, sets: [20] } },
    },
    {
      id: 'total-best',
      date: '2026-08-13',
      exercises: { pushUps: { total: 26, sets: [5, 6, 7, 8] } },
    },
  ]

  await renderApp(initialEntries)

  const personalBestsSection = document.querySelector('.personal-bests-panel')
  assert.ok(personalBestsSection instanceof HTMLElement)

  const pushUpsCard = within(personalBestsSection)
    .getByRole('button', { name: /Push-ups/i })
    .closest('.personal-best-card')

  assert.ok(pushUpsCard)
  assert.match(pushUpsCard.textContent ?? '', /20/)

  await user.click(screen.getByRole('button', { name: /^Total$/i }))

  assert.match(pushUpsCard.textContent ?? '', /26/)
})

test('table highlights values that meet configured goals', async () => {
  const initialEntries: TrainingEntry[] = [
    {
      id: 'goal-entry',
      date: '2026-08-13',
      running: { distanceKm: 3.2, time: '14:42' },
      exercises: {
        pushUps: { total: 70, sets: [70] },
        crunches: { total: 71, sets: [35, 36] },
        pullUps: { total: 10, sets: [10] },
      },
    },
  ]

  await renderApp(initialEntries)

  const cells = getEntryRows()[0].querySelectorAll('td')

  assert.match(cells[3].textContent ?? '', /4:36 \/km/)
  assert.match(cells[4].textContent ?? '', /70/)
  assert.match(cells[5].textContent ?? '', /71/)
  assert.equal(cells[1].classList.contains('goal-hit'), true)
  assert.equal(cells[2].classList.contains('goal-hit'), true)
  assert.equal(cells[3].classList.contains('goal-hit'), true)
  assert.equal(cells[4].classList.contains('goal-hit'), true)
  assert.equal(cells[5].classList.contains('goal-hit'), false)
  assert.equal(cells[6].classList.contains('goal-hit'), true)
})

test('log can filter to only entries with goal matches', async () => {
  const user = userEvent.setup()
  const initialEntries: TrainingEntry[] = [
    {
      id: 'goal-entry',
      date: '2026-08-13',
      exercises: {
        pullUps: { total: 10, sets: [10] },
      },
    },
    {
      id: 'regular-entry',
      date: '2026-08-12',
      exercises: {
        pullUps: { total: 9, sets: [9] },
      },
    },
  ]

  await renderApp(initialEntries)

  assert.equal(getEntryRows().length, 2)

  await user.click(screen.getByRole('button', { name: /^Goals$/i }))

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /13 Aug 2026/)

  await user.click(screen.getByRole('button', { name: /^All$/i }))

  await waitFor(() => {
    assert.equal(getEntryRows().length, 2)
  })
})

test('log can filter entries by date range', async () => {
  const user = userEvent.setup()
  await renderApp([
    {
      id: 'old',
      date: '2026-08-01',
      notes: 'Older',
    },
    {
      id: 'inside',
      date: '2026-08-12',
      running: { distanceKm: 2.8, time: '15:00' },
    },
    {
      id: 'new',
      date: '2026-08-20',
      notes: 'Newer',
    },
  ])

  assert.equal(getEntryRows().length, 3)

  await user.type(screen.getByLabelText(/Log start date/i), '2026-08-10')
  await user.type(screen.getByLabelText(/Log end date/i), '2026-08-15')

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /12 Aug 2026/)

  await user.click(screen.getByRole('button', { name: /Clear/i }))

  await waitFor(() => {
    assert.equal(getEntryRows().length, 3)
  })
})

test('admin can add, edit, and remove exercise fields', async () => {
  const user = userEvent.setup()
  await renderApp()

  await user.click(screen.getByRole('button', { name: /Open admin settings/i }))
  const adminDialog = await screen.findByRole('dialog', { name: /Admin/i })

  assert.ok(within(adminDialog).getByDisplayValue('Running'))
  assert.match(adminDialog.textContent ?? '', /Distance \+ time/)
  await user.type(within(adminDialog).getByLabelText(/New exercise/i), 'Squats')
  await user.click(within(adminDialog).getByRole('button', { name: /^Add$/i }))

  const labelInputs = within(adminDialog)
    .getAllByLabelText<HTMLInputElement>(/^Label$/i)
    .filter((input) => !input.disabled)
  await user.clear(labelInputs[0])
  await user.type(labelInputs[0], 'Press-ups')
  const removeButtons = within(adminDialog)
    .getAllByRole<HTMLButtonElement>('button', { name: /Remove/i })
    .filter((button) => !button.disabled)
  await user.click(
    removeButtons[1],
  )
  await user.click(within(adminDialog).getByRole('button', { name: /Save/i }))

  await screen.findByLabelText(/Press-ups/i)
  await screen.findByLabelText(/Squats/i)
  assert.match(
    document.querySelector('.personal-bests-panel')?.textContent ?? '',
    /Squats/,
  )
  assert.equal(screen.queryByLabelText(/Crunches/i), null)
  assert.match(
    window.localStorage.getItem('training-log:exercise-types') ?? '',
    /Squats/,
  )
})

test('admin can update exercise goal targets', async () => {
  const user = userEvent.setup()
  await renderApp([
    {
      id: 'pullup-goal-after-settings',
      date: '2026-08-13',
      exercises: {
        pullUps: { total: 8, sets: [8] },
      },
    },
  ])

  await user.click(screen.getByRole('button', { name: /^Goals$/i }))
  await screen.findByText(/No entries match these log filters/i)

  await user.click(screen.getByRole('button', { name: /Open admin settings/i }))
  const adminDialog = await screen.findByRole('dialog', { name: /Admin/i })

  const pullUpsGoalInput = within(adminDialog).getByLabelText(/Pull-ups goal/i)
  await user.clear(pullUpsGoalInput)
  await user.type(pullUpsGoalInput, '8')
  await user.click(within(adminDialog).getByRole('button', { name: /Save/i }))

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /13 Aug 2026/)
  assert.match(
    window.localStorage.getItem('training-log:goal-settings') ?? '',
    /"pullUps":8/,
  )
})

test('weighted exercise goals use best set weight', async () => {
  const user = userEvent.setup()
  window.localStorage.setItem(
    'training-log:exercise-types',
    JSON.stringify([
      { key: 'benchPress', label: 'Bench Press', kind: 'weightedSets' },
    ]),
  )
  await renderApp([
    {
      id: 'bench-goal',
      date: '2026-08-13',
      exercises: {
        benchPress: {
          total: 13,
          sets: [
            { reps: 10, weight: 80 },
            { reps: 3, weight: 90 },
          ],
        },
      },
    },
  ])

  await user.click(screen.getByRole('button', { name: /^Goals$/i }))
  await screen.findByText(/No entries match these log filters/i)

  await user.click(screen.getByRole('button', { name: /Open admin settings/i }))
  const adminDialog = await screen.findByRole('dialog', { name: /Admin/i })
  const benchGoalInput = within(adminDialog).getByLabelText(/Bench Press goal/i)

  await user.clear(benchGoalInput)
  await user.type(benchGoalInput, '90')
  await user.click(within(adminDialog).getByRole('button', { name: /Save/i }))

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /13 Aug 2026/)
})
