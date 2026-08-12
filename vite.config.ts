import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'

const dataFilePath = resolve(import.meta.dirname, 'data/training-log.json')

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

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'training-log-file-api',
      configureServer(server) {
        server.middlewares.use('/api/entries', async (request, response) => {
          try {
            if (request.method === 'GET') {
              const data = await readFile(dataFilePath, 'utf8').catch(() => '[]')
              response.statusCode = 200
              response.setHeader('Content-Type', 'application/json')
              response.end(data)
              return
            }

            if (request.method === 'PUT') {
              const body = await readRequestBody(request)
              const parsed = JSON.parse(body) as unknown

              if (!Array.isArray(parsed)) {
                sendJson(response, 400, { error: 'Expected an array.' })
                return
              }

              await mkdir(dirname(dataFilePath), { recursive: true })
              await writeFile(dataFilePath, `${JSON.stringify(parsed, null, 2)}\n`)
              sendJson(response, 200, parsed)
              return
            }

            sendJson(response, 405, { error: 'Method not allowed.' })
          } catch {
            sendJson(response, 500, { error: 'Unable to access training log.' })
          }
        })
      },
    },
  ],
})
