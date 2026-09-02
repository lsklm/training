import { readFile, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  maxBackupCommandBodyBytes,
  maxTrainingLogFileBytes,
} from './src/dataLimits.js'
import {
  createTrainingLogFile,
  validateTrainingLogFile,
} from './src/trainingData.js'
import type { TrainingEntry, TrainingLogFile } from './src/trainingData.js'
import {
  listBackups,
  deleteBackup,
  readBackup,
  writeBackup,
  writeFileAtomic,
  type BackupReason,
  type TrainingLogStorageOptions,
} from './trainingLogStorage.js'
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

const readBodyOrSendError = async (
  request: IncomingMessage,
  response: ServerResponse,
  maxBytes: number,
) => {
  try {
    return await readLimitedRequestBody(request, maxBytes)
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      sendJson(response, 413, { error: error.message })
      return null
    }

    throw error
  }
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

const createBoundedTrainingLogFile = (
  entries: TrainingEntry[],
): TrainingLogFile => {
  const trainingLogFile = createTrainingLogFile(entries)
  const validatedEntries = validateTrainingLogFile(trainingLogFile)

  if (typeof validatedEntries === 'string') {
    throw new Error(validatedEntries)
  }

  return createTrainingLogFile(validatedEntries)
}

const serializeTrainingLogFile = (trainingLogFile: TrainingLogFile) => {
  const serializedFile = `${JSON.stringify(trainingLogFile, null, 2)}\n`

  if (Buffer.byteLength(serializedFile) > maxTrainingLogFileBytes) {
    throw new PayloadTooLargeError()
  }

  return serializedFile
}

const readLimitedFile = async (filePath: string, maxBytes: number) => {
  const fileStat = await stat(filePath)

  if (fileStat.size > maxBytes) {
    throw new PayloadTooLargeError()
  }

  return readFile(filePath, 'utf8')
}

export const createTrainingLogFileApi =
  (dataFilePath: string, options: TrainingLogStorageOptions = {}) =>
  async (request: IncomingMessage, response: ServerResponse) => {
    try {
      if (request.method === 'GET') {
        const dataFileStat = await stat(dataFilePath).catch(() => null)
        const data = dataFileStat
          ? await readLimitedFile(dataFilePath, maxTrainingLogFileBytes)
          : `${JSON.stringify(createTrainingLogFile([]), null, 2)}\n`
        response.statusCode = 200
        response.setHeader('Content-Type', 'application/json')
        response.end(data)
        return
      }

      if (request.method === 'PUT') {
        const body = await readBodyOrSendError(
          request,
          response,
          maxTrainingLogFileBytes,
        )

        if (body === null) {
          return
        }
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

        let trainingLogFile: TrainingLogFile

        try {
          trainingLogFile = createBoundedTrainingLogFile(validatedEntries)
        } catch (error) {
          sendJson(response, 400, {
            error: error instanceof Error ? error.message : 'Invalid training log.',
          })
          return
        }
        const serializedTrainingLogFile = serializeTrainingLogFile(trainingLogFile)
        const backupReason = getBackupReason(request)

        if (backupReason) {
          await writeBackup(
            dataFilePath,
            backupReason,
            maxTrainingLogFileBytes,
            options.backupRetention,
          )
        }
        await writeFileAtomic(
          dataFilePath,
          serializedTrainingLogFile,
        )
        sendJson(response, 200, trainingLogFile.entries)
        return
      }

      sendJson(response, 405, { error: 'Method not allowed.' })
    } catch (error) {
      if (error instanceof PayloadTooLargeError) {
        sendJson(response, 413, { error: error.message })
        return
      }

      sendJson(response, 500, { error: 'Unable to access training log.' })
    }
  }

export const createTrainingLogBackupApi =
  (dataFilePath: string, options: TrainingLogStorageOptions = {}) =>
  async (request: IncomingMessage, response: ServerResponse) => {
    try {
      if (request.method === 'GET') {
        const fileName = getQueryParam(request, 'fileName')

        if (fileName) {
          const backupData = await readBackup(
            dataFilePath,
            fileName,
            maxTrainingLogFileBytes,
          )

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
        const body = await readBodyOrSendError(
          request,
          response,
          maxBackupCommandBodyBytes,
        )

        if (body === null) {
          return
        }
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
          const backupFilePath = await writeBackup(
            dataFilePath,
            'manual',
            maxTrainingLogFileBytes,
            options.backupRetention,
          )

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
            JSON.parse(
              await readBackup(
                dataFilePath,
                fileName,
                maxTrainingLogFileBytes,
              ),
            ) as unknown,
          )
        } catch (error) {
          if (error instanceof PayloadTooLargeError) {
            throw error
          }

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

        let trainingLogFile: TrainingLogFile

        try {
          trainingLogFile = createBoundedTrainingLogFile(validatedEntries)
        } catch (error) {
          sendJson(response, 400, {
            error: error instanceof Error ? error.message : 'Invalid backup file.',
          })
          return
        }
        const serializedTrainingLogFile = serializeTrainingLogFile(trainingLogFile)

        await writeBackup(
          dataFilePath,
          'restore',
          maxTrainingLogFileBytes,
          options.backupRetention,
        )
        await writeFileAtomic(
          dataFilePath,
          serializedTrainingLogFile,
        )
        sendJson(response, 200, trainingLogFile.entries)
        return
      }

      if (request.method === 'DELETE') {
        const body = await readBodyOrSendError(
          request,
          response,
          maxBackupCommandBodyBytes,
        )

        if (body === null) {
          return
        }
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
    } catch (error) {
      if (error instanceof PayloadTooLargeError) {
        sendJson(response, 413, { error: error.message })
        return
      }

      sendJson(response, 500, { error: 'Unable to access backups.' })
    }
  }
