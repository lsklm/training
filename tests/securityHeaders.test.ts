import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  createSecurityHeadersMiddleware,
  getAllowedHosts,
  validateProductionDeployment,
} from '../securityHeaders.js'

type MockResponse = {
  statusCode: number
  headers: Record<string, string | number | readonly string[]>
  body: string
  setHeader: (
    name: string,
    value: string | number | readonly string[],
  ) => void
  end: (body: string) => void
}

const createMockRequest = (
  headers: IncomingMessage['headers'] = {},
  secure = false,
  url = '/',
) => {
  const request = new EventEmitter() as IncomingMessage
  request.headers = headers
  request.url = url
  Object.defineProperty(request, 'socket', {
    value: { encrypted: secure },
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

test('security middleware adds browser protections to every response', () => {
  const response = createMockResponse()
  let nextCalled = false

  createSecurityHeadersMiddleware({ enableHsts: true })(
    createMockRequest({ host: 'training.kuvaja.ee' }, true, '/api/entries'),
    response as unknown as ServerResponse,
    () => {
      nextCalled = true
    },
  )

  assert.equal(nextCalled, true)
  const contentSecurityPolicy = String(
    response.headers['Content-Security-Policy'],
  )
  assert.match(contentSecurityPolicy, /default-src 'self'/)
  assert.match(contentSecurityPolicy, /script-src 'self'/)
  assert.match(contentSecurityPolicy, /frame-ancestors 'none'/)
  assert.doesNotMatch(contentSecurityPolicy, /script-src[^;]*unsafe-inline/)
  assert.equal(response.headers['X-Content-Type-Options'], 'nosniff')
  assert.equal(response.headers['Referrer-Policy'], 'no-referrer')
  assert.equal(response.headers['X-Frame-Options'], 'DENY')
  assert.equal(response.headers['Cache-Control'], 'no-store')
  assert.equal(
    response.headers['Strict-Transport-Security'],
    'max-age=31536000',
  )
})

test('HSTS is only sent when HTTPS is verified', () => {
  const untrustedProxyResponse = createMockResponse()
  createSecurityHeadersMiddleware({ enableHsts: true })(
    createMockRequest({ 'x-forwarded-proto': 'https' }),
    untrustedProxyResponse as unknown as ServerResponse,
    () => undefined,
  )
  assert.equal(
    untrustedProxyResponse.headers['Strict-Transport-Security'],
    undefined,
  )

  const trustedProxyResponse = createMockResponse()
  createSecurityHeadersMiddleware({
    enableHsts: true,
    trustProxy: true,
  })(
    createMockRequest({ 'x-forwarded-proto': 'https' }),
    trustedProxyResponse as unknown as ServerResponse,
    () => undefined,
  )
  assert.equal(
    trustedProxyResponse.headers['Strict-Transport-Security'],
    'max-age=31536000',
  )
})

test('security middleware rejects unexpected Host headers', () => {
  const middleware = createSecurityHeadersMiddleware({
    allowedHosts: ['training.kuvaja.ee'],
    enforceAllowedHosts: true,
  })
  const rejectedResponse = createMockResponse()
  let nextCalled = false

  middleware(
    createMockRequest({ host: 'attacker.example' }),
    rejectedResponse as unknown as ServerResponse,
    () => {
      nextCalled = true
    },
  )

  assert.equal(nextCalled, false)
  assert.equal(rejectedResponse.statusCode, 421)
  assert.equal(rejectedResponse.body, 'Host is not allowed.')
  assert.equal(rejectedResponse.headers['X-Content-Type-Options'], 'nosniff')

  const acceptedResponse = createMockResponse()
  middleware(
    createMockRequest({ host: 'TRAINING.KUVAJA.EE:443' }),
    acceptedResponse as unknown as ServerResponse,
    () => {
      nextCalled = true
    },
  )
  assert.equal(nextCalled, true)
})

test('production deployment requires proxy trust and a private bind', () => {
  assert.throws(
    () =>
      validateProductionDeployment({
        host: '127.0.0.1',
        trustProxy: false,
        allowPublicBind: false,
      }),
    /TRAINING_LOG_TRUST_PROXY=true/,
  )
  assert.throws(
    () =>
      validateProductionDeployment({
        host: '0.0.0.0',
        trustProxy: true,
        allowPublicBind: false,
      }),
    /Refusing public Node bind/,
  )
  assert.doesNotThrow(() =>
    validateProductionDeployment({
      host: 'localhost',
      trustProxy: true,
      allowPublicBind: false,
    }),
  )
  assert.doesNotThrow(() =>
    validateProductionDeployment({
      host: '0.0.0.0',
      trustProxy: true,
      allowPublicBind: true,
    }),
  )
})

test('allowed hosts include the production host and configured additions', () => {
  assert.deepEqual(
    getAllowedHosts({
      TRAINING_LOG_ALLOWED_HOSTS: 'logs.example.com, ADMIN.EXAMPLE.COM',
    }),
    ['training.kuvaja.ee', 'logs.example.com', 'admin.example.com'],
  )
})
