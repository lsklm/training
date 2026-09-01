import { timingSafeEqual, randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'

const authCookieName = 'training_log_session'
const sessions = new Set<string>()

const defaultLoginAttemptLimit = 5
const defaultLoginAttemptWindowMs = 15 * 60 * 1000
const defaultLoginLockoutMs = 15 * 60 * 1000

type AuthAuditOutcome =
  | 'configuration_error'
  | 'failure'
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
  requirePassword?: boolean
  trustProxy?: boolean
  loginAttemptLimit?: number
  loginAttemptWindowMs?: number
  loginLockoutMs?: number
  now?: () => number
  auditLogger?: (event: AuthAuditEvent) => void
}

type LoginAttemptState = {
  failedAt: number[]
  lockedUntil: number
}

const readRequestBody = (request: IncomingMessage) =>
  new Promise<string>((resolveBody, reject) => {
    let body = ''

    request.on('data', (chunk: Buffer) => {
      body += chunk.toString()
    })

    request.on('end', () => resolveBody(body))
    request.on('error', reject)
  })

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

const getSessionToken = (request: IncomingMessage) =>
  parseCookies(request)[authCookieName] ?? ''

const isAuthenticated = (request: IncomingMessage, config: AuthConfig) =>
  !isAuthMisconfigured(config) &&
  (!isAuthEnabled(config) || sessions.has(getSessionToken(request)))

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
  defaultAllowedOriginPattern.test(origin) ||
  getAllowedOrigins(config).includes(origin)

const applyCorsHeaders = (
  request: IncomingMessage,
  response: ServerResponse,
  config: AuthConfig,
) => {
  const origin = request.headers.origin

  if (typeof origin !== 'string' || !isCorsOriginAllowed(origin, config)) {
    return false
  }

  response.setHeader('Access-Control-Allow-Origin', origin)
  response.setHeader('Access-Control-Allow-Credentials', 'true')
  response.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, X-Training-Log-Backup-Reason',
  )
  response.setHeader(
    'Access-Control-Allow-Methods',
    'GET, HEAD, POST, PUT, DELETE, OPTIONS',
  )
  response.setHeader('Vary', 'Origin')

  return true
}

const shouldUseCrossSiteCookie = (
  request: IncomingMessage,
  config: AuthConfig,
) => {
  const origin = request.headers.origin

  return typeof origin === 'string' && isCorsOriginAllowed(origin, config)
}

const getCookieFlags = (config: AuthConfig, request: IncomingMessage) =>
  [
    'HttpOnly',
    'Path=/',
    shouldUseCrossSiteCookie(request, config) ? 'SameSite=None' : 'SameSite=Strict',
    'Max-Age=2592000',
    shouldUseCrossSiteCookie(request, config) ||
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
    shouldUseCrossSiteCookie(request, config) ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ')

export const createAuthApi =
  (config: AuthConfig = {}) => {
    const loginAttempts = new Map<string, LoginAttemptState>()
    const now = config.now ?? Date.now
    const attemptLimit = config.loginAttemptLimit ?? defaultLoginAttemptLimit
    const attemptWindowMs =
      config.loginAttemptWindowMs ?? defaultLoginAttemptWindowMs
    const lockoutMs = config.loginLockoutMs ?? defaultLoginLockoutMs
    const auditLogger = config.auditLogger ?? defaultAuditLogger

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
      const state = loginAttempts.get(clientIp) ?? {
        failedAt: [],
        lockedUntil: 0,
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
      applyCorsHeaders(request, response, config)

      if (requestUrl.startsWith('/api/') && request.method === 'OPTIONS') {
        response.statusCode = 204
        response.end()
        return
      }

      if (requestUrl.startsWith('/data/')) {
        sendJson(response, 404, { error: 'Not found.' })
        return
      }

      if (requestUrl === '/api/auth/session' && request.method === 'GET') {
        if (isAuthMisconfigured(config)) {
          sendJson(response, 503, {
            error: 'Authentication is not configured.',
          })
          return
        }

        sendJson(response, 200, {
          enabled: isAuthEnabled(config),
          authenticated: isAuthenticated(request, config),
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
        const clientIp = getClientIp(request, config)
        const activeLockout = getActiveLockout(clientIp, timestamp)

        if (activeLockout) {
          auditLogin(request, 'rate_limited', activeLockout)
          sendRateLimitResponse(response, timestamp, activeLockout)
          return
        }

        const body = await readRequestBody(request)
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
        sessions.add(token)
        response.setHeader(
          'Set-Cookie',
          `${authCookieName}=${encodeURIComponent(token)}; ${getCookieFlags(config, request)}`,
        )
        auditLogin(request, 'success')
        sendJson(response, 200, { authenticated: true })
        return
      }

      if (requestUrl === '/api/auth/logout' && request.method === 'POST') {
        const token = getSessionToken(request)

        if (token) {
          sessions.delete(token)
        }

        response.setHeader('Set-Cookie', getClearAuthCookie(request, config))
        sendJson(response, 200, { authenticated: false })
        return
      }

      if (
        requestUrl.startsWith('/api/') &&
        !isAuthenticated(request, config)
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

      next()
    }
  }
