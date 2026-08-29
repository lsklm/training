import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const appDir =
  process.env.TRAINING_LOG_APP_DIR ?? dirname(fileURLToPath(import.meta.url))
const envPath = join(appDir, '.env')
const port = process.env.PORT ?? process.env.TRAINING_LOG_PORT ?? '3000'
const host = process.env.HOST ?? process.env.TRAINING_LOG_HOST ?? '127.0.0.1'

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

const child = spawn(
  'npm',
  ['run', 'preview', '--', '--host', host, '--port', port],
  {
    cwd: appDir,
    env: {
      ...process.env,
      HOST: host,
      PORT: port,
    },
    stdio: 'inherit',
  },
)

const shutdown = (signal) => {
  child.kill(signal)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }

  process.exit(code ?? 1)
})
