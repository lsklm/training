import {
  mkdir,
  copyFile,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { PayloadTooLargeError } from './requestBody.js'

export type BackupReason = 'import' | 'delete' | 'clear' | 'restore' | 'manual'

export type TrainingLogBackup = {
  fileName: string
  reason: BackupReason
  createdAt: string
  size: number
}

const getBackupTimestamp = () =>
  new Date().toISOString().replace(/\D/g, '').slice(0, 17)

const backupFilePattern =
  /^training-log-(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{3})-(import|delete|clear|restore|manual)\.json$/

const getBackupDirectory = (dataFilePath: string) =>
  join(dirname(dataFilePath), 'backups')

const getBackupCreatedAt = (fileName: string) => {
  const match = backupFilePattern.exec(fileName)

  if (!match) {
    return null
  }

  return `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}.${match[7]}Z`
}

export const isTrainingLogBackupFileName = (fileName: string) =>
  backupFilePattern.test(fileName)

export const writeBackup = async (
  dataFilePath: string,
  reason: BackupReason,
  maxBytes = Number.POSITIVE_INFINITY,
) => {
  const currentFileStat = await stat(dataFilePath).catch(() => null)

  if (currentFileStat === null) {
    return null
  }

  if (currentFileStat.size > maxBytes) {
    throw new PayloadTooLargeError()
  }

  const backupDirectory = getBackupDirectory(dataFilePath)
  const backupFilePath = join(
    backupDirectory,
    `training-log-${getBackupTimestamp()}-${reason}.json`,
  )

  await mkdir(backupDirectory, { recursive: true })
  await copyFile(dataFilePath, backupFilePath)

  return backupFilePath
}

export const listBackups = async (
  dataFilePath: string,
): Promise<TrainingLogBackup[]> => {
  const backupDirectory = getBackupDirectory(dataFilePath)
  const fileNames = await readdir(backupDirectory).catch(() => [])
  const backups = await Promise.all(
    fileNames.flatMap((fileName) => {
      const match = backupFilePattern.exec(fileName)
      const createdAt = getBackupCreatedAt(fileName)

      if (!match || !createdAt) {
        return []
      }

      return [
        stat(join(backupDirectory, fileName)).then((fileStat) => ({
          fileName,
          reason: match[8] as BackupReason,
          createdAt,
          size: fileStat.size,
        })),
      ]
    }),
  )

  return backups.sort((firstBackup, secondBackup) =>
    secondBackup.fileName.localeCompare(firstBackup.fileName),
  )
}

export const readBackup = async (
  dataFilePath: string,
  fileName: string,
  maxBytes = Number.POSITIVE_INFINITY,
) => {
  if (!isTrainingLogBackupFileName(fileName)) {
    throw new Error('Invalid backup file name.')
  }

  const backupFilePath = join(getBackupDirectory(dataFilePath), fileName)

  if ((await stat(backupFilePath)).size > maxBytes) {
    throw new PayloadTooLargeError()
  }

  return readFile(backupFilePath, 'utf8')
}

export const deleteBackup = async (dataFilePath: string, fileName: string) => {
  if (!isTrainingLogBackupFileName(fileName)) {
    throw new Error('Invalid backup file name.')
  }

  await rm(join(getBackupDirectory(dataFilePath), fileName), { force: true })
}

export const writeFileAtomic = async (filePath: string, data: string) => {
  const directory = dirname(filePath)
  const tempFilePath = join(
    directory,
    `.${basename(filePath)}.${process.pid}.${Date.now()}.tmp`,
  )

  await writeFile(tempFilePath, data)

  try {
    await rename(tempFilePath, filePath)
  } catch (error) {
    await rm(tempFilePath, { force: true })
    throw error
  }
}
