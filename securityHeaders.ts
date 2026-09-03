import type { IncomingMessage, ServerResponse } from 'node:http'

const defaultProductionHost = 'training.kuvaja.ee'
const loopbackHosts = new Set(['127.0.0.1', '::1', 'localhost'])

export type SecurityHeadersConfig = {
  allowInlineScripts?: boolean
  allowedHosts?: string[]
  enforceAllowedHosts?: boolean
  enableHsts?: boolean
  trustProxy?: boolean
}

const getContentSecurityPolicy = (config: SecurityHeadersConfig) =>
  [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `script-src 'self'${config.allowInlineScripts ? " 'unsafe-inline'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self' http: https: ws: wss:",
    "worker-src 'none'",
  ].join('; ')

export type ProductionDeploymentConfig = {
  host: string
  trustProxy: boolean
  allowPublicBind: boolean
}

export const getAllowedHosts = (
  environment: Record<string, string | undefined>,
  includeProductionDefault = true,
) => [
  ...(includeProductionDefault ? [defaultProductionHost] : []),
  ...(environment.TRAINING_LOG_ALLOWED_HOSTS ?? '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean),
]

const getRequestHostname = (request: IncomingMessage) => {
  const hostHeader = request.headers.host

  if (!hostHeader) {
    return ''
  }

  try {
    return new URL(`http://${hostHeader}`).hostname
      .replace(/^\[|\]$/g, '')
      .toLowerCase()
  } catch {
    return ''
  }
}

export const isRequestSecure = (
  request: IncomingMessage,
  trustProxy = false,
) => {
  if ((request.socket as { encrypted?: boolean }).encrypted === true) {
    return true
  }

  if (!trustProxy) {
    return false
  }

  const forwardedProto = request.headers['x-forwarded-proto']
  const forwardedValue = Array.isArray(forwardedProto)
    ? forwardedProto[0]
    : forwardedProto

  return forwardedValue?.split(',')[0]?.trim().toLowerCase() === 'https'
}

const applyHeaders = (
  request: IncomingMessage,
  response: ServerResponse,
  config: SecurityHeadersConfig,
) => {
  response.setHeader(
    'Content-Security-Policy',
    getContentSecurityPolicy(config),
  )
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader('X-Frame-Options', 'DENY')
  response.setHeader(
    'Permissions-Policy',
    'camera=(), geolocation=(), microphone=()',
  )

  if ((request.url ?? '').startsWith('/api/')) {
    response.setHeader('Cache-Control', 'no-store')
  }

  if (
    config.enableHsts &&
    isRequestSecure(request, config.trustProxy === true)
  ) {
    response.setHeader(
      'Strict-Transport-Security',
      'max-age=31536000',
    )
  }
}

const isHostAllowed = (
  request: IncomingMessage,
  allowedHosts: string[],
) => {
  const hostname = getRequestHostname(request)

  return (
    hostname.length > 0 &&
    (loopbackHosts.has(hostname) || allowedHosts.includes(hostname))
  )
}

export const createSecurityHeadersMiddleware =
  (config: SecurityHeadersConfig = {}) =>
  (
    request: IncomingMessage,
    response: ServerResponse,
    next: () => void,
  ) => {
    applyHeaders(request, response, config)

    if (
      config.enforceAllowedHosts &&
      !isHostAllowed(request, config.allowedHosts ?? [])
    ) {
      response.statusCode = 421
      response.setHeader('Content-Type', 'text/plain; charset=utf-8')
      response.end('Host is not allowed.')
      return
    }

    next()
  }

export const validateProductionDeployment = (
  config: ProductionDeploymentConfig,
) => {
  const normalizedHost = config.host.replace(/^\[|\]$/g, '').toLowerCase()

  if (!config.trustProxy) {
    throw new Error(
      'Production requires TRAINING_LOG_TRUST_PROXY=true behind the HTTPS reverse proxy.',
    )
  }

  if (!loopbackHosts.has(normalizedHost) && !config.allowPublicBind) {
    throw new Error(
      `Refusing public Node bind on ${config.host}. Bind to 127.0.0.1 or explicitly set TRAINING_LOG_ALLOW_PUBLIC_BIND=true after restricting the port at the network layer.`,
    )
  }
}
