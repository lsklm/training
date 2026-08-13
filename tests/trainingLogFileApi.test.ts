import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createTrainingLogFileApi } from '../trainingLogFileApi.js'

type MockResponse = {
  statusCode: number
  headers: Record<string, string>
  body: string
  setHeader: (name: string, value: string) => void
  end: (body: string) => void
}

const createMockRequest = (method: string, body = '') => {
  const request = new EventEmitter() as IncomingMessage
  request.method = method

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

const callApi = async (method: string, body = '') => {
  const tempDir = await mkdtemp(join(tmpdir(), 'training-log-api-'))
  const dataFilePath = join(tempDir, 'training-log.json')
  const request = createMockRequest(method, body)
  const response = createMockResponse()

  try {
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
        running: { distanceKm: 4, time: '21:00' },
        exercises: { pushUps: 70, pullUps: 4 },
        notes: 'Morning\nEvening',
      },
    ]

    assert.equal(apiCall.response.statusCode, 200)
    assert.deepEqual(apiCall.json, expectedEntries)
    assert.deepEqual(savedEntries, expectedEntries)
  } finally {
    await cleanupApiCall(apiCall)
  }
})
