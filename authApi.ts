import { timingSafeEqual, randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { maxAuthRequestBodyBytes } from './src/dataLimits.js'
import {
  PayloadTooLargeError,
  readLimitedRequestBody,
} from './requestBody.js'

const authCookieName = 'training_log_session'
const csrfHeaderName = 'x-training-log-csrf-token'

const defaultLoginAttemptLimit = 5
const defaultLoginAttemptWindowMs = 15 * 60 * 1000
const defaultLoginLockoutMs = 15 * 60 * 1000
const defaultSessionTtlMs = 30 * 24 * 60 * 60 * 1000
const defaultMaxSessions = 100
const defaultMaxLoginAttemptClients = 1_000
const loginAttemptCleanupInterval = 100

type AuthAuditOutcome =
  | 'configuration_error'
  | 'failure'
  | 'insecure_transport'
  | 'invalid_request'
  | 'rate_limited'
  | 'success'

export type AuthAuditEvent = {
  event: 'auth.login'
  timestamp: string
  outcome: AuthAuditOutcome
  clientIp: string
  lockedUntil?: string
}

type AuthConfig = {
  password?: string
  secureCookie?: boolean
  allowedOrigins?: string[]
  allowLocalOrigins?: boolean
  allowCrossSiteCookies?: boolean
  requirePassword?: boolean
  requireHttps?: boolean
  trustProxy?: boolean
  loginAttemptLimit?: number
  loginAttemptWindowMs?: number
  loginLockoutMs?: number
  sessionTtlMs?: number
  maxSessions?: number
  maxLoginAttemptClients?: number
  now?: () => number
  auditLogger?: (event: AuthAuditEvent) => void
}

type SessionState = {
  csrfToken: string
  expiresAt: number
}

type LoginAttemptState = {
  failedAt: number[]
  lockedUntil: number
}

const sendJson = (
  response: ServerResponse,
  statusCode: number,
  payload: unknown,
) => {
  response.statusCode = statusCode
  response.setHeader('Content-Type', 'application/json')
  response.end(JSON.stringify(payload))
}

const getConfiguredPassword = (config: AuthConfig) =>
  config.password ?? process.env.TRAINING_LOG_PASSWORD ?? ''

const isAuthEnabled = (config: AuthConfig) =>
  getConfiguredPassword(config).length > 0

const isPasswordRequired = (config: AuthConfig) =>
  config.requirePassword ?? process.env.NODE_ENV === 'production'

const isAuthMisconfigured = (config: AuthConfig) =>
  isPasswordRequired(config) && !isAuthEnabled(config)

const isHttpsRequired = (config: AuthConfig) =>
  config.requireHttps ?? isPasswordRequired(config)

const isSecureRequest = (request: IncomingMessage, config: AuthConfig) => {
  if ((request.socket as { encrypted?: boolean }).encrypted === true) {
    return true
  }

  if (!config.trustProxy) {
    return false
  }

  const forwardedProto = request.headers['x-forwarded-proto']
  const forwardedValue = Array.isArray(forwardedProto)
    ? forwardedProto[0]
    : forwardedProto

  return forwardedValue?.split(',')[0]?.trim().toLowerCase() === 'https'
}

const parseCookies = (request: IncomingMessage) => {
  const cookieHeader = request.headers.cookie ?? ''

  return Object.fromEntries(
    cookieHeader.split(';').flatMap((cookie) => {
      const separatorIndex = cookie.indexOf('=')

      if (separatorIndex === -1) {
        return []
      }

      return [
        [
          cookie.slice(0, separatorIndex).trim(),
          decodeURIComponent(cookie.slice(separatorIndex + 1).trim()),
        ],
      ]
    }),
  )
}

const isPasswordMatch = (password: string, config: AuthConfig) => {
  const configuredPassword = getConfiguredPassword(config)
  const passwordBuffer = Buffer.from(password)
  const configuredPasswordBuffer = Buffer.from(configuredPassword)

  return (
    passwordBuffer.length === configuredPasswordBuffer.length &&
    timingSafeEqual(passwordBuffer, configuredPasswordBuffer)
  )
}

const isSecretMatch = (value: string, expectedValue: string) => {
  const valueBuffer = Buffer.from(value)
  const expectedValueBuffer = Buffer.from(expectedValue)

  return (
    valueBuffer.length === expectedValueBuffer.length &&
    timingSafeEqual(valueBuffer, expectedValueBuffer)
  )
}

const getSessionToken = (request: IncomingMessage) =>
  parseCookies(request)[authCookieName] ?? ''

const getCsrfToken = (request: IncomingMessage) => {
  const header = request.headers[csrfHeaderName]
  return Array.isArray(header) ? header[0] ?? '' : header ?? ''
}

const requiresCsrfProtection = (request: IncomingMessage) =>
  request.method === 'POST' ||
  request.method === 'PUT' ||
  request.method === 'DELETE'

const getClientIp = (request: IncomingMessage, config: AuthConfig) => {
  if (config.trustProxy) {
    const forwardedFor = request.headers['x-forwarded-for']
    const forwardedValue = Array.isArray(forwardedFor)
      ? forwardedFor[0]
      : forwardedFor
    const forwardedIp = forwardedValue?.split(',')[0]?.trim()

    if (forwardedIp) {
      return forwardedIp
    }
  }

  return request.socket?.remoteAddress ?? 'unknown'
}

const defaultAuditLogger = (event: AuthAuditEvent) => {
  console.info(JSON.stringify(event))
}

const defaultAllowedOriginPattern =
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/

const getAllowedOrigins = (config: AuthConfig) => [
  ...(config.allowedOrigins ?? []),
  ...(process.env.TRAINING_LOG_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
]

const isCorsOriginAllowed = (origin: string, config: AuthConfig) =>
  ((config.allowLocalOrigins ?? !isPasswordRequired(config)) &&
    defaultAllowedOriginPattern.test(origin)) ||
  getAllowedOrigins(config).includes(origin)

const applyCorsHeaders = (
  request: IncomingMessage,
  response: ServerResponse,
  config: AuthConfig,
) => {
  const origin = request.headers.origin

  if (typeof origin !== 'string') {
    return false
  }

  response.setHeader('Vary', 'Origin')

  if (!isCorsOriginAllowed(origin, config)) {
    return false
  }

  response.setHeader('Access-Control-Allow-Origin', origin)
  response.setHeader('Access-Control-Allow-Credentials', 'true')
  response.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, X-Training-Log-Backup-Reason, X-Training-Log-CSRF-Token',
  )
  response.setHeader(
    'Access-Control-Allow-Methods',
    'GET, HEAD, POST, PUT, DELETE, OPTIONS',
  )
  return true
}

const shouldUseCrossSiteCookie = (
  request: IncomingMessage,
  config: AuthConfig,
) => {
  const origin = request.headers.origin

  return (
    config.allowCrossSiteCookies === true &&
    typeof origin === 'string' &&
    isCorsOriginAllowed(origin, config)
  )
}

const getSessionMaxAgeSeconds = (config: AuthConfig) =>
  Math.max(
    1,
    Math.floor((config.sessionTtlMs ?? defaultSessionTtlMs) / 1000),
  )

const getCookieFlags = (config: AuthConfig, request: IncomingMessage) =>
  [
    'HttpOnly',
    'Path=/',
    shouldUseCrossSiteCookie(request, config) ? 'SameSite=None' : 'SameSite=Strict',
    `Max-Age=${getSessionMaxAgeSeconds(config)}`,
    shouldUseCrossSiteCookie(request, config) ||
    isHttpsRequired(config) ||
    config.secureCookie ||
    process.env.TRAINING_LOG_SECURE_COOKIE === 'true'
      ? 'Secure'
      : '',
  ]
    .filter(Boolean)
    .join('; ')

const getClearAuthCookie = (request: IncomingMessage, config: AuthConfig) =>
  [
    `${authCookieName}=`,
    'HttpOnly',
    'Path=/',
    shouldUseCrossSiteCookie(request, config)
      ? 'SameSite=None'
      : 'SameSite=Strict',
    'Max-Age=0',
    shouldUseCrossSiteCookie(request, config) ||
    isHttpsRequired(config) ||
    config.secureCookie ||
    process.env.TRAINING_LOG_SECURE_COOKIE === 'true'
      ? 'Secure'
      : '',
  ]
    .filter(Boolean)
    .join('; ')

export const createAuthApi =
  (config: AuthConfig = {}) => {
    const sessions = new Map<string, SessionState>()
    const loginAttempts = new Map<string, LoginAttemptState>()
    const now = config.now ?? Date.now
    const attemptLimit = config.loginAttemptLimit ?? defaultLoginAttemptLimit
    const attemptWindowMs =
      config.loginAttemptWindowMs ?? defaultLoginAttemptWindowMs
    const lockoutMs = config.loginLockoutMs ?? defaultLoginLockoutMs
    const sessionTtlMs = getSessionMaxAgeSeconds(config) * 1000
    const maxSessions = Math.max(1, config.maxSessions ?? defaultMaxSessions)
    const maxLoginAttemptClients = Math.max(
      1,
      config.maxLoginAttemptClients ?? defaultMaxLoginAttemptClients,
    )
    const auditLogger = config.auditLogger ?? defaultAuditLogger
    let loginRequestCount = 0

    const pruneExpiredSessions = (timestamp: number) => {
      for (const [token, session] of sessions) {
        if (session.expiresAt <= timestamp) {
          sessions.delete(token)
        }
      }
    }

    const getActiveSession = (
      request: IncomingMessage,
      timestamp: number,
    ) => {
      const token = getSessionToken(request)
      const session = sessions.get(token)

      if (session && session.expiresAt <= timestamp) {
        sessions.delete(token)
        return undefined
      }

      return session
    }

    const isAuthenticated = (
      request: IncomingMessage,
      timestamp: number,
    ) =>
      !isAuthMisconfigured(config) &&
      (!isAuthEnabled(config) || Boolean(getActiveSession(request, timestamp)))

    const hasValidCsrfToken = (
      request: IncomingMessage,
      timestamp: number,
    ) => {
      const session = getActiveSession(request, timestamp)

      return Boolean(
        session && isSecretMatch(getCsrfToken(request), session.csrfToken),
      )
    }

    const addSession = (token: string, csrfToken: string, timestamp: number) => {
      pruneExpiredSessions(timestamp)

      while (sessions.size >= maxSessions) {
        const oldestToken = sessions.keys().next().value

        if (typeof oldestToken !== 'string') {
          break
        }

        sessions.delete(oldestToken)
      }

      sessions.set(token, {
        csrfToken,
        expiresAt: timestamp + sessionTtlMs,
      })
    }

    const pruneExpiredLoginAttempts = (timestamp: number) => {
      for (const [clientIp, state] of loginAttempts) {
        state.failedAt = state.failedAt.filter(
          (failedAt) => failedAt > timestamp - attemptWindowMs,
        )

        if (state.lockedUntil <= timestamp) {
          state.lockedUntil = 0
        }

        if (state.failedAt.length === 0 && state.lockedUntil === 0) {
          loginAttempts.delete(clientIp)
        }
      }
    }

    const auditLogin = (
      request: IncomingMessage,
      outcome: AuthAuditOutcome,
      lockedUntil?: number,
    ) => {
      const timestamp = now()
      auditLogger({
        event: 'auth.login',
        timestamp: new Date(timestamp).toISOString(),
        outcome,
        clientIp: getClientIp(request, config),
        ...(lockedUntil
          ? { lockedUntil: new Date(lockedUntil).toISOString() }
          : {}),
      })
    }

    const getActiveLockout = (clientIp: string, timestamp: number) => {
      const state = loginAttempts.get(clientIp)

      if (!state) {
        return 0
      }

      if (state.lockedUntil > timestamp) {
        return state.lockedUntil
      }

      state.failedAt = state.failedAt.filter(
        (failedAt) => failedAt > timestamp - attemptWindowMs,
      )
      state.lockedUntil = 0

      if (state.failedAt.length === 0) {
        loginAttempts.delete(clientIp)
      }

      return 0
    }

    const recordFailedLogin = (clientIp: string, timestamp: number) => {
      let state = loginAttempts.get(clientIp)

      if (!state) {
        pruneExpiredLoginAttempts(timestamp)

        while (loginAttempts.size >= maxLoginAttemptClients) {
          const oldestClientIp = loginAttempts.keys().next().value

          if (typeof oldestClientIp !== 'string') {
            break
          }

          loginAttempts.delete(oldestClientIp)
        }

        state = {
          failedAt: [],
          lockedUntil: 0,
        }
      }

      state.failedAt = state.failedAt.filter(
        (failedAt) => failedAt > timestamp - attemptWindowMs,
      )
      state.failedAt.push(timestamp)

      if (state.failedAt.length >= attemptLimit) {
        state.lockedUntil = timestamp + lockoutMs
      }

      loginAttempts.set(clientIp, state)
      return state.lockedUntil
    }

    const sendRateLimitResponse = (
      response: ServerResponse,
      timestamp: number,
      lockedUntil: number,
    ) => {
      response.setHeader(
        'Retry-After',
        Math.max(1, Math.ceil((lockedUntil - timestamp) / 1000)).toString(),
      )
      sendJson(response, 429, { error: 'Too many login attempts.' })
    }

    return async (
      request: IncomingMessage,
      response: ServerResponse,
      next: () => void,
    ) => {
      const requestUrl = request.url ?? ''
      const corsOriginAllowed = applyCorsHeaders(request, response, config)

      if (requestUrl.startsWith('/api/') && request.method === 'OPTIONS') {
        if (typeof request.headers.origin === 'string' && !corsOriginAllowed) {
          sendJson(response, 403, { error: 'Origin is not allowed.' })
          return
        }

        response.statusCode = 204
        response.end()
        return
      }

      if (requestUrl.startsWith('/data/')) {
        sendJson(response, 404, { error: 'Not found.' })
        return
      }

      if (
        requestUrl.startsWith('/api/') &&
        isAuthEnabled(config) &&
        isHttpsRequired(config) &&
        !isSecureRequest(request, config)
      ) {
        if (requestUrl === '/api/auth/login' && request.method === 'POST') {
          auditLogin(request, 'insecure_transport')
        }

        response.setHeader('Upgrade', 'TLS/1.2, HTTP/1.1')
        sendJson(response, 426, { error: 'HTTPS is required.' })
        return
      }

      if (requestUrl === '/api/auth/session' && request.method === 'GET') {
        if (isAuthMisconfigured(config)) {
          sendJson(response, 503, {
            error: 'Authentication is not configured.',
          })
          return
        }

        const timestamp = now()
        const session = getActiveSession(request, timestamp)
        sendJson(response, 200, {
          enabled: isAuthEnabled(config),
          authenticated: isAuthenticated(request, timestamp),
          ...(session ? { csrfToken: session.csrfToken } : {}),
        })
        return
      }

      if (requestUrl === '/api/auth/login' && request.method === 'POST') {
        if (isAuthMisconfigured(config)) {
          auditLogin(request, 'configuration_error')
          sendJson(response, 503, {
            error: 'Authentication is not configured.',
          })
          return
        }

        if (!isAuthEnabled(config)) {
          sendJson(response, 200, { authenticated: true })
          return
        }

        const timestamp = now()
        loginRequestCount += 1

        if (loginRequestCount % loginAttemptCleanupInterval === 0) {
          pruneExpiredLoginAttempts(timestamp)
        }

        const clientIp = getClientIp(request, config)
        const activeLockout = getActiveLockout(clientIp, timestamp)

        if (activeLockout) {
          auditLogin(request, 'rate_limited', activeLockout)
          sendRateLimitResponse(response, timestamp, activeLockout)
          return
        }

        let body: string

        try {
          body = await readLimitedRequestBody(request, maxAuthRequestBodyBytes)
        } catch (error) {
          if (error instanceof PayloadTooLargeError) {
            auditLogin(request, 'invalid_request')
            sendJson(response, 413, { error: error.message })
            return
          }

          throw error
        }
        let password: string

        try {
          const parsed = JSON.parse(body) as unknown
          password =
            typeof parsed === 'object' &&
            parsed !== null &&
            !Array.isArray(parsed) &&
            typeof (parsed as { password?: unknown }).password === 'string'
              ? (parsed as { password: string }).password
              : ''
        } catch {
          auditLogin(request, 'invalid_request')
          sendJson(response, 400, { error: 'Invalid JSON.' })
          return
        }

        if (!isPasswordMatch(password, config)) {
          const lockedUntil = recordFailedLogin(clientIp, timestamp)
          auditLogin(request, 'failure', lockedUntil || undefined)
          sendJson(response, 401, { error: 'Incorrect password.' })
          return
        }

        loginAttempts.delete(clientIp)
        const token = randomBytes(32).toString('base64url')
        const csrfToken = randomBytes(32).toString('base64url')
        addSession(token, csrfToken, timestamp)
        response.setHeader(
          'Set-Cookie',
          `${authCookieName}=${encodeURIComponent(token)}; ${getCookieFlags(config, request)}`,
        )
        auditLogin(request, 'success')
        sendJson(response, 200, { authenticated: true, csrfToken })
        return
      }

      if (requestUrl === '/api/auth/logout' && request.method === 'POST') {
        const token = getSessionToken(request)
        const timestamp = now()

        if (
          token &&
          getActiveSession(request, timestamp) &&
          !hasValidCsrfToken(request, timestamp)
        ) {
          sendJson(response, 403, { error: 'Invalid CSRF token.' })
          return
        }

        if (token) {
          sessions.delete(token)
        }

        response.setHeader('Set-Cookie', getClearAuthCookie(request, config))
        sendJson(response, 200, { authenticated: false })
        return
      }

      if (
        requestUrl.startsWith('/api/') &&
        !isAuthenticated(request, now())
      ) {
        if (isAuthMisconfigured(config)) {
          sendJson(response, 503, {
            error: 'Authentication is not configured.',
          })
          return
        }

        sendJson(response, 401, { error: 'Authentication required.' })
        return
      }

      if (
        requestUrl.startsWith('/api/') &&
        isAuthEnabled(config) &&
        requiresCsrfProtection(request) &&
        !hasValidCsrfToken(request, now())
      ) {
        sendJson(response, 403, { error: 'Invalid CSRF token.' })
        return
      }

      next()
    }
  }
