import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'
import { createAuthApi } from './authApi.js'
import { createHealthApi } from './healthApi.js'
import {
  createTrainingLogBackupApi,
  createTrainingLogFileApi,
} from './trainingLogFileApi.js'
import { createSettingsFileApi } from './settingsFileApi.js'
import {
  getBackupRetentionPolicy,
  initializeTrainingLogStorage,
} from './trainingLogStorage.js'
import {
  createSecurityHeadersMiddleware,
  getAllowedHosts,
  validateProductionDeployment,
} from './securityHeaders.js'

const appDir = process.env.TRAINING_LOG_APP_DIR ?? process.cwd()
const distDir = resolve(appDir, 'dist')
const dataFilePath = resolve(appDir, 'data/training-log.json')
const settingsFilePath = resolve(appDir, 'data/settings.json')
const envPath = resolve(appDir, '.env')

const mimeTypes: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
}

const loadEnvFile = () => {
  if (!existsSync(envPath)) {
    return
  }

  readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .forEach((line) => {
      const trimmedLine = line.trim()

      if (!trimmedLine || trimmedLine.startsWith('#')) {
        return
      }

      const separatorIndex = trimmedLine.indexOf('=')

      if (separatorIndex === -1) {
        return
      }

      const key = trimmedLine.slice(0, separatorIndex).trim()
      const value = trimmedLine.slice(separatorIndex + 1).trim()

      if (key && process.env[key] === undefined) {
        process.env[key] = value.replace(/^['"]|['"]$/g, '')
      }
    })
}

loadEnvFile()

const port = Number.parseInt(
  process.env.PORT ?? process.env.TRAINING_LOG_PORT ?? '3000',
  10,
)
const host = process.env.HOST ?? process.env.TRAINING_LOG_HOST ?? '127.0.0.1'
const trustProxy = process.env.TRAINING_LOG_TRUST_PROXY === 'true'
const allowPublicBind =
  process.env.TRAINING_LOG_ALLOW_PUBLIC_BIND === 'true'
const allowedHosts = getAllowedHosts(process.env)

validateProductionDeployment({ host, trustProxy, allowPublicBind })

const storageOptions = {
  backupRetention: getBackupRetentionPolicy(),
}

await initializeTrainingLogStorage(
  dataFilePath,
  settingsFilePath,
  storageOptions,
)

const authMiddleware = createAuthApi({
  password: process.env.TRAINING_LOG_PASSWORD,
  requirePassword: true,
  requireHttps: true,
  secureCookie: process.env.TRAINING_LOG_SECURE_COOKIE === 'true',
  trustProxy,
  allowCrossSiteCookies:
    process.env.TRAINING_LOG_ALLOW_CROSS_SITE_COOKIES === 'true',
})
const securityMiddleware = createSecurityHeadersMiddleware({
  allowedHosts,
  enforceAllowedHosts: true,
  enableHsts: true,
  trustProxy,
})
const entriesApi = createTrainingLogFileApi(dataFilePath, storageOptions)
const backupsApi = createTrainingLogBackupApi(dataFilePath, storageOptions)
const settingsApi = createSettingsFileApi(settingsFilePath)
const healthApi = createHealthApi()

const sendText = (
  response: ServerResponse,
  statusCode: number,
  text: string,
) => {
  response.statusCode = statusCode
  response.setHeader('Content-Type', 'text/plain; charset=utf-8')
  response.end(text)
}

const runAuthMiddleware = async (
  request: IncomingMessage,
  response: ServerResponse,
) => {
  let nextCalled = false

  await authMiddleware(request, response, () => {
    nextCalled = true
  })

  return nextCalled
}

const getPathname = (request: IncomingMessage) => {
  const hostHeader = request.headers.host ?? 'localhost'
  return new URL(request.url ?? '/', `http://${hostHeader}`).pathname
}

const getStaticFilePath = (pathname: string) => {
  const decodedPathname = decodeURIComponent(pathname)
  const relativePath = normalize(decodedPathname).replace(/^(\.\.[/\\])+/, '')
  const requestedPath = resolve(distDir, `.${relativePath}`)

  if (!requestedPath.startsWith(`${distDir}/`) && requestedPath !== distDir) {
    return null
  }

  return requestedPath
}

const serveFile = (
  request: IncomingMessage,
  response: ServerResponse,
  filePath: string,
) => {
  const stats = statSync(filePath)
  const mimeType = mimeTypes[extname(filePath)] ?? 'application/octet-stream'

  response.statusCode = 200
  response.setHeader('Content-Type', mimeType)
  response.setHeader('Content-Length', stats.size)
  response.setHeader('Cache-Control', filePath.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')

  if (request.method === 'HEAD') {
    response.end()
    return
  }

  createReadStream(filePath).pipe(response)
}

const serveStatic = (
  request: IncomingMessage,
  response: ServerResponse,
  pathname: string,
) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    sendText(response, 405, 'Method not allowed.')
    return
  }

  const filePath = getStaticFilePath(pathname)

  if (filePath === null) {
    sendText(response, 403, 'Forbidden.')
    return
  }

  if (existsSync(filePath) && statSync(filePath).isFile()) {
    serveFile(request, response, filePath)
    return
  }

  const indexPath = join(distDir, 'index.html')

  if (existsSync(indexPath)) {
    serveFile(request, response, indexPath)
    return
  }

  sendText(response, 404, 'Not found.')
}

const server = createServer(async (request, response) => {
  let securityChecksPassed = false
  securityMiddleware(request, response, () => {
    securityChecksPassed = true
  })

  if (!securityChecksPassed) {
    return
  }

  const pathname = getPathname(request)

  if (pathname === '/api/health') {
    await healthApi(request, response)
    return
  }

  const isAuthorized = await runAuthMiddleware(request, response)

  if (!isAuthorized || response.writableEnded) {
    return
  }

  if (pathname === '/api/entries') {
    await entriesApi(request, response)
    return
  }

  if (pathname === '/api/backups') {
    await backupsApi(request, response)
    return
  }

  if (pathname === '/api/settings') {
    await settingsApi(request, response)
    return
  }

  if (pathname.startsWith('/api/')) {
    sendText(response, 404, 'Not found.')
    return
  }

  serveStatic(request, response, pathname)
})

server.listen(port, host, () => {
  console.log(`Training log server listening on http://${host}:${port}/`)
})
