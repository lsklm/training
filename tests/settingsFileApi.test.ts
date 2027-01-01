import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createSettingsFileApi } from '../settingsFileApi.js'
import { createTrainingSettingsFile } from '../src/settingsData.js'
import {
  maxExerciseTypes,
  maxSettingsFileBytes,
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
) => {
  const request = new EventEmitter() as IncomingMessage
  request.method = method
  request.headers = {}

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
  initialData?: unknown,
) => {
  const tempDir = await mkdtemp(join(tmpdir(), 'training-settings-api-'))
  const settingsFilePath = join(tempDir, 'settings.json')
  const response = createMockResponse()

  try {
    if (initialData !== undefined) {
      await writeFile(settingsFilePath, `${JSON.stringify(initialData, null, 2)}\n`)
    }

    await createSettingsFileApi(settingsFilePath)(
      createMockRequest(method, body),
      response as unknown as ServerResponse,
    )

    return {
      response,
      settingsFilePath,
      tempDir,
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

test('settings API returns 404 when no settings file exists', async () => {
  const apiCall = await callApi('GET')

  try {
    assert.equal(apiCall.response.statusCode, 404)
    assert.deepEqual(apiCall.json, { error: 'Settings file not found.' })
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('settings API writes validated settings to disk', async () => {
  const settingsFile = createTrainingSettingsFile({
    userPreferences: {
      theme: 'dark',
      personalBestMode: 'total',
      personalBestVisibility: { pushUps: false },
      totalsVisibility: { pullUps: false },
      logVisibility: { pullUps: false },
      chartRange: 7,
      chartAggregation: 'week',
      runningTrendRange: 'year',
      showOnlyGoalRows: true,
      logStartDate: '2026-08-01',
    },
  })
  const apiCall = await callApi('PUT', JSON.stringify(settingsFile))

  try {
    const savedSettings = JSON.parse(
      await readFile(apiCall.settingsFilePath, 'utf8'),
    ) as unknown

    assert.equal(apiCall.response.statusCode, 200)
    assert.deepEqual(savedSettings, apiCall.json)
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('settings API rejects invalid settings files', async () => {
  const apiCall = await callApi(
    'PUT',
    JSON.stringify({
      schemaVersion: 999,
      userPreferences: {},
      exerciseTypes: [],
      goalSettings: {},
    }),
  )

  try {
    assert.equal(apiCall.response.statusCode, 400)
    assert.deepEqual(apiCall.json, {
      error: 'Unsupported settings schema version. Expected 1.',
    })
  } finally {
    await cleanupApiCall(apiCall)
  }
})

test('settings API rejects oversized bodies and exercise collections', async () => {
  const oversizedBodyCall = await callApi(
    'PUT',
    'x'.repeat(maxSettingsFileBytes + 1),
  )

  try {
    assert.equal(oversizedBodyCall.response.statusCode, 413)
    assert.deepEqual(oversizedBodyCall.json, { error: 'Payload too large.' })
  } finally {
    await cleanupApiCall(oversizedBodyCall)
  }

  const settingsFile = createTrainingSettingsFile({
    exerciseTypes: Array.from({ length: maxExerciseTypes + 1 }, (_, index) => ({
      key: `exercise${index}`,
      label: `Exercise ${index}`,
      kind: 'sets',
    })),
  })
  const oversizedCollectionCall = await callApi(
    'PUT',
    JSON.stringify(settingsFile),
  )

  try {
    assert.equal(oversizedCollectionCall.response.statusCode, 400)
    assert.match(
      (oversizedCollectionCall.json as { error: string }).error,
      /cannot contain more than 100 exercise types/,
    )
  } finally {
    await cleanupApiCall(oversizedCollectionCall)
  }
})
