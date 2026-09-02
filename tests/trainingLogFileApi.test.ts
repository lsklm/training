import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  createTrainingLogBackupApi,
  createTrainingLogFileApi,
} from '../trainingLogFileApi.js'
import {
  maxBackupCommandBodyBytes,
  maxTrainingLogFileBytes,
} from '../src/dataLimits.js'

type MockResponse = {
  statusCode: number
  headers: Record<string, string>
  body: string
  setHeader: (name: string, value: string) => void
  end: (body: string) => void
}

const createMockRequest = (
  method: string,
  body = '',
  headers: IncomingMessage['headers'] = {},
  url = '/',
) => {
  const request = new EventEmitter() as IncomingMessage
  request.method = method
  request.headers = headers
  request.url = url

  queueMicrotask(() => {
    if (body) {
      request.emit('data', Buffer.from(body))
    }

    request.emit('end')
  })

  return request
}

const createMockResponse = () => {
  const response: MockResponse = {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(name, value) {
      response.headers[name] = value
    },
    end(body) {
      response.body = body
    },
  }

  return response
}

const callApi = async (
  method: string,
  body = '',
  options: {
    headers?: IncomingMessage['headers']
    initialData?: unknown
  } = {},
) => {
  const tempDir = await mkdtemp(join(tmpdir(), 'training-log-api-'))
  const dataFilePath = join(tempDir, 'training-log.json')
  const response = createMockResponse()

  try {
    if (options.initialData !== undefined) {
      await writeFile(dataFilePath, `${JSON.stringify(options.initialData, null, 2)}\n`)
    }

    const request = createMockRequest(method, body, options.headers)

    await createTrainingLogFileApi(dataFilePath)(
      request,
      response as unknown as ServerResponse,
    )

    return {
      dataFilePath,
      tempDir,
      response,
      json: response.body ? (JSON.parse(response.body) as unknown) : null,
    }
  } catch (error) {
    await rm(tempDir, { recursive: true, force: true })
    throw error
  }
}

const callBackupApi = async (
  method: string,
  body = '',
  options: {
    initialData?: unknown
    backups?: Record<string, unknown>
    url?: string
  } = {},
) => {
  const tempDir = await mkdtemp(join(tmpdir(), 'training-log-backup-api-'))
  const dataFilePath = join(tempDir, 'training-log.json')
  const response = createMockResponse()

  try {
    if (options.initialData !== undefined) {
      await writeFile(dataFilePath, `${JSON.stringify(options.initialData, null, 2)}\n`)
    }

    if (options.backups) {
      const backupDir = join(tempDir, 'backups')
      await mkdir(backupDir, { recursive: true })
      await Promise.all(
        Object.entries(options.backups).map(([fileName, content]) =>
          writeFile(join(backupDir, fileName), `${JSON.stringify(content, null, 2)}\n`),
        ),
      )
    }

    const request = createMockRequest(method, body, {}, options.url)

    await createTrainingLogBackupApi(dataFilePath)(
      request,
      response as unknown as ServerResponse,
    )

    return {
      dataFilePath,
      tempDir,
      response,
      json: response.body ? (JSON.parse(response.body) as unknown) : null,
    }
  } catch (error) {
    await rm(tempDir, { recursive: true, force: true })
    throw error
  }
}

const cleanupApiCall = async (apiCall: Awaited<ReturnType<typeof callApi>>) => {
  await rm(apiCall.tempDir, { recursive: true, force: true })
}

test('API middleware rejects invalid JSON', async () => {
  const apiCall = await callApi('PUT', '{not valid json')

  try {
    assert.equal(apiCall.response.statusCode, 400)
    assert.deepEqual(apiCall.json, { error: 'Invalid JSON.' })
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('API middleware rejects oversized request bodies', async () => {
  const apiCall = await callApi(
    'PUT',
    'x'.repeat(maxTrainingLogFileBytes + 1),
  )

  try {
    assert.equal(apiCall.response.statusCode, 413)
    assert.deepEqual(apiCall.json, { error: 'Payload too large.' })
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('API middleware rejects invalid entry shapes', async () => {
  const apiCall = await callApi(
    'PUT',
    JSON.stringify([
      {
        id: 'entry-1',
        date: '2026-08-12',
        running: { distanceKm: -1, time: '15:00' },
      },
    ]),
  )

  try {
    assert.equal(apiCall.response.statusCode, 400)
    assert.match(
      (apiCall.json as { error: string }).error,
      /Entry 1 running distance must be a positive number/,
    )
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('API middleware writes normalized summarized entries', async () => {
  const apiCall = await callApi(
    'PUT',
    JSON.stringify([
      {
        id: 'morning',
        date: '2026-08-12',
        running: { distanceKm: 2.8, time: '15:00' },
        exercises: { pushUps: 40 },
        notes: ' Morning ',
      },
      {
        id: 'evening',
        date: '2026-08-12',
        running: { distanceKm: 1.2, time: '6:00' },
        exercises: { pushUps: 30, pullUps: 4 },
        notes: 'Evening',
      },
    ]),
  )

  try {
    const savedEntries = JSON.parse(
      await readFile(apiCall.dataFilePath, 'utf8'),
    ) as unknown
    const expectedEntries = [
      {
        id: 'morning',
        date: '2026-08-12',
        exercises: {
          running: {
            distanceKm: 4,
            time: '21:00',
            sets: [
              { distanceKm: 2.8, time: '15:00' },
              { distanceKm: 1.2, time: '6:00' },
            ],
          },
          pushUps: { total: 70, sets: [40, 30] },
          pullUps: { total: 4 },
        },
        notes: 'Morning\nEvening',
      },
    ]

    assert.equal(apiCall.response.statusCode, 200)
    assert.deepEqual(apiCall.json, expectedEntries)
    assert.deepEqual(savedEntries, {
      schemaVersion: 3,
      entries: expectedEntries,
    })
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('API middleware writes data atomically through a temporary file', async () => {
  const nextEntries = [
    {
      id: 'entry-1',
      date: '2026-08-12',
      exercises: { running: { distanceKm: 2.8, time: '15:00' } },
    },
  ]
  const apiCall = await callApi('PUT', JSON.stringify(nextEntries))

  try {
    const tempDirFiles = await readdir(apiCall.tempDir)
    const savedEntries = JSON.parse(
      await readFile(apiCall.dataFilePath, 'utf8'),
    ) as unknown

    assert.equal(apiCall.response.statusCode, 200)
    assert.deepEqual(savedEntries, {
      schemaVersion: 3,
      entries: nextEntries,
    })
    assert.deepEqual(tempDirFiles, ['training-log.json'])
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('API middleware accepts versioned training log file writes', async () => {
  const apiCall = await callApi(
    'PUT',
    JSON.stringify({
      schemaVersion: 3,
      entries: [
        {
          id: 'entry-1',
          date: '2026-08-12',
          notes: ' Saved ',
        },
      ],
    }),
  )

  try {
    const savedLogFile = JSON.parse(
      await readFile(apiCall.dataFilePath, 'utf8'),
    ) as unknown
    const expectedEntries = [
      {
        id: 'entry-1',
        date: '2026-08-12',
        notes: 'Saved',
      },
    ]

    assert.equal(apiCall.response.statusCode, 200)
    assert.deepEqual(apiCall.json, expectedEntries)
    assert.deepEqual(savedLogFile, {
      schemaVersion: 3,
      entries: expectedEntries,
    })
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('API middleware rejects unsupported training log schema versions', async () => {
  const apiCall = await callApi(
    'PUT',
    JSON.stringify({
      schemaVersion: 999,
      entries: [],
    }),
  )

  try {
    assert.equal(apiCall.response.statusCode, 400)
    assert.deepEqual(apiCall.json, {
      error: 'Unsupported training log schema version. Expected 3.',
    })
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('API middleware creates timestamped backup before backup-enabled writes', async () => {
  const existingEntries = [
    {
      id: 'existing',
      date: '2026-08-11',
      exercises: { pushUps: 20 },
    },
  ]
  const nextEntries = [
    {
      id: 'next',
      date: '2026-08-12',
      exercises: { running: { distanceKm: 2.8, time: '15:00' } },
    },
  ]
  const apiCall = await callApi('PUT', JSON.stringify(nextEntries), {
    headers: { 'x-training-log-backup-reason': 'import' },
    initialData: existingEntries,
  })

  try {
    const backupFiles = await readdir(join(apiCall.tempDir, 'backups'))
    const backupContent = JSON.parse(
      await readFile(join(apiCall.tempDir, 'backups', backupFiles[0]), 'utf8'),
    ) as unknown
    const savedEntries = JSON.parse(
      await readFile(apiCall.dataFilePath, 'utf8'),
    ) as unknown

    assert.equal(apiCall.response.statusCode, 200)
    assert.equal(backupFiles.length, 1)
    assert.match(
      backupFiles[0],
      /^training-log-\d{17}-import\.json$/,
    )
    assert.deepEqual(backupContent, existingEntries)
    assert.deepEqual(savedEntries, {
      schemaVersion: 3,
      entries: nextEntries,
    })
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('backup API lists timestamped backups newest first', async () => {
  const apiCall = await callBackupApi('GET', '', {
    backups: {
      'training-log-20260825090000000-import.json': [
        { id: 'older', date: '2026-08-25' },
      ],
      'training-log-20260826090000000-clear.json': [
        { id: 'newer', date: '2026-08-26' },
      ],
      'notes.txt': [],
    },
  })

  try {
    assert.equal(apiCall.response.statusCode, 200)
    assert.deepEqual(
      (apiCall.json as Array<{ fileName: string; reason: string }>).map(
        (backup) => ({
          fileName: backup.fileName,
          reason: backup.reason,
        }),
      ),
      [
        {
          fileName: 'training-log-20260826090000000-clear.json',
          reason: 'clear',
        },
        {
          fileName: 'training-log-20260825090000000-import.json',
          reason: 'import',
        },
      ],
    )
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('backup API downloads a selected backup', async () => {
  const backupContent = {
    schemaVersion: 3,
    entries: [{ id: 'downloaded', date: '2026-08-25' }],
  }
  const apiCall = await callBackupApi('GET', '', {
    url: '/?fileName=training-log-20260825090000000-manual.json',
    backups: {
      'training-log-20260825090000000-manual.json': backupContent,
    },
  })

  try {
    assert.equal(apiCall.response.statusCode, 200)
    assert.equal(apiCall.response.headers['Content-Type'], 'application/json')
    assert.equal(
      apiCall.response.headers['Content-Disposition'],
      'attachment; filename="training-log-20260825090000000-manual.json"',
    )
    assert.deepEqual(JSON.parse(apiCall.response.body) as unknown, backupContent)
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('backup API rejects oversized command bodies and stored backups', async () => {
  const commandCall = await callBackupApi(
    'DELETE',
    'x'.repeat(maxBackupCommandBodyBytes + 1),
  )

  try {
    assert.equal(commandCall.response.statusCode, 413)
    assert.deepEqual(commandCall.json, { error: 'Payload too large.' })
  } finally {
    await cleanupApiCall(commandCall)
  }

  const backupFileName = 'training-log-20260825090000000-manual.json'
  const downloadCall = await callBackupApi('GET', '', {
    url: `/?fileName=${backupFileName}`,
    backups: {
      [backupFileName]: 'x'.repeat(maxTrainingLogFileBytes),
    },
  })

  try {
    assert.equal(downloadCall.response.statusCode, 413)
    assert.deepEqual(downloadCall.json, { error: 'Payload too large.' })
  } finally {
    await cleanupApiCall(downloadCall)
  }
})

test('backup API creates a manual backup', async () => {
  const currentEntries = [
    {
      id: 'current',
      date: '2026-08-26',
      exercises: { pushUps: 20 },
    },
  ]
  const apiCall = await callBackupApi('POST', JSON.stringify({}), {
    initialData: currentEntries,
  })

  try {
    const backupFiles = await readdir(join(apiCall.tempDir, 'backups'))
    const backupContent = JSON.parse(
      await readFile(join(apiCall.tempDir, 'backups', backupFiles[0]), 'utf8'),
    ) as unknown

    assert.equal(apiCall.response.statusCode, 201)
    assert.equal(backupFiles.length, 1)
    assert.match(backupFiles[0], /^training-log-\d{17}-manual\.json$/)
    assert.deepEqual(backupContent, currentEntries)
    assert.deepEqual(
      (apiCall.json as Array<{ fileName: string; reason: string }>).map(
        (backup) => ({
          fileName: backup.fileName,
          reason: backup.reason,
        }),
      ),
      [
        {
          fileName: backupFiles[0],
          reason: 'manual',
        },
      ],
    )
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('backup API deletes a selected backup', async () => {
  const apiCall = await callBackupApi(
    'DELETE',
    JSON.stringify({
      fileName: 'training-log-20260825090000000-manual.json',
    }),
    {
      backups: {
        'training-log-20260825090000000-manual.json': [
          { id: 'deleted', date: '2026-08-25' },
        ],
        'training-log-20260826090000000-import.json': [
          { id: 'kept', date: '2026-08-26' },
        ],
      },
    },
  )

  try {
    const backupFiles = await readdir(join(apiCall.tempDir, 'backups'))

    assert.equal(apiCall.response.statusCode, 200)
    assert.deepEqual(backupFiles, [
      'training-log-20260826090000000-import.json',
    ])
    assert.deepEqual(
      (apiCall.json as Array<{ fileName: string; reason: string }>).map(
        (backup) => ({
          fileName: backup.fileName,
          reason: backup.reason,
        }),
      ),
      [
        {
          fileName: 'training-log-20260826090000000-import.json',
          reason: 'import',
        },
      ],
    )
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('backup API restores a backup and protects current data first', async () => {
  const currentEntries = [
    {
      id: 'current',
      date: '2026-08-26',
      exercises: { pushUps: 20 },
    },
  ]
  const restoredEntries = [
    {
      id: 'restored',
      date: '2026-08-25',
      exercises: { pullUps: 5 },
    },
  ]
  const apiCall = await callBackupApi(
    'POST',
    JSON.stringify({
      fileName: 'training-log-20260825090000000-import.json',
    }),
    {
      initialData: currentEntries,
      backups: {
        'training-log-20260825090000000-import.json': restoredEntries,
      },
    },
  )

  try {
    const backupFiles = await readdir(join(apiCall.tempDir, 'backups'))
    const restoreBackupFile = backupFiles.find((fileName) =>
      /-restore\.json$/.test(fileName),
    )
    const savedLog = JSON.parse(await readFile(apiCall.dataFilePath, 'utf8')) as unknown

    assert.equal(apiCall.response.statusCode, 200)
    assert.deepEqual(apiCall.json, [
      {
        id: 'restored',
        date: '2026-08-25',
        exercises: { pullUps: { total: 5 } },
      },
    ])
    assert.ok(restoreBackupFile)
    assert.deepEqual(
      JSON.parse(
        await readFile(join(apiCall.tempDir, 'backups', restoreBackupFile), 'utf8'),
      ) as unknown,
      currentEntries,
    )
    assert.deepEqual(savedLog, {
      schemaVersion: 3,
      entries: [
        {
          id: 'restored',
          date: '2026-08-25',
          exercises: { pullUps: { total: 5 } },
        },
      ],
    })
  } finally {
    await cleanupApiCall(apiCall)
  }
})
