import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { createAuthApi } from './authApi.js'
import { createHealthApi } from './healthApi.js'
import {
  createTrainingLogBackupApi,
  createTrainingLogFileApi,
} from './trainingLogFileApi.js'
import { createSettingsFileApi } from './settingsFileApi.js'
import {
  getBackupRetentionPolicy,
  initializeTrainingLogStorage,
} from './trainingLogStorage.js'

const dataFilePath = resolve(import.meta.dirname, 'data/training-log.json')
const settingsFilePath = resolve(import.meta.dirname, 'data/settings.json')

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const previewAllowedHosts = [
    'training.kuvaja.ee',
    ...(env.TRAINING_LOG_ALLOWED_HOSTS ?? '')
      .split(',')
      .map((host) => host.trim())
      .filter(Boolean),
  ]
  const authConfig = {
    password: env.TRAINING_LOG_PASSWORD,
    requirePassword: mode !== 'development',
    requireHttps: mode !== 'development',
    allowLocalOrigins: mode === 'development',
    allowedOrigins: (env.TRAINING_LOG_ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    allowCrossSiteCookies:
      env.TRAINING_LOG_ALLOW_CROSS_SITE_COOKIES === 'true',
    secureCookie: env.TRAINING_LOG_SECURE_COOKIE === 'true',
    trustProxy: env.TRAINING_LOG_TRUST_PROXY === 'true',
  }
  const storageOptions = {
    backupRetention: getBackupRetentionPolicy(env),
  }

  const initializeStorage = () =>
    initializeTrainingLogStorage(
      dataFilePath,
      settingsFilePath,
      storageOptions,
    )

  return {
    plugins: [
      react(),
      {
        name: 'training-log-file-api',
        async configureServer(server) {
          await initializeStorage()
          server.middlewares.use('/api/health', createHealthApi())
          server.middlewares.use(createAuthApi(authConfig))
          server.middlewares.use(
            '/api/entries',
            createTrainingLogFileApi(dataFilePath, storageOptions),
          )
          server.middlewares.use(
            '/api/backups',
            createTrainingLogBackupApi(dataFilePath, storageOptions),
          )
          server.middlewares.use('/api/settings', createSettingsFileApi(settingsFilePath))
        },
        async configurePreviewServer(server) {
          await initializeStorage()
          server.middlewares.use('/api/health', createHealthApi())
          server.middlewares.use(createAuthApi(authConfig))
          server.middlewares.use(
            '/api/entries',
            createTrainingLogFileApi(dataFilePath, storageOptions),
          )
          server.middlewares.use(
            '/api/backups',
            createTrainingLogBackupApi(dataFilePath, storageOptions),
          )
          server.middlewares.use('/api/settings', createSettingsFileApi(settingsFilePath))
        },
      },
    ],
    preview: {
      allowedHosts: previewAllowedHosts,
    },
  }
})
