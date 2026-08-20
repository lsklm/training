import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  validateTrainingSettingsFile,
} from './src/settingsData.js'
import { writeFileAtomic } from './trainingLogStorage.js'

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

export const createSettingsFileApi =
  (settingsFilePath: string) =>
  async (request: IncomingMessage, response: ServerResponse) => {
    try {
      if (request.method === 'GET') {
        const data = await readFile(settingsFilePath, 'utf8').catch(() => null)

        if (data === null) {
          sendJson(response, 404, { error: 'Settings file not found.' })
          return
        }

        response.statusCode = 200
        response.setHeader('Content-Type', 'application/json')
        response.end(data)
        return
      }

      if (request.method === 'PUT') {
        const body = await readRequestBody(request)
        let parsed: unknown

        try {
          parsed = JSON.parse(body) as unknown
        } catch {
          sendJson(response, 400, { error: 'Invalid JSON.' })
          return
        }

        try {
          const settingsFile = validateTrainingSettingsFile(parsed)

          await mkdir(dirname(settingsFilePath), { recursive: true })
          await writeFileAtomic(
            settingsFilePath,
            `${JSON.stringify(settingsFile, null, 2)}\n`,
          )
          sendJson(response, 200, settingsFile)
        } catch (error) {
          sendJson(response, 400, {
            error: error instanceof Error ? error.message : 'Invalid settings.',
          })
        }
        return
      }

      sendJson(response, 405, { error: 'Method not allowed.' })
    } catch {
      sendJson(response, 500, { error: 'Unable to access settings.' })
    }
  }
