import './componentTestSetup.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import App from '../src/App.js'
import { formatBackupDate, today } from '../src/formatters.js'
import { createTrainingLogFile } from '../src/trainingData.js'
import type { TrainingEntry } from '../src/trainingData.js'
import {
  createTrainingSettingsFile,
  defaultUserPreferences,
  validateTrainingSettingsFile,
} from '../src/settingsData.js'

type PutRequest = {
  url: string
  body: unknown
  headers: Headers
}

const setupFetch = (initialEntries: TrainingEntry[] = []) => {
  const putRequests: PutRequest[] = []

  globalThis.fetch = async (input, init) => {
    const url = String(input)

    if (url.endsWith('/api/auth/session')) {
      return new Response(
        JSON.stringify({ enabled: false, authenticated: true }),
        {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        },
      )
    }

    if (url.endsWith('/api/backups') && !init?.method) {
      return new Response(JSON.stringify([]), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      })
    }

    if (init?.method === 'PUT') {
      const headers = new Headers(init.headers)
      const body = JSON.parse(String(init.body)) as unknown

      putRequests.push({ url, body, headers })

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

test('login screen gates the app when auth is enabled', async () => {
  const user = userEvent.setup()
  let authenticated = false

  globalThis.fetch = async (input, init) => {
    const url = String(input)

    if (url.endsWith('/api/auth/session')) {
      return new Response(
        JSON.stringify({ enabled: true, authenticated }),
        {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        },
      )
    }

    if (url.endsWith('/api/auth/login')) {
      const body = JSON.parse(String(init?.body)) as { password?: string }
      authenticated = body.password === 'secret'

      return new Response(JSON.stringify({ authenticated }), {
        headers: { 'Content-Type': 'application/json' },
        status: authenticated ? 200 : 401,
      })
    }

    return new Response(JSON.stringify(createTrainingLogFile([])), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    })
  }

  render(<App />)

  const passwordInput = await screen.findByLabelText(/Password/i)
  assert.equal(screen.queryByRole('button', { name: /Add entry/i }), null)

  await user.type(passwordInput, 'wrong')
  await user.click(screen.getByRole('button', { name: /Sign in/i }))
  await screen.findByText(/Incorrect password/i)

  await user.clear(screen.getByLabelText(/Password/i))
  await user.type(screen.getByLabelText(/Password/i), 'secret')
  await user.click(screen.getByRole('button', { name: /Sign in/i }))

  await screen.findByRole('button', { name: /Add entry/i })
})

test('login screen can clear a saved remote API address', async () => {
  const user = userEvent.setup()
  const requestedUrls: string[] = []

  window.localStorage.setItem(
    'training-log:api-base-url',
    'https://training.kuvaja.ee',
  )

  globalThis.fetch = async (input) => {
    const url = String(input)
    requestedUrls.push(url)

    if (url === 'https://training.kuvaja.ee/api/auth/session') {
      throw new Error('Remote API unavailable.')
    }

    if (url.endsWith('/api/auth/session')) {
      return new Response(
        JSON.stringify({ enabled: true, authenticated: false }),
        {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        },
      )
    }

    if (url.endsWith('/api/auth/login')) {
      return new Response(JSON.stringify({ authenticated: true }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      })
    }

    return new Response(JSON.stringify(createTrainingLogFile([])), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    })
  }

  render(<App />)

  await screen.findByText(/Could not check login status/i)
  await user.clear(screen.getByLabelText(/API address/i))
  await user.type(screen.getByLabelText(/Password/i), 'secret')
  await user.click(screen.getByRole('button', { name: /Sign in/i }))

  await screen.findByRole('button', { name: /Add entry/i })
  assert.equal(window.localStorage.getItem('training-log:api-base-url'), null)
  assert.ok(requestedUrls.includes('/api/auth/login'))
})

test('expired sessions return to the login screen on protected API responses', async () => {
  const user = userEvent.setup()

  globalThis.fetch = async (input, init) => {
    const url = String(input)

    if (url.endsWith('/api/auth/session')) {
      return new Response(
        JSON.stringify({ enabled: true, authenticated: true }),
        {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        },
      )
    }

    if (url.endsWith('/api/settings')) {
      return new Response(null, { status: 404 })
    }

    if (url.endsWith('/api/entries') && init?.method === 'PUT') {
      return new Response(JSON.stringify({ error: 'Authentication required.' }), {
        headers: { 'Content-Type': 'application/json' },
        status: 401,
      })
    }

    return new Response(JSON.stringify(createTrainingLogFile([])), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    })
  }

  render(<App />)

  await screen.findByText(/No saved entries yet/i)
  await user.type(screen.getByLabelText(/^Notes$/i), 'Session expired')
  await user.click(screen.getByRole('button', { name: /Add entry/i }))

  await screen.findByText(/Session expired\. Sign in again\./i)
  assert.ok(screen.getByLabelText(/Password/i))
})

test('component flow adds, edits, deletes, and restores an entry', async () => {
  const user = userEvent.setup()
  const { putRequests } = await renderApp()
  const entryForm = document.querySelector('.training-form')
  assert.ok(entryForm instanceof HTMLElement)

  await user.clear(screen.getByLabelText(/^Date$/i))
  await user.type(screen.getByLabelText(/^Date$/i), '2026-08-12')
  await user.type(within(entryForm).getByLabelText(/Running/i), '2.8,15:00')
  await user.type(screen.getByLabelText(/Push-ups/i), '5,6,7,8')
  await user.type(within(entryForm).getByLabelText(/^Notes$/i), 'Morning')
  await user.click(screen.getByRole('button', { name: /Add entry/i }))

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /12 Aug 2026/)
  assert.match(getEntryRows()[0].textContent ?? '', /2\.8 km/)
  assert.match(getEntryRows()[0].textContent ?? '', /26/)
  assert.equal(putRequests.length, 1)
  assert.deepEqual(
    (putRequests[0].body as TrainingEntry[])[0].exercises?.running,
    { distanceKm: 2.8, time: '15:00' },
  )
  assert.deepEqual(
    (putRequests[0].body as TrainingEntry[])[0].exercises?.pushUps,
    { total: 26, sets: [5, 6, 7, 8] },
  )

  await user.click(screen.getByRole('button', { name: /Edit entry/i }))
  const editDialog = await screen.findByRole('dialog', { name: /Edit Entry/i })

  await user.clear(within(editDialog).getByLabelText(/Running/i))
  await user.type(within(editDialog).getByLabelText(/Running/i), '3.1,15:00')
  await user.clear(within(editDialog).getByLabelText(/Push-ups/i))
  await user.type(within(editDialog).getByLabelText(/Push-ups/i), '45')
  await user.click(within(editDialog).getByRole('button', { name: /Save/i }))

  await waitFor(() => {
    assert.match(getEntryRows()[0].textContent ?? '', /3\.1 km/)
    assert.match(getEntryRows()[0].textContent ?? '', /45/)
  })

  await user.clear(within(entryForm).getByLabelText(/^Date$/i))
  await user.type(within(entryForm).getByLabelText(/^Date$/i), '2026-08-12')
  await user.type(within(entryForm).getByLabelText(/Push-ups/i), '5')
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

test('distance and time exercise headers group metrics under exercise name', async () => {
  await renderApp([
    {
      id: 'run',
      date: '2026-08-12',
      running: { distanceKm: 2.8, time: '15:00' },
    },
  ])

  const logTable = document.querySelector('.entry-table')
  assert.ok(logTable instanceof HTMLElement)

  assert.ok(within(logTable).getByRole('columnheader', { name: /^Running$/i }))
  assert.ok(within(logTable).getByRole('columnheader', { name: /^Distance$/i }))
  assert.ok(within(logTable).getByRole('columnheader', { name: /^Time$/i }))
  assert.ok(within(logTable).getByRole('columnheader', { name: /^Pace$/i }))
  assert.equal(
    within(logTable).queryByRole('columnheader', {
      name: /Running distance/i,
    }),
    null,
  )
})

test('log table headers sort rows ascending and descending', async () => {
  const user = userEvent.setup()
  await renderApp([
    {
      id: 'middle-run',
      date: '2026-08-12',
      running: { distanceKm: 3, time: '15:00' },
      exercises: { pushUps: { total: 12, sets: [12] } },
    },
    {
      id: 'short-run',
      date: '2026-08-11',
      running: { distanceKm: 1, time: '6:00' },
      exercises: { pushUps: { total: 30, sets: [30] } },
    },
    {
      id: 'long-run',
      date: '2026-08-13',
      running: { distanceKm: 5, time: '25:00' },
      exercises: { pushUps: { total: 20, sets: [20] } },
    },
  ])

  assert.match(getEntryRows()[0].textContent ?? '', /13 Aug 2026/)
  assert.equal(
    screen.getByRole('button', { name: /Sort by Date ascending/i }).querySelector(
      'svg',
    ) instanceof SVGElement,
    true,
  )
  assert.equal(
    screen
      .getByRole('button', { name: /Sort by Distance descending/i })
      .querySelector('svg'),
    null,
  )
  assert.equal(screen.queryByRole('button', { name: /Sort by Notes/i }), null)

  await user.click(screen.getByRole('button', { name: /Sort by Date ascending/i }))
  assert.match(getEntryRows()[0].textContent ?? '', /11 Aug 2026/)

  await user.click(
    screen.getByRole('button', { name: /Sort by Distance descending/i }),
  )
  assert.match(getEntryRows()[0].textContent ?? '', /5 km/)

  await user.click(
    screen.getByRole('button', { name: /Sort by Distance ascending/i }),
  )
  assert.match(getEntryRows()[0].textContent ?? '', /1 km/)
})

test('canceling CSV import preview does not save temporary exercise types', async () => {
  const user = userEvent.setup()
  window.localStorage.setItem(
    'training-log:exercise-types',
    JSON.stringify([{ key: 'dips', label: 'Dips', kind: 'sets' }]),
  )
  await renderApp()
  const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]')

  assert.ok(fileInput)

  const importFile = new File(
    [
      [
        '\tDips\tDeadlift\tNotes',
        '2.01.2025\t34\t5*70+5*110+5*110\t',
        '5.01.2025\t12+12+12\t\t',
      ].join('\n'),
    ],
    'training.tsv',
    { type: 'text/plain' },
  )

  await user.upload(fileInput, importFile)

  const importDialog = await screen.findByRole('dialog', {
    name: /Preview Import/i,
  })
  assert.match(importDialog.textContent ?? '', /Dips/)
  assert.match(importDialog.textContent ?? '', /Deadlift/)
  assert.match(importDialog.textContent ?? '', /34/)
  assert.match(importDialog.textContent ?? '', /36/)
  assert.equal(within(importDialog).queryByLabelText(/Dips type/i), null)
  assert.equal(
    within(importDialog).getByLabelText<HTMLSelectElement>(/Deadlift type/i)
      .value,
    'weightedSets',
  )

  await user.click(within(importDialog).getByRole('button', { name: /Cancel/i }))

  await waitFor(() => {
    assert.equal(screen.queryByRole('dialog', { name: /Preview Import/i }), null)
  })
  assert.deepEqual(
    JSON.parse(window.localStorage.getItem('training-log:exercise-types') ?? ''),
    [{ key: 'dips', label: 'Dips', kind: 'sets' }],
  )
})

test('CSV import preview can change newly discovered exercise types', async () => {
  const user = userEvent.setup()
  await renderApp()
  const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]')

  assert.ok(fileInput)

  const importFile = new File(
    [['\tSteps\tNotes', '2.01.2025\t34\t'].join('\n')],
    'training.tsv',
    { type: 'text/plain' },
  )

  await user.upload(fileInput, importFile)

  const importDialog = await screen.findByRole('dialog', {
    name: /Preview Import/i,
  })
  const stepsType = within(importDialog).getByLabelText(/Steps type/i)

  assert.equal((stepsType as HTMLSelectElement).value, 'sets')
  assert.match(importDialog.textContent ?? '', /34/)

  await user.selectOptions(stepsType, 'weightedSets')

  assert.equal((stepsType as HTMLSelectElement).value, 'weightedSets')
  await user.click(within(importDialog).getByRole('button', { name: /Import 1/i }))

  assert.match(
    window.localStorage.getItem('training-log:exercise-types') ?? '',
    /"steps","label":"Steps","kind":"weightedSets"/,
  )
})

test('distance and time exercises can drive the trend chart', async () => {
  window.localStorage.setItem(
    'training-log:exercise-types',
    JSON.stringify([
      {
        key: 'running',
        label: 'Running',
        kind: 'distanceTime',
        showTrend: false,
      },
      {
        key: 'cycling',
        label: 'Cycling',
        kind: 'distanceTime',
        showTrend: true,
      },
    ]),
  )

  await renderApp([
    {
      id: 'ride',
      date: '2026-08-13',
      exercises: {
        cycling: { distanceKm: 10, time: '30:00' },
      },
    },
  ])

  assert.ok(screen.getByRole('heading', { name: /Cycling Trend/i }))
  assert.equal(screen.queryByRole('heading', { name: /Running Trend/i }), null)
  assert.match(getEntryRows()[0].textContent ?? '', /10 km/)
  assert.match(getEntryRows()[0].textContent ?? '', /30:00/)
  assert.match(getEntryRows()[0].textContent ?? '', /3:00 \/km/)
  assert.match(
    document.querySelector('.totals-panel')?.textContent ?? '',
    /Cycling/,
  )
  assert.match(
    document.querySelector('.totals-panel')?.textContent ?? '',
    /Pace/,
  )
})

test('running trend can be limited to one year', async () => {
  const user = userEvent.setup()
  const [currentYear, currentMonth, currentDay] = today().split('-').map(Number)
  const oneYearAgo = `${currentYear - 1}-${String(currentMonth).padStart(2, '0')}-${String(currentDay).padStart(2, '0')}`
  const beforeOneYearAgoDate = new Date(
    Date.UTC(currentYear - 1, currentMonth - 1, currentDay - 1),
  )
  const beforeOneYearAgo = beforeOneYearAgoDate.toISOString().slice(0, 10)

  await renderApp([
    {
      id: 'old-run',
      date: beforeOneYearAgo,
      running: { distanceKm: 5, time: '25:00' },
    },
    {
      id: 'year-run',
      date: oneYearAgo,
      running: { distanceKm: 6, time: '30:00' },
    },
    {
      id: 'month-run',
      date: '2026-07-20',
      running: { distanceKm: 7, time: '35:00' },
    },
    {
      id: 'week-run',
      date: '2026-08-14',
      running: { distanceKm: 8, time: '40:00' },
    },
  ])

  await user.click(
    within(screen.getByLabelText(/Running trend range/i)).getByRole('button', {
      name: /^Day$/i,
    }),
  )

  assert.equal(
    document.querySelectorAll('.running-trend-chart .chart-hit-area').length,
    4,
  )

  await user.click(
    within(screen.getByLabelText(/Running trend window/i)).getByRole('button', {
      name: /^1Y$/i,
    }),
  )
  assert.equal(
    document.querySelectorAll('.running-trend-chart .chart-hit-area').length,
    3,
  )

  assert.equal(
    within(screen.getByLabelText(/Running trend window/i)).queryByRole('button', {
      name: /^1M$/i,
    }),
    null,
  )
  assert.equal(
    within(screen.getByLabelText(/Running trend window/i)).queryByRole('button', {
      name: /^1W$/i,
    }),
    null,
  )
})

test('charts highlight the focused day', async () => {
  await renderApp([
    {
      id: 'run',
      date: '2026-08-13',
      running: { distanceKm: 3.2, time: '14:42' },
      exercises: { pushUps: { total: 70, sets: [70] } },
    },
  ])

  const summaryHitArea = document.querySelector<SVGRectElement>(
    '.summary-stats-card .chart-hit-area',
  )
  assert.ok(summaryHitArea)

  fireEvent.focus(summaryHitArea)
  assert.equal(
    document.querySelectorAll('.summary-stats-card .chart-day-highlight').length,
    1,
  )
  fireEvent.blur(summaryHitArea)
  assert.equal(
    document.querySelectorAll('.summary-stats-card .chart-day-highlight').length,
    0,
  )

  const runningHitArea = document.querySelector<SVGRectElement>(
    '.running-trend-card .chart-hit-area',
  )
  assert.ok(runningHitArea)

  fireEvent.focus(runningHitArea)
  assert.equal(
    document.querySelectorAll('.running-trend-card .chart-day-highlight').length,
    1,
  )
})

test('summary chart labels and toggles running like other exercise metrics', async () => {
  const user = userEvent.setup()

  await renderApp([
    {
      id: 'run',
      date: '2026-08-13',
      running: { distanceKm: 3.2, time: '14:42' },
      exercises: { pushUps: { total: 70, sets: [70] } },
    },
  ])

  const summaryCard = document.querySelector('.summary-stats-card')
  assert.ok(summaryCard instanceof HTMLElement)

  const runningLegendButton = within(summaryCard).getByRole('button', {
    name: /^Running$/i,
  })

  assert.equal(
    within(summaryCard).queryByRole('button', { name: /^Distance$/i }),
    null,
  )
  assert.equal(runningLegendButton.getAttribute('aria-pressed'), 'true')
  assert.ok(summaryCard.querySelector('.stats-chart g.distance'))

  await user.click(runningLegendButton)

  assert.equal(runningLegendButton.getAttribute('aria-pressed'), 'false')
  assert.equal(summaryCard.querySelector('.stats-chart g.distance'), null)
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
    await user.click(screen.getByRole('button', { name: /Open settings/i }))
    const settingsDialog = await screen.findByRole('dialog', { name: /Settings/i })

    await user.click(within(settingsDialog).getByRole('tab', { name: /Data/i }))
    await user.click(
      within(settingsDialog).getAllByRole('button', { name: /^Export$/i })[0],
    )

    assert.equal(exportState.fileName, `training-log-backup-${formatBackupDate()}.json`)
    const backupBlob = exportState.blob
    assert.ok(backupBlob)
    assert.deepEqual(JSON.parse(await backupBlob.text()) as unknown, {
      schemaVersion: 3,
      entries: [
        {
          id: 'entry-1',
          date: '2026-08-12',
          exercises: { running: { distanceKm: 2.8, time: '15:00' } },
        },
      ],
    })
  } finally {
    URL.createObjectURL = originalCreateObjectUrl
    URL.revokeObjectURL = originalRevokeObjectUrl
    HTMLAnchorElement.prototype.click = originalAnchorClick
  }
})

test('settings data tab exports current settings as JSON', async () => {
  const user = userEvent.setup()
  const exportState: { blob?: Blob; fileName: string } = { fileName: '' }
  const originalCreateObjectUrl = URL.createObjectURL
  const originalRevokeObjectUrl = URL.revokeObjectURL
  const originalAnchorClick = HTMLAnchorElement.prototype.click

  URL.createObjectURL = (blob) => {
    if (blob instanceof Blob) {
      exportState.blob = blob
    }
    return 'blob:test-settings-export'
  }
  URL.revokeObjectURL = () => undefined
  HTMLAnchorElement.prototype.click = function click() {
    exportState.fileName = this.download
  }

  try {
    await renderApp()
    await user.click(screen.getByRole('button', { name: /Open settings/i }))
    const settingsDialog = await screen.findByRole('dialog', { name: /Settings/i })

    await user.click(within(settingsDialog).getByRole('tab', { name: /Data/i }))
    await user.click(
      within(settingsDialog).getAllByRole('button', { name: /^Export$/i })[1],
    )

    assert.equal(exportState.fileName, `training-settings-${today().replaceAll('-', '')}.json`)
    const settingsBlob = exportState.blob
    assert.ok(settingsBlob)
    const exportedSettings = JSON.parse(await settingsBlob.text()) as unknown

    assert.deepEqual(exportedSettings, createTrainingSettingsFile())
  } finally {
    URL.createObjectURL = originalCreateObjectUrl
    URL.revokeObjectURL = originalRevokeObjectUrl
    HTMLAnchorElement.prototype.click = originalAnchorClick
  }
})

test('settings data tab imports settings JSON', async () => {
  const user = userEvent.setup()
  const { putRequests } = await renderApp()
  const settingsFile = createTrainingSettingsFile({
    userPreferences: {
      ...defaultUserPreferences,
      personalBestMode: 'total',
      chartRange: 90,
    },
  })
  const normalizedSettingsFile = validateTrainingSettingsFile(settingsFile)

  await user.click(screen.getByRole('button', { name: /Open settings/i }))
  const settingsDialog = await screen.findByRole('dialog', { name: /Settings/i })

  await user.click(within(settingsDialog).getByRole('tab', { name: /Data/i }))

  const fileInputs =
    settingsDialog.querySelectorAll<HTMLInputElement>('input[type="file"]')
  const settingsImportInput = fileInputs[1]
  assert.ok(settingsImportInput)

  fireEvent.change(settingsImportInput, {
    target: {
      files: [
        new File(
          [`${JSON.stringify(settingsFile, null, 2)}\n`],
          'training-settings.json',
          { type: 'application/json' },
        ),
      ],
    },
  })

  await screen.findByText(/Imported settings to data\/settings\.json/i)
  assert.deepEqual(putRequests.at(-1)?.body, normalizedSettingsFile)

  await user.click(within(settingsDialog).getByRole('tab', { name: /Preferences/i }))
  assert.equal(
    within(settingsDialog).getByRole('button', { name: /^Total$/i }).getAttribute('aria-pressed'),
    'true',
  )
  assert.equal(
    within(settingsDialog).getByRole('button', { name: /^90$/i }).getAttribute('aria-pressed'),
    'true',
  )
})

test('settings data tab creates a manual backup', async () => {
  const user = userEvent.setup()
  let manualBackupRequested = false

  globalThis.fetch = async (input, init) => {
    const url = String(input)

    if (url.endsWith('/api/auth/session')) {
      return new Response(
        JSON.stringify({ enabled: false, authenticated: true }),
        {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        },
      )
    }

    if (url.endsWith('/api/backups') && init?.method === 'POST') {
      manualBackupRequested = true

      return new Response(
        JSON.stringify([
          {
            fileName: 'training-log-20260829120000000-manual.json',
            reason: 'manual',
            createdAt: '2026-08-29T12:00:00.000Z',
            size: 120,
          },
        ]),
        {
          headers: { 'Content-Type': 'application/json' },
          status: 201,
        },
      )
    }

    if (url.endsWith('/api/backups') && !init?.method) {
      return new Response(JSON.stringify([]), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      })
    }

    return new Response(JSON.stringify(createTrainingLogFile([])), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    })
  }

  render(<App />)

  await screen.findByText(/No saved entries yet/i)
  await user.click(screen.getByRole('button', { name: /Open settings/i }))
  const settingsDialog = await screen.findByRole('dialog', { name: /Settings/i })

  await user.click(within(settingsDialog).getByRole('tab', { name: /Data/i }))
  await user.click(
    within(settingsDialog).getByRole('button', { name: /Create backup/i }),
  )

  await screen.findByText(/Created backup in data\/backups\//i)
  assert.equal(manualBackupRequested, true)
  assert.ok(within(settingsDialog).getByText(/Manual/i))
})

test('settings data tab downloads a backup', async () => {
  const user = userEvent.setup()
  const backupFileName = 'training-log-20260829120000000-manual.json'
  const backupContent = {
    schemaVersion: 3,
    entries: [{ id: 'backup-entry', date: '2026-08-29' }],
  }
  const exportState: { blob?: Blob; fileName: string } = { fileName: '' }
  const originalCreateObjectUrl = URL.createObjectURL
  const originalRevokeObjectUrl = URL.revokeObjectURL
  const originalAnchorClick = HTMLAnchorElement.prototype.click

  URL.createObjectURL = (blob) => {
    if (blob instanceof Blob) {
      exportState.blob = blob
    }
    return 'blob:test-backup-download'
  }
  URL.revokeObjectURL = () => undefined
  HTMLAnchorElement.prototype.click = function click() {
    exportState.fileName = this.download
  }

  globalThis.fetch = async (input, init) => {
    const url = String(input)

    if (url.endsWith('/api/auth/session')) {
      return new Response(
        JSON.stringify({ enabled: false, authenticated: true }),
        {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        },
      )
    }

    if (url.includes('/api/backups?') && !init?.method) {
      assert.equal(
        new URL(url, 'http://localhost').searchParams.get('fileName'),
        backupFileName,
      )

      return new Response(JSON.stringify(backupContent), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      })
    }

    if (url.endsWith('/api/backups') && !init?.method) {
      return new Response(
        JSON.stringify([
          {
            fileName: backupFileName,
            reason: 'manual',
            createdAt: '2026-08-29T12:00:00.000Z',
            size: 120,
          },
        ]),
        {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        },
      )
    }

    return new Response(JSON.stringify(createTrainingLogFile([])), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    })
  }

  try {
    render(<App />)

    await screen.findByText(/No saved entries yet/i)
    await user.click(screen.getByRole('button', { name: /Open settings/i }))
    const settingsDialog = await screen.findByRole('dialog', { name: /Settings/i })

    await user.click(within(settingsDialog).getByRole('tab', { name: /Data/i }))
    await user.click(within(settingsDialog).getByRole('button', { name: /^Download$/i }))

    await screen.findByText(/Downloaded backup/i)
    assert.equal(exportState.fileName, backupFileName)
    assert.deepEqual(
      JSON.parse(await exportState.blob?.text() ?? '') as unknown,
      backupContent,
    )
  } finally {
    URL.createObjectURL = originalCreateObjectUrl
    URL.revokeObjectURL = originalRevokeObjectUrl
    HTMLAnchorElement.prototype.click = originalAnchorClick
  }
})

test('settings data tab deletes a backup', async () => {
  const user = userEvent.setup()
  let deleteRequested = false

  globalThis.fetch = async (input, init) => {
    const url = String(input)

    if (url.endsWith('/api/auth/session')) {
      return new Response(
        JSON.stringify({ enabled: false, authenticated: true }),
        {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        },
      )
    }

    if (url.endsWith('/api/backups') && init?.method === 'DELETE') {
      deleteRequested = true
      assert.deepEqual(JSON.parse(String(init.body)) as unknown, {
        fileName: 'training-log-20260829120000000-manual.json',
      })

      return new Response(JSON.stringify([]), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      })
    }

    if (url.endsWith('/api/backups') && !init?.method) {
      return new Response(
        JSON.stringify([
          {
            fileName: 'training-log-20260829120000000-manual.json',
            reason: 'manual',
            createdAt: '2026-08-29T12:00:00.000Z',
            size: 120,
          },
        ]),
        {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        },
      )
    }

    return new Response(JSON.stringify(createTrainingLogFile([])), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    })
  }

  render(<App />)

  await screen.findByText(/No saved entries yet/i)
  await user.click(screen.getByRole('button', { name: /Open settings/i }))
  const settingsDialog = await screen.findByRole('dialog', { name: /Settings/i })

  await user.click(within(settingsDialog).getByRole('tab', { name: /Data/i }))
  await screen.findByText(/Manual/i)
  await user.click(within(settingsDialog).getByRole('button', { name: /Delete/i }))
  await user.click(within(settingsDialog).getByRole('button', { name: /Confirm/i }))

  await screen.findByText(/Deleted backup/i)
  assert.equal(deleteRequested, true)
  assert.equal(within(settingsDialog).queryByText(/Manual/i), null)
})

test('settings data tab clears all entries with a backup', async () => {
  const user = userEvent.setup()
  const { putRequests } = await renderApp([
    {
      id: 'entry-1',
      date: '2026-08-12',
      exercises: { pushUps: { total: 20, sets: [20] } },
    },
  ])

  await user.click(screen.getByRole('button', { name: /Open settings/i }))
  const settingsDialog = await screen.findByRole('dialog', { name: /Settings/i })

  await user.click(within(settingsDialog).getByRole('tab', { name: /Data/i }))
  await user.click(
    within(settingsDialog).getByRole('button', { name: /Clear all data/i }),
  )
  await user.click(
    within(settingsDialog).getByRole('button', { name: /Confirm clear all/i }),
  )

  await screen.findByText(/No saved entries yet/i)

  const clearRequest = putRequests.at(-1)
  assert.equal(clearRequest?.headers.get('x-training-log-backup-reason'), 'clear')
  assert.deepEqual(clearRequest?.body, [])
})

test('settings data tab can switch to a remote API address', async () => {
  const user = userEvent.setup()
  const { putRequests } = await renderApp()
  const remoteApiBaseUrl = 'https://training.kuvaja.ee'

  await user.click(screen.getByRole('button', { name: /Open settings/i }))
  const settingsDialog = await screen.findByRole('dialog', { name: /Settings/i })

  await user.click(within(settingsDialog).getByRole('tab', { name: /Data/i }))
  await user.type(
    within(settingsDialog).getByLabelText(/API address/i),
    `${remoteApiBaseUrl}/api/`,
  )
  await user.click(within(settingsDialog).getByRole('button', { name: /Save/i }))

  await waitFor(() => {
    assert.equal(
      window.localStorage.getItem('training-log:api-base-url'),
      remoteApiBaseUrl,
    )
  })

  const entryForm = document.querySelector('.training-form')
  assert.ok(entryForm instanceof HTMLElement)

  await user.clear(within(entryForm).getByLabelText(/^Date$/i))
  await user.type(within(entryForm).getByLabelText(/^Date$/i), '2026-08-12')
  await user.type(within(entryForm).getByLabelText(/Running/i), '2.8,15:00')
  await user.click(screen.getByRole('button', { name: /Add entry/i }))

  await waitFor(() => {
    assert.ok(
      putRequests.some(
        (request) => request.url === `${remoteApiBaseUrl}/api/entries`,
      ),
    )
  })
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

test('distance and time personal bests use separate metric cards', async () => {
  await renderApp([
    {
      id: 'best-distance',
      date: '2026-08-12',
      running: { distanceKm: 5, time: '30:00' },
    },
    {
      id: 'best-pace',
      date: '2026-08-13',
      running: { distanceKm: 3, time: '15:00' },
    },
  ])

  const personalBestsSection = document.querySelector('.personal-bests-panel')
  assert.ok(personalBestsSection instanceof HTMLElement)

  const distanceCard = within(personalBestsSection).getByRole('button', {
    name: /Running distance/i,
  })
  const paceCard = within(personalBestsSection).getByRole('button', {
    name: /Running pace/i,
  })

  assert.match(distanceCard.textContent ?? '', /5 km/)
  assert.match(distanceCard.textContent ?? '', /12 Aug 2026/)
  assert.match(paceCard.textContent ?? '', /5:00 \/km/)
  assert.match(paceCard.textContent ?? '', /13 Aug 2026/)
})

test('settings can save user preference defaults', async () => {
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
      exercises: {
        pushUps: { total: 26, sets: [5, 6, 7, 8] },
        pullUps: { total: 10, sets: [10] },
      },
    },
  ]

  const { putRequests } = await renderApp(initialEntries)

  await user.click(screen.getByRole('button', { name: /Use dark theme/i }))
  await user.click(screen.getByRole('button', { name: /Open settings/i }))
  const settingsDialog = await screen.findByRole('dialog', { name: /Settings/i })

  assert.equal(within(settingsDialog).queryByLabelText(/Theme preference/i), null)
  await user.click(
    within(
      within(settingsDialog).getByLabelText(/Personal best preference/i),
    ).getByRole('button', { name: /Total/i }),
  )
  await user.click(
    within(
      within(settingsDialog).getByLabelText(/Chart range preference/i),
    ).getByRole('button', { name: /7/i }),
  )
  await user.click(
    within(
      within(settingsDialog).getByLabelText(/Chart grouping preference/i),
    ).getByRole('button', { name: /Week/i }),
  )
  await user.click(
    within(
      within(settingsDialog).getByLabelText(/Running trend preference/i),
    ).getByRole('button', { name: /1Y/i }),
  )
  await user.click(
    within(
      within(settingsDialog).getByLabelText(/Log rows preference/i),
    ).getByRole('button', { name: /Goals/i }),
  )
  const settingsLogFrom = within(settingsDialog).getByLabelText(/Log from/i)
  assert.equal(within(settingsDialog).queryByLabelText(/Log to/i), null)

  await user.clear(settingsLogFrom)
  await user.type(settingsLogFrom, '2026-08-13')
  await user.click(within(settingsDialog).getByRole('button', { name: /Save/i }))

  await waitFor(() => {
    assert.equal(document.documentElement.dataset.theme, 'dark')
    assert.equal(getEntryRows().length, 1)
  })

  assert.ok(screen.getByRole('heading', { name: /Last 7 Days/i }))
  assert.equal(
    within(screen.getByLabelText(/Running trend window/i))
      .getByRole('button', { name: /^1Y$/i })
      .getAttribute('aria-pressed'),
    'true',
  )
  assert.match(
    document.querySelector('.personal-bests-panel')?.textContent ?? '',
    /26/,
  )
  assert.deepEqual(
    JSON.parse(window.localStorage.getItem('training-log:user-preferences') ?? ''),
    {
      theme: 'dark',
      personalBestMode: 'total',
      personalBestVisibility: {},
      totalsVisibility: {},
      chartRange: 7,
      chartAggregation: 'week',
      runningTrendRange: 'year',
      showOnlyGoalRows: true,
      logStartDate: '2026-08-13',
    },
  )
  assert.deepEqual(putRequests.at(-1)?.body, {
    schemaVersion: 1,
    userPreferences: {
      theme: 'dark',
      personalBestMode: 'total',
      personalBestVisibility: {},
      totalsVisibility: {},
      chartRange: 7,
      chartAggregation: 'week',
      runningTrendRange: 'year',
      showOnlyGoalRows: true,
      logStartDate: '2026-08-13',
    },
    exerciseTypes: [
      {
        key: 'running',
        label: 'Running',
        kind: 'distanceTime',
        showTrend: true,
      },
      { key: 'pushUps', label: 'Push-ups', kind: 'sets', showTrend: false },
      { key: 'crunches', label: 'Crunches', kind: 'sets', showTrend: false },
      { key: 'pullUps', label: 'Pull-ups', kind: 'sets', showTrend: false },
    ],
    goalSettings: {
      exercises: {
        pushUps: 70,
        crunches: 71,
        pullUps: 10,
      },
      runBenchmark: {
        distanceKm: 3.2,
        distanceToleranceKm: 0.2,
        time: '14:42',
      },
    },
  })
})

test('header theme switch saves the theme preference', async () => {
  const user = userEvent.setup()
  const { putRequests } = await renderApp()

  await user.click(screen.getByRole('button', { name: /Use dark theme/i }))

  await waitFor(() => {
    assert.equal(document.documentElement.dataset.theme, 'dark')
  })
  assert.equal(window.localStorage.getItem('training-log:theme'), 'dark')
  assert.equal(
    JSON.parse(window.localStorage.getItem('training-log:user-preferences') ?? '')
      .theme,
    'dark',
  )
  assert.equal(
    (putRequests.at(-1)?.body as { userPreferences?: { theme?: string } })
      .userPreferences?.theme,
    'dark',
  )

  await user.click(screen.getByRole('button', { name: /Use light theme/i }))

  await waitFor(() => {
    assert.equal(document.documentElement.dataset.theme, 'light')
  })
})

test('settings can hide exercises from personal bests and totals', async () => {
  const user = userEvent.setup()
  await renderApp([
    {
      id: 'push-best',
      date: '2026-08-12',
      exercises: { pushUps: { total: 20, sets: [20] } },
    },
    {
      id: 'pull-best',
      date: '2026-08-13',
      exercises: { pullUps: { total: 10, sets: [10] } },
    },
  ])

  assert.match(
    document.querySelector('.personal-bests-panel')?.textContent ?? '',
    /Push-ups/,
  )

  await user.click(screen.getByRole('button', { name: /Open settings/i }))
  const settingsDialog = await screen.findByRole('dialog', { name: /Settings/i })

  await user.click(within(settingsDialog).getByRole('tab', { name: /Exercises/i }))
  await user.click(
    within(settingsDialog).getByLabelText(/Show Push-ups in personal bests/i),
  )
  await user.click(
    within(settingsDialog).getByLabelText(/Show Pull-ups in totals/i),
  )
  await user.click(within(settingsDialog).getByRole('button', { name: /Save/i }))

  await waitFor(() => {
    assert.doesNotMatch(
      document.querySelector('.personal-bests-panel')?.textContent ?? '',
      /Push-ups/,
    )
  })
  assert.match(
    document.querySelector('.personal-bests-panel')?.textContent ?? '',
    /Pull-ups/,
  )
  assert.match(document.querySelector('.totals-panel')?.textContent ?? '', /Push-ups/)
  assert.doesNotMatch(
    document.querySelector('.totals-panel')?.textContent ?? '',
    /Pull-ups/,
  )
  assert.equal(
    JSON.parse(window.localStorage.getItem('training-log:user-preferences') ?? '')
      .personalBestVisibility.pushUps,
    false,
  )
  assert.equal(
    JSON.parse(window.localStorage.getItem('training-log:user-preferences') ?? '')
      .totalsVisibility.pullUps,
    false,
  )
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

  await user.click(
    within(screen.getByLabelText(/Log row filter/i)).getByRole('button', {
      name: /^Goals$/i,
    }),
  )

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /13 Aug 2026/)

  await user.click(
    within(screen.getByLabelText(/Log row filter/i)).getByRole('button', {
      name: /^All$/i,
    }),
  )

  await waitFor(() => {
    assert.equal(getEntryRows().length, 2)
  })
})

test('goals filter only uses selected exercise when exercise is selected', async () => {
  const user = userEvent.setup()

  await renderApp([
    {
      id: 'pullup-goal',
      date: '2026-08-13',
      exercises: {
        pullUps: { total: 10, sets: [10] },
        pushUps: { total: 20, sets: [20] },
      },
    },
    {
      id: 'pushup-goal',
      date: '2026-08-12',
      exercises: {
        pullUps: { total: 4, sets: [4] },
        pushUps: { total: 70, sets: [70] },
      },
    },
  ])

  await user.click(
    within(screen.getByLabelText(/Log row filter/i)).getByRole('button', {
      name: /^Goals$/i,
    }),
  )

  await waitFor(() => {
    assert.equal(getEntryRows().length, 2)
  })

  await user.selectOptions(screen.getByLabelText(/Exercise filter/i), 'pullUps')

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /13 Aug 2026/)

  await user.selectOptions(screen.getByLabelText(/Exercise filter/i), 'pushUps')

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /12 Aug 2026/)
})

test('log goal settings shortcut opens settings to goals', async () => {
  const user = userEvent.setup()

  await renderApp()

  await user.click(screen.getByRole('button', { name: /Open goal settings/i }))
  const adminDialog = await screen.findByRole('dialog', { name: /Settings/i })

  assert.equal(
    within(adminDialog)
      .getByRole('tab', { name: /^Goals$/i })
      .getAttribute('aria-selected'),
    'true',
  )
  assert.ok(within(adminDialog).getByLabelText(/Pull-ups goal/i))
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

  const logStartDateInput =
    screen.getByLabelText<HTMLInputElement>(/Log start date/i)
  const logEndDateInput =
    screen.getByLabelText<HTMLInputElement>(/Log end date/i)

  fireEvent.change(logStartDateInput, { target: { value: '2026-08-10' } })
  fireEvent.change(logEndDateInput, { target: { value: '2026-08-15' } })

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /12 Aug 2026/)

  await user.click(screen.getByRole('button', { name: /Clear/i }))

  await waitFor(() => {
    assert.equal(getEntryRows().length, 3)
  })
  assert.equal(logStartDateInput.value, '2026-08-01')
  assert.equal(logEndDateInput.value, today())
  assert.equal(screen.queryByRole('button', { name: /Clear filters/i }), null)
})

test('log date filters default to first entry and today', async () => {
  await renderApp([
    {
      id: 'newer',
      date: '2026-08-13',
      notes: 'Newer',
    },
    {
      id: 'oldest',
      date: '2026-08-01',
      notes: 'Oldest',
    },
  ])

  await waitFor(() => {
    assert.equal(
      screen.getByLabelText<HTMLInputElement>(/Log start date/i).value,
      '2026-08-01',
    )
    assert.equal(
      screen.getByLabelText<HTMLInputElement>(/Log end date/i).value,
      today(),
    )
  })
  assert.equal(screen.queryByRole('button', { name: /Clear filters/i }), null)
})

test('log can search visible values and filter by exercise type', async () => {
  const user = userEvent.setup()
  await renderApp([
    {
      id: 'run',
      date: '2026-08-13',
      running: { distanceKm: 3, time: '15:00' },
      notes: 'Hill intervals',
    },
    {
      id: 'push',
      date: '2026-08-12',
      exercises: { pushUps: { total: 27, sets: [27] } },
      notes: 'Upper body',
    },
    {
      id: 'pull',
      date: '2026-08-11',
      exercises: { pullUps: { total: 6, sets: [6] } },
      notes: 'Grip work',
    },
  ])

  const logSearchInput = screen.getByLabelText(/Search log/i)

  await user.type(logSearchInput, 'hill')

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /Hill intervals/)

  await user.clear(logSearchInput)
  await user.type(logSearchInput, '13 Aug')

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /Hill intervals/)

  await user.clear(logSearchInput)
  await user.type(logSearchInput, '3 km')

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /Hill intervals/)

  await user.clear(logSearchInput)
  await user.type(logSearchInput, '5:00 /km')

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /Hill intervals/)

  await user.clear(logSearchInput)
  await user.type(logSearchInput, '27')

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /Upper body/)

  await user.clear(logSearchInput)
  await user.selectOptions(screen.getByLabelText(/Exercise filter/i), 'pushUps')

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /Upper body/)

  await user.type(logSearchInput, 'missing')
  await screen.findByText(/No entries match these log filters/i)

  await user.click(screen.getByRole('button', { name: /Clear filters/i }))

  await waitFor(() => {
    assert.equal(getEntryRows().length, 3)
  })
})

test('filtered running graph modal uses current log filters', async () => {
  const user = userEvent.setup()

  await renderApp([
    {
      id: 'filtered-run',
      date: '2026-08-13',
      running: { distanceKm: 3, time: '15:00' },
      notes: 'Hill intervals',
    },
    {
      id: 'filtered-run-two',
      date: '2026-08-14',
      running: { distanceKm: 2, time: '11:00' },
      notes: 'Hill repeats',
    },
    {
      id: 'other-run',
      date: '2026-08-12',
      running: { distanceKm: 4, time: '22:00' },
      notes: 'Easy run',
    },
  ])

  await user.type(screen.getByLabelText(/Search log/i), 'hill')
  await waitFor(() => {
    assert.equal(getEntryRows().length, 2)
  })

  await user.click(
    screen.getByRole('button', { name: /Open filtered running graph/i }),
  )
  const graphDialog = await screen.findByRole('dialog', {
    name: /Filtered Running Graph/i,
  })

  assert.match(graphDialog.textContent ?? '', /2 filtered log entries/)
  assert.ok(within(graphDialog).getByRole('img', { name: /Distance/i }))
  assert.ok(within(graphDialog).getByRole('img', { name: /Pace/i }))
  assert.match(graphDialog.textContent ?? '', /13\.08\.2026/)
  assert.equal(
    graphDialog.querySelectorAll('.running-trend-chart .chart-hit-area').length,
    4,
  )
})

test('admin can add, edit, and remove exercise fields', async () => {
  const user = userEvent.setup()
  await renderApp()

  await user.click(screen.getByRole('button', { name: /Open settings/i }))
  const adminDialog = await screen.findByRole('dialog', { name: /Settings/i })

  await user.click(within(adminDialog).getByRole('tab', { name: /Exercises/i }))
  assert.ok(within(adminDialog).getByDisplayValue('Running'))
  assert.match(adminDialog.textContent ?? '', /Distance \+ time/)
  await user.type(within(adminDialog).getByLabelText(/New exercise/i), 'Squats')
  await user.click(within(adminDialog).getByRole('button', { name: /^Add$/i }))

  const labelInputs = within(adminDialog).getAllByLabelText<HTMLInputElement>(
    /^Label$/i,
  )
  const pushUpsLabel = labelInputs.find((input) => input.value === 'Push-ups')
  assert.ok(pushUpsLabel)
  await user.clear(pushUpsLabel)
  await user.type(pushUpsLabel, 'Press-ups')
  const removeButtons = within(adminDialog)
    .getAllByRole<HTMLButtonElement>('button', { name: /Remove Crunches/i })
  await user.click(removeButtons[0])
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

test('admin can update an existing exercise type', async () => {
  const user = userEvent.setup()
  await renderApp()

  await user.click(screen.getByRole('button', { name: /Open settings/i }))
  const adminDialog = await screen.findByRole('dialog', { name: /Settings/i })

  await user.click(within(adminDialog).getByRole('tab', { name: /Exercises/i }))
  const runningLabel = within(adminDialog).getByDisplayValue('Running')
  const runningRow = runningLabel.closest('.admin-exercise-row')

  assert.ok(runningRow instanceof HTMLElement)
  assert.equal(
    within(runningRow).getByLabelText<HTMLSelectElement>(/^Type$/i).value,
    'distanceTime',
  )

  const pushUpsLabel = within(adminDialog).getByDisplayValue('Push-ups')
  const pushUpsRow = pushUpsLabel.closest('.admin-exercise-row')

  assert.ok(pushUpsRow instanceof HTMLElement)
  await user.selectOptions(
    within(pushUpsRow).getByLabelText(/^Type$/i),
    'weightedSets',
  )
  await user.click(within(adminDialog).getByRole('button', { name: /Save/i }))

  assert.match(
    window.localStorage.getItem('training-log:exercise-types') ?? '',
    /"pushUps","label":"Push-ups","kind":"weightedSets"/,
  )
})

test('checkbox exercises can be logged and only appear in totals', async () => {
  const user = userEvent.setup()
  const { putRequests } = await renderApp()

  await user.click(screen.getByRole('button', { name: /Open settings/i }))
  const adminDialog = await screen.findByRole('dialog', { name: /Settings/i })

  await user.click(within(adminDialog).getByRole('tab', { name: /Exercises/i }))
  const addExerciseArea = adminDialog.querySelector('.admin-add-exercise')
  assert.ok(addExerciseArea instanceof HTMLElement)
  await user.type(
    within(addExerciseArea).getByLabelText(/New exercise/i),
    'Krav Maga',
  )
  await user.selectOptions(
    within(addExerciseArea).getByLabelText<HTMLSelectElement>(/^Type$/i),
    'checkbox',
  )
  await user.click(within(adminDialog).getByRole('button', { name: /^Add$/i }))
  await user.click(within(adminDialog).getByRole('button', { name: /Save/i }))

  await waitFor(() => {
    assert.equal(screen.queryByRole('dialog', { name: /Settings/i }), null)
  })
  const entryForm = document.querySelector('.training-form')
  assert.ok(entryForm instanceof HTMLElement)
  const kravMagaInput = within(entryForm).getByLabelText<HTMLInputElement>(
    /Krav Maga/i,
  )
  assert.equal(kravMagaInput.type, 'checkbox')

  await user.click(kravMagaInput)
  await user.click(screen.getByRole('button', { name: /Add entry/i }))

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.deepEqual(
    (putRequests.at(-1)?.body as TrainingEntry[])[0].exercises?.kravMaga,
    { total: 1 },
  )
  const kravMagaCell = getEntryRows()[0].querySelector('.checkbox-exercise-cell')
  assert.ok(kravMagaCell)
  assert.ok(
    within(kravMagaCell as HTMLElement).getByRole('img', {
      name: /Krav Maga completed/i,
    }),
  )
  assert.doesNotMatch(kravMagaCell.textContent ?? '', /Yes/i)
  assert.match(
    document.querySelector('.totals-panel')?.textContent ?? '',
    /Krav Maga/,
  )
  assert.doesNotMatch(
    document.querySelector('.personal-bests-panel')?.textContent ?? '',
    /Krav Maga/,
  )
  assert.equal(
    within(document.querySelector('.summary-stats-card') as HTMLElement)
      .queryByRole('button', { name: /Krav Maga/i }),
    null,
  )
})

test('admin can reorder exercises with drag and drop', async () => {
  const user = userEvent.setup()
  await renderApp()

  await user.click(screen.getByRole('button', { name: /Open settings/i }))
  const adminDialog = await screen.findByRole('dialog', { name: /Settings/i })

  await user.click(within(adminDialog).getByRole('tab', { name: /Exercises/i }))

  const runningLabel = within(adminDialog).getByDisplayValue('Running')
  const runningRow = runningLabel.closest('.admin-exercise-row')
  const pullUpsHandle = within(adminDialog).getByLabelText(
    /Drag Pull-ups to reorder/i,
  )

  assert.ok(runningRow instanceof HTMLElement)

  const dataTransferStore = new Map<string, string>()
  const dataTransfer = {
    dropEffect: '',
    effectAllowed: '',
    getData: (type: string) => dataTransferStore.get(type) ?? '',
    setData: (type: string, value: string) => dataTransferStore.set(type, value),
  }

  fireEvent.dragStart(pullUpsHandle, { dataTransfer })
  fireEvent.dragOver(runningRow, { dataTransfer })
  fireEvent.drop(runningRow, { dataTransfer })
  await user.click(within(adminDialog).getByRole('button', { name: /Save/i }))

  const savedExerciseTypes = JSON.parse(
    window.localStorage.getItem('training-log:exercise-types') ?? '[]',
  ) as Array<{ key: string }>

  assert.equal(savedExerciseTypes[0]?.key, 'pullUps')
  assert.equal(savedExerciseTypes[1]?.key, 'running')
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

  await user.click(screen.getByRole('button', { name: /Open settings/i }))
  const adminDialog = await screen.findByRole('dialog', { name: /Settings/i })

  await user.click(within(adminDialog).getByRole('tab', { name: /Goals/i }))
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

  await user.click(screen.getByRole('button', { name: /Open settings/i }))
  const adminDialog = await screen.findByRole('dialog', { name: /Settings/i })

  await user.click(within(adminDialog).getByRole('tab', { name: /Goals/i }))
  const benchGoalInput = within(adminDialog).getByLabelText(/Bench Press goal/i)

  await user.clear(benchGoalInput)
  await user.type(benchGoalInput, '90')
  await user.click(within(adminDialog).getByRole('button', { name: /Save/i }))

  await waitFor(() => {
    assert.equal(getEntryRows().length, 1)
  })
  assert.match(getEntryRows()[0].textContent ?? '', /13 Aug 2026/)
})
