import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createAuthApi, type AuthAuditEvent } from '../authApi.js'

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

test('auth middleware fails closed when a production password is required but missing', async () => {
  const auditEvents: AuthAuditEvent[] = []
  const authApi = createAuthApi({
    requirePassword: true,
    auditLogger: (event) => auditEvents.push(event),
  })

  for (const [method, url] of [
    ['GET', '/api/auth/session'],
    ['POST', '/api/auth/login'],
    ['GET', '/api/entries'],
    ['GET', '/api/settings'],
    ['GET', '/api/backups'],
  ]) {
    let nextCalled = false
    const response = createMockResponse()

    await authApi(
      createMockRequest(method, url, method === 'POST' ? '{}' : ''),
      response as unknown as ServerResponse,
      () => {
        nextCalled = true
      },
    )

    assert.equal(nextCalled, false)
    assert.equal(response.statusCode, 503)
    assert.deepEqual(JSON.parse(response.body) as unknown, {
      error: 'Authentication is not configured.',
    })
  }

  assert.equal(auditEvents.length, 1)
  assert.equal(auditEvents[0].outcome, 'configuration_error')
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

test('auth middleware allows local CORS preflight requests', async () => {
  process.env.TRAINING_LOG_PASSWORD = 'secret'
  let nextCalled = false
  const response = createMockResponse()

  await createAuthApi()(
    createMockRequest('OPTIONS', '/api/entries', '', {
      origin: 'http://localhost:5173',
    }),
    response as unknown as ServerResponse,
    () => {
      nextCalled = true
    },
  )

  assert.equal(nextCalled, false)
  assert.equal(response.statusCode, 204)
  assert.equal(
    response.headers['Access-Control-Allow-Origin'],
    'http://localhost:5173',
  )
  assert.equal(response.headers['Access-Control-Allow-Credentials'], 'true')
})

test('auth middleware uses cross-site session cookies for local origins', async () => {
  process.env.TRAINING_LOG_PASSWORD = 'secret'
  const response = createMockResponse()

  await createAuthApi()(
    createMockRequest(
      'POST',
      '/api/auth/login',
      JSON.stringify({ password: 'secret' }),
      {
        origin: 'http://localhost:5173',
      },
    ),
    response as unknown as ServerResponse,
    () => undefined,
  )

  assert.equal(response.statusCode, 200)
  assert.match(String(response.headers['Set-Cookie']), /SameSite=None/)
  assert.match(String(response.headers['Set-Cookie']), /Secure/)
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

test('auth middleware rate limits failed logins by client and audits attempts', async () => {
  let currentTime = Date.parse('2026-09-01T10:00:00.000Z')
  const auditEvents: AuthAuditEvent[] = []
  const authApi = createAuthApi({
    password: 'secret',
    trustProxy: true,
    loginAttemptLimit: 2,
    loginAttemptWindowMs: 60_000,
    loginLockoutMs: 30_000,
    now: () => currentTime,
    auditLogger: (event) => auditEvents.push(event),
  })
  const login = async (password: string, clientIp = '203.0.113.10') => {
    const response = createMockResponse()

    await authApi(
      createMockRequest(
        'POST',
        '/api/auth/login',
        JSON.stringify({ password }),
        { 'x-forwarded-for': `${clientIp}, 192.0.2.1` },
      ),
      response as unknown as ServerResponse,
      () => undefined,
    )

    return response
  }

  assert.equal((await login('first-wrong-password')).statusCode, 401)
  assert.equal((await login('second-wrong-password')).statusCode, 401)

  const limitedResponse = await login('secret')
  assert.equal(limitedResponse.statusCode, 429)
  assert.equal(limitedResponse.headers['Retry-After'], '30')
  assert.equal((await login('secret', '203.0.113.11')).statusCode, 200)

  currentTime += 30_001
  assert.equal((await login('secret')).statusCode, 200)
  assert.deepEqual(
    auditEvents.map(({ outcome, clientIp }) => ({ outcome, clientIp })),
    [
      { outcome: 'failure', clientIp: '203.0.113.10' },
      { outcome: 'failure', clientIp: '203.0.113.10' },
      { outcome: 'rate_limited', clientIp: '203.0.113.10' },
      { outcome: 'success', clientIp: '203.0.113.11' },
      { outcome: 'success', clientIp: '203.0.113.10' },
    ],
  )
  assert.equal(JSON.stringify(auditEvents).includes('secret'), false)
  assert.equal(JSON.stringify(auditEvents).includes('wrong-password'), false)
})

test('auth middleware audits malformed login requests without counting them', async () => {
  const auditEvents: AuthAuditEvent[] = []
  const authApi = createAuthApi({
    password: 'secret',
    loginAttemptLimit: 1,
    auditLogger: (event) => auditEvents.push(event),
  })
  const invalidResponse = createMockResponse()

  await authApi(
    createMockRequest('POST', '/api/auth/login', '{'),
    invalidResponse as unknown as ServerResponse,
    () => undefined,
  )

  const validResponse = createMockResponse()
  await authApi(
    createMockRequest(
      'POST',
      '/api/auth/login',
      JSON.stringify({ password: 'secret' }),
    ),
    validResponse as unknown as ServerResponse,
    () => undefined,
  )

  assert.equal(invalidResponse.statusCode, 400)
  assert.equal(validResponse.statusCode, 200)
  assert.deepEqual(
    auditEvents.map((event) => event.outcome),
    ['invalid_request', 'success'],
  )
})
