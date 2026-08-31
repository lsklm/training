import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createHealthApi } from '../healthApi.js'

type MockResponse = {
  statusCode: number
  headers: Record<string, string>
  body: string
  setHeader: (name: string, value: string) => void
  end: (body?: string) => void
}

const createMockRequest = (method: string) => {
  const request = new EventEmitter() as IncomingMessage
  request.method = method
  request.headers = {}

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
    end(body = '') {
      response.body = body
    },
  }

  return response
}

const callHealthApi = async (method: string) => {
  const response = createMockResponse()

  await createHealthApi()(
    createMockRequest(method),
    response as unknown as ServerResponse,
  )

  return response
}

test('health API returns ok status', async () => {
  const response = await callHealthApi('GET')

  assert.equal(response.statusCode, 200)
  assert.equal(response.headers['Content-Type'], 'application/json')
  assert.deepEqual(JSON.parse(response.body) as unknown, { status: 'ok' })
})

test('health API supports head requests', async () => {
  const response = await callHealthApi('HEAD')

  assert.equal(response.statusCode, 200)
  assert.equal(response.headers['Content-Type'], 'application/json')
  assert.equal(response.body, '')
})

test('health API rejects unsupported methods', async () => {
  const response = await callHealthApi('POST')

  assert.equal(response.statusCode, 405)
  assert.deepEqual(JSON.parse(response.body) as unknown, {
    error: 'Method not allowed.',
  })
})
