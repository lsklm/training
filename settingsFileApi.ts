import { mkdir, readFile, stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { maxSettingsFileBytes } from './src/dataLimits.js'
import {
  validateTrainingSettingsFile,
} from './src/settingsData.js'
import { writeFileAtomic } from './trainingLogStorage.js'
import {
  PayloadTooLargeError,
  readLimitedRequestBody,
} from './requestBody.js'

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
        const settingsFileStat = await stat(settingsFilePath).catch(() => null)

        if (settingsFileStat && settingsFileStat.size > maxSettingsFileBytes) {
          sendJson(response, 413, { error: 'Payload too large.' })
          return
        }

        const data = settingsFileStat
          ? await readFile(settingsFilePath, 'utf8')
          : null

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
        let body: string

        try {
          body = await readLimitedRequestBody(request, maxSettingsFileBytes)
        } catch (error) {
          if (error instanceof PayloadTooLargeError) {
            sendJson(response, 413, { error: error.message })
            return
          }

          throw error
        }
        let parsed: unknown

        try {
          parsed = JSON.parse(body) as unknown
        } catch {
          sendJson(response, 400, { error: 'Invalid JSON.' })
          return
        }

        try {
          const settingsFile = validateTrainingSettingsFile(parsed)
          const serializedSettingsFile = `${JSON.stringify(settingsFile, null, 2)}\n`

          if (Buffer.byteLength(serializedSettingsFile) > maxSettingsFileBytes) {
            sendJson(response, 413, { error: 'Payload too large.' })
            return
          }

          await mkdir(dirname(settingsFilePath), { recursive: true })
          await writeFileAtomic(
            settingsFilePath,
            serializedSettingsFile,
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
