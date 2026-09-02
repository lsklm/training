import {
  chmod,
  mkdir,
  copyFile,
  lstat,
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

export type BackupRetentionPolicy = {
  maxCount: number
  maxAgeMs: number
  now?: () => number
}

export type TrainingLogStorageOptions = {
  backupRetention?: BackupRetentionPolicy
}

const privateDirectoryMode = 0o700
const privateFileMode = 0o600
const defaultBackupMaxCount = 50
const defaultBackupMaxAgeDays = 90
const millisecondsPerDay = 24 * 60 * 60 * 1000

export const defaultBackupRetentionPolicy: BackupRetentionPolicy = {
  maxCount: defaultBackupMaxCount,
  maxAgeMs: defaultBackupMaxAgeDays * millisecondsPerDay,
}

const parseRetentionLimit = (value: string | undefined, fallback: number) => {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback
}

export const getBackupRetentionPolicy = (
  environment: Record<string, string | undefined> = process.env,
): BackupRetentionPolicy => ({
  maxCount: parseRetentionLimit(
    environment.TRAINING_LOG_BACKUP_MAX_COUNT,
    defaultBackupMaxCount,
  ),
  maxAgeMs:
    parseRetentionLimit(
      environment.TRAINING_LOG_BACKUP_MAX_AGE_DAYS,
      defaultBackupMaxAgeDays,
    ) * millisecondsPerDay,
})

const getBackupTimestamp = () =>
  new Date().toISOString().replace(/\D/g, '').slice(0, 17)

const backupFilePattern =
  /^training-log-(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{3})-(import|delete|clear|restore|manual)\.json$/

const getBackupDirectory = (dataFilePath: string) =>
  join(dirname(dataFilePath), 'backups')

export const ensurePrivateDirectory = async (directoryPath: string) => {
  await mkdir(directoryPath, { recursive: true, mode: privateDirectoryMode })
  await chmod(directoryPath, privateDirectoryMode)
}

const ensurePrivateFile = async (filePath: string) => {
  const fileStat = await lstat(filePath).catch(() => null)

  if (fileStat?.isFile()) {
    await chmod(filePath, privateFileMode)
  }
}

const getBackupCreatedAt = (fileName: string) => {
  const match = backupFilePattern.exec(fileName)

  if (!match) {
    return null
  }

  return `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}.${match[7]}Z`
}

export const isTrainingLogBackupFileName = (fileName: string) =>
  backupFilePattern.test(fileName)

export const pruneBackups = async (
  dataFilePath: string,
  policy: BackupRetentionPolicy = defaultBackupRetentionPolicy,
) => {
  const backups = await listBackups(dataFilePath)
  const cutoff = (policy.now ?? Date.now)() - Math.max(1, policy.maxAgeMs)
  const maxCount = Math.max(1, Math.floor(policy.maxCount))
  const expiredBackups = backups.filter(
    (backup, index) =>
      index >= maxCount || Date.parse(backup.createdAt) < cutoff,
  )

  await Promise.all(
    expiredBackups.map((backup) => deleteBackup(dataFilePath, backup.fileName)),
  )

  return expiredBackups.length
}

export const initializeTrainingLogStorage = async (
  dataFilePath: string,
  settingsFilePath: string,
  options: TrainingLogStorageOptions = {},
) => {
  const dataDirectory = dirname(dataFilePath)
  const backupDirectory = getBackupDirectory(dataFilePath)

  await ensurePrivateDirectory(dataDirectory)
  await ensurePrivateDirectory(backupDirectory)
  await Promise.all([
    ensurePrivateFile(dataFilePath),
    ensurePrivateFile(settingsFilePath),
  ])

  const backupEntries = await readdir(backupDirectory, { withFileTypes: true })
  await Promise.all(
    backupEntries
      .filter((entry) => entry.isFile())
      .map((entry) => ensurePrivateFile(join(backupDirectory, entry.name))),
  )
  await pruneBackups(
    dataFilePath,
    options.backupRetention ?? defaultBackupRetentionPolicy,
  )
}

export const writeBackup = async (
  dataFilePath: string,
  reason: BackupReason,
  maxBytes = Number.POSITIVE_INFINITY,
  retentionPolicy: BackupRetentionPolicy = defaultBackupRetentionPolicy,
) => {
  const currentFileStat = await stat(dataFilePath).catch(() => null)

  if (currentFileStat === null) {
    return null
  }

  if (currentFileStat.size > maxBytes) {
    throw new PayloadTooLargeError()
  }

  await ensurePrivateFile(dataFilePath)

  const backupDirectory = getBackupDirectory(dataFilePath)
  const backupFilePath = join(
    backupDirectory,
    `training-log-${getBackupTimestamp()}-${reason}.json`,
  )

  await ensurePrivateDirectory(backupDirectory)
  await copyFile(dataFilePath, backupFilePath)
  await chmod(backupFilePath, privateFileMode)
  await pruneBackups(dataFilePath, retentionPolicy)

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

  await ensurePrivateDirectory(directory)

  try {
    await writeFile(tempFilePath, data, {
      encoding: 'utf8',
      flag: 'wx',
      mode: privateFileMode,
    })
    await rename(tempFilePath, filePath)
    await chmod(filePath, privateFileMode)
  } catch (error) {
    await rm(tempFilePath, { force: true })
    throw error
  }
}
