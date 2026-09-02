import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createAuthApi, type AuthAuditEvent } from '../authApi.js'
import { maxAuthRequestBodyBytes } from '../src/dataLimits.js'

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
  secure = false,
) => {
  const request = new EventEmitter() as IncomingMessage
  request.method = method
  request.url = url
  request.headers = headers
  Object.defineProperty(request, 'socket', {
    value: { encrypted: secure, remoteAddress: '127.0.0.1' },
  })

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

test('auth middleware rejects production authentication over HTTP', async () => {
  const auditEvents: AuthAuditEvent[] = []
  const response = createMockResponse()

  await createAuthApi({
    password: 'secret',
    requirePassword: true,
    requireHttps: true,
    auditLogger: (event) => auditEvents.push(event),
  })(
    createMockRequest(
      'POST',
      '/api/auth/login',
      JSON.stringify({ password: 'secret' }),
    ),
    response as unknown as ServerResponse,
    () => undefined,
  )

  assert.equal(response.statusCode, 426)
  assert.equal(response.headers.Upgrade, 'TLS/1.2, HTTP/1.1')
  assert.deepEqual(JSON.parse(response.body) as unknown, {
    error: 'HTTPS is required.',
  })
  assert.equal(auditEvents[0].outcome, 'insecure_transport')
})

test('auth middleware accepts direct HTTPS and always sets Secure cookies in production', async () => {
  const response = createMockResponse()

  await createAuthApi({
    password: 'secret',
    requirePassword: true,
    requireHttps: true,
    auditLogger: () => undefined,
  })(
    createMockRequest(
      'POST',
      '/api/auth/login',
      JSON.stringify({ password: 'secret' }),
      {},
      true,
    ),
    response as unknown as ServerResponse,
    () => undefined,
  )

  assert.equal(response.statusCode, 200)
  assert.match(String(response.headers['Set-Cookie']), /; Secure/)
})

test('auth middleware trusts forwarded HTTPS only from configured proxies', async () => {
  const login = async (trustProxy: boolean) => {
    const response = createMockResponse()

    await createAuthApi({
      password: 'secret',
      requirePassword: true,
      requireHttps: true,
      trustProxy,
      auditLogger: () => undefined,
    })(
      createMockRequest(
        'POST',
        '/api/auth/login',
        JSON.stringify({ password: 'secret' }),
        { 'x-forwarded-proto': 'https' },
      ),
      response as unknown as ServerResponse,
      () => undefined,
    )

    return response
  }

  assert.equal((await login(false)).statusCode, 426)
  assert.equal((await login(true)).statusCode, 200)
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

test('auth middleware rejects implicit local CORS origins in production', async () => {
  const response = createMockResponse()

  await createAuthApi({
    password: 'secret',
    requirePassword: true,
  })(
    createMockRequest('OPTIONS', '/api/entries', '', {
      origin: 'http://localhost:5173',
    }),
    response as unknown as ServerResponse,
    () => undefined,
  )

  assert.equal(response.statusCode, 403)
  assert.equal(response.headers['Access-Control-Allow-Origin'], undefined)
})

test('auth middleware requires explicit opt-in for cross-site cookies', async () => {
  process.env.TRAINING_LOG_PASSWORD = 'secret'
  const strictResponse = createMockResponse()

  await createAuthApi()(
    createMockRequest(
      'POST',
      '/api/auth/login',
      JSON.stringify({ password: 'secret' }),
      {
        origin: 'http://localhost:5173',
      },
    ),
    strictResponse as unknown as ServerResponse,
    () => undefined,
  )

  assert.equal(strictResponse.statusCode, 200)
  assert.match(String(strictResponse.headers['Set-Cookie']), /SameSite=Strict/)

  const crossSiteResponse = createMockResponse()
  await createAuthApi({ allowCrossSiteCookies: true })(
    createMockRequest(
      'POST',
      '/api/auth/login',
      JSON.stringify({ password: 'secret' }),
      { origin: 'http://localhost:5173' },
    ),
    crossSiteResponse as unknown as ServerResponse,
    () => undefined,
  )

  assert.match(String(crossSiteResponse.headers['Set-Cookie']), /SameSite=None/)
  assert.match(String(crossSiteResponse.headers['Set-Cookie']), /Secure/)
})

test('auth middleware allows explicitly configured production origins', async () => {
  const response = createMockResponse()

  await createAuthApi({
    password: 'secret',
    requirePassword: true,
    allowedOrigins: ['https://app.example.com'],
  })(
    createMockRequest('OPTIONS', '/api/entries', '', {
      origin: 'https://app.example.com',
      'access-control-request-headers':
        'content-type,x-training-log-csrf-token',
    }),
    response as unknown as ServerResponse,
    () => undefined,
  )

  assert.equal(response.statusCode, 204)
  assert.equal(
    response.headers['Access-Control-Allow-Origin'],
    'https://app.example.com',
  )
  assert.match(
    String(response.headers['Access-Control-Allow-Headers']),
    /X-Training-Log-CSRF-Token/,
  )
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

test('auth middleware requires the session CSRF token for mutations', async () => {
  const authApi = createAuthApi({
    password: 'secret',
    auditLogger: () => undefined,
  })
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
  const { csrfToken } = JSON.parse(loginResponse.body) as { csrfToken: string }

  for (const suppliedCsrfToken of ['', 'incorrect-token']) {
    let nextCalled = false
    const response = createMockResponse()

    await authApi(
      createMockRequest('PUT', '/api/entries', '[]', {
        cookie: sessionCookie,
        ...(suppliedCsrfToken
          ? { 'x-training-log-csrf-token': suppliedCsrfToken }
          : {}),
      }),
      response as unknown as ServerResponse,
      () => {
        nextCalled = true
      },
    )

    assert.equal(nextCalled, false)
    assert.equal(response.statusCode, 403)
    assert.deepEqual(JSON.parse(response.body) as unknown, {
      error: 'Invalid CSRF token.',
    })
  }

  let nextCalled = false
  await authApi(
    createMockRequest('DELETE', '/api/backups', '{}', {
      cookie: sessionCookie,
      'x-training-log-csrf-token': csrfToken,
    }),
    createMockResponse() as unknown as ServerResponse,
    () => {
      nextCalled = true
    },
  )

  assert.equal(nextCalled, true)
  assert.equal(csrfToken.length > 32, true)

  const rejectedLogoutResponse = createMockResponse()
  await authApi(
    createMockRequest('POST', '/api/auth/logout', '', {
      cookie: sessionCookie,
    }),
    rejectedLogoutResponse as unknown as ServerResponse,
    () => undefined,
  )
  assert.equal(rejectedLogoutResponse.statusCode, 403)

  const logoutResponse = createMockResponse()
  await authApi(
    createMockRequest('POST', '/api/auth/logout', '', {
      cookie: sessionCookie,
      'x-training-log-csrf-token': csrfToken,
    }),
    logoutResponse as unknown as ServerResponse,
    () => undefined,
  )
  assert.equal(logoutResponse.statusCode, 200)
})

test('auth session returns the CSRF token for an authenticated session', async () => {
  const authApi = createAuthApi({
    password: 'secret',
    auditLogger: () => undefined,
  })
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

  const loginSession = JSON.parse(loginResponse.body) as { csrfToken: string }
  const sessionResponse = createMockResponse()
  await authApi(
    createMockRequest('GET', '/api/auth/session', '', {
      cookie: String(loginResponse.headers['Set-Cookie']).split(';')[0],
    }),
    sessionResponse as unknown as ServerResponse,
    () => undefined,
  )

  assert.deepEqual(JSON.parse(sessionResponse.body) as unknown, {
    enabled: true,
    authenticated: true,
    csrfToken: loginSession.csrfToken,
  })
})

test('auth middleware expires sessions server-side with the cookie', async () => {
  let currentTime = Date.parse('2026-09-01T10:00:00.000Z')
  const authApi = createAuthApi({
    password: 'secret',
    sessionTtlMs: 1_000,
    now: () => currentTime,
    auditLogger: () => undefined,
  })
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
  assert.match(String(loginResponse.headers['Set-Cookie']), /Max-Age=1/)

  currentTime += 999
  let nextCalled = false
  await authApi(
    createMockRequest('GET', '/api/entries', '', { cookie: sessionCookie }),
    createMockResponse() as unknown as ServerResponse,
    () => {
      nextCalled = true
    },
  )
  assert.equal(nextCalled, true)

  currentTime += 1
  const sessionResponse = createMockResponse()
  await authApi(
    createMockRequest('GET', '/api/auth/session', '', {
      cookie: sessionCookie,
    }),
    sessionResponse as unknown as ServerResponse,
    () => undefined,
  )

  assert.deepEqual(JSON.parse(sessionResponse.body) as unknown, {
    enabled: true,
    authenticated: false,
  })

  const protectedResponse = createMockResponse()
  await authApi(
    createMockRequest('GET', '/api/entries', '', { cookie: sessionCookie }),
    protectedResponse as unknown as ServerResponse,
    () => undefined,
  )
  assert.equal(protectedResponse.statusCode, 401)
})

test('auth middleware evicts the oldest session when the store is full', async () => {
  const authApi = createAuthApi({
    password: 'secret',
    maxSessions: 2,
    auditLogger: () => undefined,
  })
  const sessionCookies: string[] = []

  for (let index = 0; index < 3; index += 1) {
    const response = createMockResponse()
    await authApi(
      createMockRequest(
        'POST',
        '/api/auth/login',
        JSON.stringify({ password: 'secret' }),
      ),
      response as unknown as ServerResponse,
      () => undefined,
    )
    sessionCookies.push(String(response.headers['Set-Cookie']).split(';')[0])
  }

  for (const [index, cookie] of sessionCookies.entries()) {
    let nextCalled = false
    const response = createMockResponse()
    await authApi(
      createMockRequest('GET', '/api/entries', '', { cookie }),
      response as unknown as ServerResponse,
      () => {
        nextCalled = true
      },
    )

    assert.equal(nextCalled, index > 0)
    assert.equal(response.statusCode, index === 0 ? 401 : 200)
  }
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

test('auth middleware bounds stored login-attempt clients', async () => {
  const authApi = createAuthApi({
    password: 'secret',
    trustProxy: true,
    loginAttemptLimit: 2,
    maxLoginAttemptClients: 2,
    auditLogger: () => undefined,
  })
  const login = async (password: string, clientIp: string) => {
    const response = createMockResponse()
    await authApi(
      createMockRequest(
        'POST',
        '/api/auth/login',
        JSON.stringify({ password }),
        { 'x-forwarded-for': clientIp },
      ),
      response as unknown as ServerResponse,
      () => undefined,
    )
    return response
  }

  assert.equal((await login('wrong', '203.0.113.1')).statusCode, 401)
  assert.equal((await login('wrong', '203.0.113.2')).statusCode, 401)
  assert.equal((await login('wrong', '203.0.113.3')).statusCode, 401)
  assert.equal((await login('wrong-again', '203.0.113.1')).statusCode, 401)
  assert.equal((await login('secret', '203.0.113.1')).statusCode, 200)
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

test('auth middleware rejects oversized login bodies', async () => {
  const response = createMockResponse()

  await createAuthApi({
    password: 'secret',
    auditLogger: () => undefined,
  })(
    createMockRequest(
      'POST',
      '/api/auth/login',
      'x'.repeat(maxAuthRequestBodyBytes + 1),
    ),
    response as unknown as ServerResponse,
    () => undefined,
  )

  assert.equal(response.statusCode, 413)
  assert.deepEqual(JSON.parse(response.body) as unknown, {
    error: 'Payload too large.',
  })
})
