import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { createTrainingLogFileApi } from './trainingLogFileApi.js'

const dataFilePath = resolve(import.meta.dirname, 'data/training-log.json')

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'training-log-file-api',
      configureServer(server) {
        server.middlewares.use('/api/entries', createTrainingLogFileApi(dataFilePath))
      },
    },
  ],
})
