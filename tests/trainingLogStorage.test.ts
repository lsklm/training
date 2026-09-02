import test from 'node:test'
import assert from 'node:assert/strict'
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  getBackupRetentionPolicy,
  initializeTrainingLogStorage,
  pruneBackups,
  writeBackup,
  writeFileAtomic,
} from '../trainingLogStorage.js'

const getMode = async (filePath: string) => (await stat(filePath)).mode & 0o777

const withTempDirectory = async (
  callback: (tempDir: string) => Promise<void>,
) => {
  const tempDir = await mkdtemp(join(tmpdir(), 'training-log-storage-'))

  try {
    await callback(tempDir)
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
}

test('storage initialization restricts existing data and backup permissions', async () => {
  await withTempDirectory(async (tempDir) => {
    const dataDirectory = join(tempDir, 'data')
    const backupDirectory = join(dataDirectory, 'backups')
    const dataFilePath = join(dataDirectory, 'training-log.json')
    const settingsFilePath = join(dataDirectory, 'settings.json')
    const backupFilePath = join(
      backupDirectory,
      'training-log-20260825090000000-manual.json',
    )
    const unrelatedFilePath = join(backupDirectory, 'notes.txt')

    await mkdir(backupDirectory, { recursive: true })
    await Promise.all([
      writeFile(dataFilePath, '[]'),
      writeFile(settingsFilePath, '{}'),
      writeFile(backupFilePath, '[]'),
      writeFile(unrelatedFilePath, 'private notes'),
    ])
    await Promise.all([
      chmod(dataDirectory, 0o777),
      chmod(backupDirectory, 0o777),
      chmod(dataFilePath, 0o666),
      chmod(settingsFilePath, 0o666),
      chmod(backupFilePath, 0o666),
      chmod(unrelatedFilePath, 0o666),
    ])

    await initializeTrainingLogStorage(dataFilePath, settingsFilePath, {
      backupRetention: {
        maxCount: 50,
        maxAgeMs: 90 * 24 * 60 * 60 * 1000,
        now: () => Date.parse('2026-09-02T00:00:00.000Z'),
      },
    })

    assert.equal(await getMode(dataDirectory), 0o700)
    assert.equal(await getMode(backupDirectory), 0o700)
    assert.equal(await getMode(dataFilePath), 0o600)
    assert.equal(await getMode(settingsFilePath), 0o600)
    assert.equal(await getMode(backupFilePath), 0o600)
    assert.equal(await getMode(unrelatedFilePath), 0o600)
  })
})

test('atomic writes and backups create private files and directories', async () => {
  await withTempDirectory(async (tempDir) => {
    const dataFilePath = join(tempDir, 'data', 'training-log.json')

    await writeFileAtomic(dataFilePath, '{"entries":[]}\n')
    assert.equal(await getMode(dataFilePath), 0o600)
    await chmod(dataFilePath, 0o666)
    const backupFilePath = await writeBackup(dataFilePath, 'manual')

    assert.ok(backupFilePath)
    assert.equal(await getMode(join(tempDir, 'data')), 0o700)
    assert.equal(await getMode(join(tempDir, 'data', 'backups')), 0o700)
    assert.equal(await getMode(dataFilePath), 0o600)
    assert.equal(await getMode(backupFilePath), 0o600)
    assert.equal(await readFile(backupFilePath, 'utf8'), '{"entries":[]}\n')
  })
})

test('backup retention removes backups beyond age and count limits', async () => {
  await withTempDirectory(async (tempDir) => {
    const dataFilePath = join(tempDir, 'data', 'training-log.json')
    const backupDirectory = join(tempDir, 'data', 'backups')
    const backupFileNames = [
      'training-log-20260831090000000-manual.json',
      'training-log-20260815090000000-import.json',
      'training-log-20260701090000000-clear.json',
    ]

    await mkdir(backupDirectory, { recursive: true })
    await Promise.all(
      backupFileNames.map((fileName) =>
        writeFile(join(backupDirectory, fileName), '[]'),
      ),
    )
    await writeFile(join(backupDirectory, 'keep-me.txt'), 'unrelated')

    const removedByAge = await pruneBackups(dataFilePath, {
      maxCount: 10,
      maxAgeMs: 30 * 24 * 60 * 60 * 1000,
      now: () => Date.parse('2026-09-02T00:00:00.000Z'),
    })

    assert.equal(removedByAge, 1)
    await Promise.all([
      writeFile(
        join(backupDirectory, 'training-log-20260810090000000-delete.json'),
        '[]',
      ),
      writeFile(
        join(backupDirectory, 'training-log-20260805090000000-clear.json'),
        '[]',
      ),
    ])

    const removedByCount = await pruneBackups(dataFilePath, {
      maxCount: 2,
      maxAgeMs: 365 * 24 * 60 * 60 * 1000,
      now: () => Date.parse('2026-09-02T00:00:00.000Z'),
    })

    assert.equal(removedByCount, 2)
    assert.deepEqual((await readdir(backupDirectory)).sort(), [
      'keep-me.txt',
      'training-log-20260815090000000-import.json',
      'training-log-20260831090000000-manual.json',
    ])
  })
})

test('backup retention environment values require positive integers', () => {
  assert.deepEqual(
    getBackupRetentionPolicy({
      TRAINING_LOG_BACKUP_MAX_COUNT: '12',
      TRAINING_LOG_BACKUP_MAX_AGE_DAYS: '45',
    }),
    {
      maxCount: 12,
      maxAgeMs: 45 * 24 * 60 * 60 * 1000,
    },
  )

  assert.deepEqual(
    getBackupRetentionPolicy({
      TRAINING_LOG_BACKUP_MAX_COUNT: '0',
      TRAINING_LOG_BACKUP_MAX_AGE_DAYS: 'invalid',
    }),
    {
      maxCount: 50,
      maxAgeMs: 90 * 24 * 60 * 60 * 1000,
    },
  )
})
