import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

export type BackupReason = 'import' | 'delete'

const getBackupTimestamp = () =>
  new Date().toISOString().replace(/\D/g, '').slice(0, 17)

export const writeBackup = async (
  dataFilePath: string,
  reason: BackupReason,
) => {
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
