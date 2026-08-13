import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  createTrainingLogFile,
  validateTrainingLogFile,
} from './src/trainingData.js'

type BackupReason = 'import' | 'delete'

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

const getBackupReason = (request: IncomingMessage): BackupReason | null => {
  const header = request.headers['x-training-log-backup-reason']
  const reason = Array.isArray(header) ? header[0] : header

  return reason === 'import' || reason === 'delete' ? reason : null
}

const getBackupTimestamp = () =>
  new Date().toISOString().replace(/\D/g, '').slice(0, 17)

const writeBackup = async (dataFilePath: string, reason: BackupReason) => {
  const currentData = await readFile(dataFilePath, 'utf8').catch(() => null)

  if (currentData === null) {
    return null
  }

  const backupDirectory = join(dirname(dataFilePath), 'backups')
  const backupFilePath = join(
    backupDirectory,
    `training-log-${getBackupTimestamp()}-${reason}.json`,
  )

  await mkdir(backupDirectory, { recursive: true })
  await writeFile(backupFilePath, currentData)

  return backupFilePath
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
        await writeFile(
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
