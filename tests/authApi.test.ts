import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createAuthApi } from '../authApi.js'

type MockResponse = {
  statusCode: number
  headers: Record<string, string | string[]>
  body: string
  setHeader: (name: string, value: string | string[]) => void
  end: (body: string) => void
}

const createMockRequest = (
  method: string,
  url: string,
  body = '',
  headers: IncomingMessage['headers'] = {},
) => {
  const request = new EventEmitter() as IncomingMessage
  request.method = method
  request.url = url
  request.headers = headers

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

test.afterEach(() => {
  delete process.env.TRAINING_LOG_PASSWORD
})

test('auth middleware lets API requests through when password is not configured', async () => {
  let nextCalled = false
  const response = createMockResponse()

  await createAuthApi()(
    createMockRequest('GET', '/api/entries'),
    response as unknown as ServerResponse,
    () => {
      nextCalled = true
    },
  )

  assert.equal(nextCalled, true)
  assert.equal(response.body, '')
})

test('auth middleware blocks direct data file requests', async () => {
  let nextCalled = false
  const response = createMockResponse()

  await createAuthApi()(
    createMockRequest('GET', '/data/training-log.json'),
    response as unknown as ServerResponse,
    () => {
      nextCalled = true
    },
  )

  assert.equal(nextCalled, false)
  assert.equal(response.statusCode, 404)
})

test('auth middleware blocks protected APIs when password is configured', async () => {
  process.env.TRAINING_LOG_PASSWORD = 'secret'
  let nextCalled = false
  const response = createMockResponse()

  await createAuthApi()(
    createMockRequest('GET', '/api/entries'),
    response as unknown as ServerResponse,
    () => {
      nextCalled = true
    },
  )

  assert.equal(nextCalled, false)
  assert.equal(response.statusCode, 401)
  assert.deepEqual(JSON.parse(response.body) as unknown, {
    error: 'Authentication required.',
  })
})

test('auth middleware accepts login and allows requests with the session cookie', async () => {
  process.env.TRAINING_LOG_PASSWORD = 'secret'
  const authApi = createAuthApi()
  const loginResponse = createMockResponse()

  await authApi(
    createMockRequest(
      'POST',
      '/api/auth/login',
      JSON.stringify({ password: 'secret' }),
    ),
    loginResponse as unknown as ServerResponse,
    () => undefined,
  )

  const sessionCookie = String(loginResponse.headers['Set-Cookie']).split(';')[0]
  let nextCalled = false

  await authApi(
    createMockRequest('GET', '/api/settings', '', {
      cookie: sessionCookie,
    }),
    createMockResponse() as unknown as ServerResponse,
    () => {
      nextCalled = true
    },
  )

  assert.equal(loginResponse.statusCode, 200)
  assert.equal(nextCalled, true)
})
