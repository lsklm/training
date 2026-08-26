import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import {
  createTrainingLogBackupApi,
  createTrainingLogFileApi,
} from './trainingLogFileApi.js'
import { createSettingsFileApi } from './settingsFileApi.js'

const dataFilePath = resolve(import.meta.dirname, 'data/training-log.json')
const settingsFilePath = resolve(import.meta.dirname, 'data/settings.json')

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'training-log-file-api',
      configureServer(server) {
        server.middlewares.use('/api/entries', createTrainingLogFileApi(dataFilePath))
        server.middlewares.use('/api/backups', createTrainingLogBackupApi(dataFilePath))
        server.middlewares.use('/api/settings', createSettingsFileApi(settingsFilePath))
      },
    },
  ],
})
