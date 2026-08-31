import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  createTrainingLogFile,
  validateTrainingLogFile,
} from './src/trainingData.js'
import {
  listBackups,
  deleteBackup,
  readBackup,
  writeBackup,
  writeFileAtomic,
  type BackupReason,
} from './trainingLogStorage.js'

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

const getQueryParam = (request: IncomingMessage, key: string) =>
  new URL(request.url ?? '/', 'http://localhost').searchParams.get(key) ?? ''

const getBackupReason = (request: IncomingMessage): BackupReason | null => {
  const header = request.headers['x-training-log-backup-reason']
  const reason = Array.isArray(header) ? header[0] : header

  return reason === 'import' ||
    reason === 'delete' ||
    reason === 'clear' ||
    reason === 'restore'
    ? reason
    : null
}

export const createTrainingLogFileApi =
  (dataFilePath: string) =>
  async (request: IncomingMessage, response: ServerResponse) => {
    try {
      if (request.method === 'GET') {
        const data = await readFile(dataFilePath, 'utf8').catch(
          () => `${JSON.stringify(createTrainingLogFile([]), null, 2)}\n`,
        )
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

        let validatedEntries: ReturnType<typeof validateTrainingLogFile>

        try {
          validatedEntries = validateTrainingLogFile(parsed)
        } catch (error) {
          sendJson(response, 400, {
            error: error instanceof Error ? error.message : 'Invalid training log.',
          })
          return
        }

        if (typeof validatedEntries === 'string') {
          sendJson(response, 400, { error: validatedEntries })
          return
        }

        const trainingLogFile = createTrainingLogFile(validatedEntries)
        const backupReason = getBackupReason(request)

        await mkdir(dirname(dataFilePath), { recursive: true })
        if (backupReason) {
          await writeBackup(dataFilePath, backupReason)
        }
        await writeFileAtomic(
          dataFilePath,
          `${JSON.stringify(trainingLogFile, null, 2)}\n`,
        )
        sendJson(response, 200, trainingLogFile.entries)
        return
      }

      sendJson(response, 405, { error: 'Method not allowed.' })
    } catch {
      sendJson(response, 500, { error: 'Unable to access training log.' })
    }
  }

export const createTrainingLogBackupApi =
  (dataFilePath: string) =>
  async (request: IncomingMessage, response: ServerResponse) => {
    try {
      if (request.method === 'GET') {
        const fileName = getQueryParam(request, 'fileName')

        if (fileName) {
          const backupData = await readBackup(dataFilePath, fileName)

          response.statusCode = 200
          response.setHeader('Content-Type', 'application/json')
          response.setHeader(
            'Content-Disposition',
            `attachment; filename="${fileName}"`,
          )
          response.end(backupData)
          return
        }

        sendJson(response, 200, await listBackups(dataFilePath))
        return
      }

      if (request.method === 'POST') {
        const body = await readRequestBody(request)
        let parsed: unknown

        try {
          parsed = JSON.parse(body) as unknown
        } catch {
          sendJson(response, 400, { error: 'Invalid JSON.' })
          return
        }

        const fileName =
          typeof parsed === 'object' &&
          parsed !== null &&
          !Array.isArray(parsed) &&
          typeof (parsed as { fileName?: unknown }).fileName === 'string'
            ? (parsed as { fileName: string }).fileName
            : ''

        if (!fileName) {
          const backupFilePath = await writeBackup(dataFilePath, 'manual')

          if (backupFilePath === null) {
            sendJson(response, 404, { error: 'Training log file not found.' })
            return
          }

          sendJson(response, 201, await listBackups(dataFilePath))
          return
        }

        let validatedEntries: ReturnType<typeof validateTrainingLogFile>

        try {
          validatedEntries = validateTrainingLogFile(
            JSON.parse(await readBackup(dataFilePath, fileName)) as unknown,
          )
        } catch (error) {
          sendJson(response, 400, {
            error:
              error instanceof Error
                ? error.message
                : 'Invalid backup file.',
          })
          return
        }

        if (typeof validatedEntries === 'string') {
          sendJson(response, 400, { error: validatedEntries })
          return
        }

        const trainingLogFile = createTrainingLogFile(validatedEntries)

        await mkdir(dirname(dataFilePath), { recursive: true })
        await writeBackup(dataFilePath, 'restore')
        await writeFileAtomic(
          dataFilePath,
          `${JSON.stringify(trainingLogFile, null, 2)}\n`,
        )
        sendJson(response, 200, trainingLogFile.entries)
        return
      }

      if (request.method === 'DELETE') {
        const body = await readRequestBody(request)
        let parsed: unknown

        try {
          parsed = JSON.parse(body) as unknown
        } catch {
          sendJson(response, 400, { error: 'Invalid JSON.' })
          return
        }

        const fileName =
          typeof parsed === 'object' &&
          parsed !== null &&
          !Array.isArray(parsed) &&
          typeof (parsed as { fileName?: unknown }).fileName === 'string'
            ? (parsed as { fileName: string }).fileName
            : ''

        if (!fileName) {
          sendJson(response, 400, { error: 'Backup file name is required.' })
          return
        }

        await deleteBackup(dataFilePath, fileName)
        sendJson(response, 200, await listBackups(dataFilePath))
        return
      }

      sendJson(response, 405, { error: 'Method not allowed.' })
    } catch {
      sendJson(response, 500, { error: 'Unable to access backups.' })
    }
  }
