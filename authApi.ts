import { timingSafeEqual, randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'

const authCookieName = 'training_log_session'
const sessions = new Set<string>()

type AuthConfig = {
  password?: string
  secureCookie?: boolean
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
  !isAuthEnabled(config) || sessions.has(getSessionToken(request))

const getCookieFlags = (config: AuthConfig) =>
  [
    'HttpOnly',
    'Path=/',
    'SameSite=Strict',
    'Max-Age=2592000',
    config.secureCookie || process.env.TRAINING_LOG_SECURE_COOKIE === 'true'
      ? 'Secure'
      : '',
  ]
    .filter(Boolean)
    .join('; ')

const clearAuthCookie =
  `${authCookieName}=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0`

export const createAuthApi =
  (config: AuthConfig = {}) =>
  async (
    request: IncomingMessage,
    response: ServerResponse,
    next: () => void,
  ) => {
    const requestUrl = request.url ?? ''

    if (requestUrl.startsWith('/data/')) {
      sendJson(response, 404, { error: 'Not found.' })
      return
    }

    if (requestUrl === '/api/auth/session' && request.method === 'GET') {
      sendJson(response, 200, {
        enabled: isAuthEnabled(config),
        authenticated: isAuthenticated(request, config),
      })
      return
    }

    if (requestUrl === '/api/auth/login' && request.method === 'POST') {
      if (!isAuthEnabled(config)) {
        sendJson(response, 200, { authenticated: true })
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
        sendJson(response, 400, { error: 'Invalid JSON.' })
        return
      }

      if (!isPasswordMatch(password, config)) {
        sendJson(response, 401, { error: 'Incorrect password.' })
        return
      }

      const token = randomBytes(32).toString('base64url')
      sessions.add(token)
      response.setHeader(
        'Set-Cookie',
        `${authCookieName}=${encodeURIComponent(token)}; ${getCookieFlags(config)}`,
      )
      sendJson(response, 200, { authenticated: true })
      return
    }

    if (requestUrl === '/api/auth/logout' && request.method === 'POST') {
      const token = getSessionToken(request)

      if (token) {
        sessions.delete(token)
      }

      response.setHeader('Set-Cookie', clearAuthCookie)
      sendJson(response, 200, { authenticated: false })
      return
    }

    if (requestUrl.startsWith('/api/') && !isAuthenticated(request, config)) {
      sendJson(response, 401, { error: 'Authentication required.' })
      return
    }

    next()
  }
