import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { createServer } from 'vite'

const execFileAsync = promisify(execFile)
const screenshotDirectory = resolve(
  import.meta.dirname,
  '..',
  'tests',
  'regression-screenshots',
)
const chromeCandidates = [
  process.env.CHROME_BIN,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean)

const captures = [
  {
    name: 'light-desktop',
    theme: 'light',
    width: 1440,
    height: 1200,
  },
  {
    name: 'dark-desktop',
    theme: 'dark',
    width: 1440,
    height: 1200,
  },
  {
    name: 'light-mobile',
    theme: 'light',
    width: 390,
    height: 1200,
  },
  {
    name: 'dark-mobile',
    theme: 'dark',
    width: 390,
    height: 1200,
  },
]

const findChrome = async () => {
  for (const candidate of chromeCandidates) {
    try {
      await execFileAsync(candidate, ['--version'])
      return candidate
    } catch {
      // Try the next known browser path.
    }
  }

  throw new Error(
    'Could not find Chrome or Chromium. Set CHROME_BIN to a browser executable.',
  )
}

const captureScreenshot = async ({
  browserPath,
  baseUrl,
  capture,
}) => {
  const profileDirectory = await mkdtemp(join(tmpdir(), 'training-log-chrome-'))
  const screenshotPath = join(screenshotDirectory, `${capture.name}.png`)
  const url = `${baseUrl}/?theme=${capture.theme}&screenshot=${capture.name}`

  const chromeArguments = [
    '--headless=new',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--disable-sync',
    '--metrics-recording-only',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `--user-data-dir=${profileDirectory}`,
    `--window-size=${capture.width},${capture.height}`,
    '--virtual-time-budget=2500',
    `--screenshot=${screenshotPath}`,
    url,
  ]

  try {
    await execFileAsync(browserPath, chromeArguments, { timeout: 15_000 })
  } catch (error) {
    try {
      await stat(screenshotPath)
    } catch {
      throw error
    }
  } finally {
    await rm(profileDirectory, { recursive: true, force: true })
  }
}

const main = async () => {
  await mkdir(screenshotDirectory, { recursive: true })

  const browserPath = await findChrome()
  const server = await createServer({
    configFile: resolve(import.meta.dirname, '..', 'vite.config.ts'),
    server: {
      host: '127.0.0.1',
      port: 0,
    },
  })

  await server.listen()

  try {
    const address = server.httpServer?.address()

    if (!address || typeof address === 'string') {
      throw new Error('Could not determine Vite server address.')
    }

    const baseUrl = `http://127.0.0.1:${address.port}`

    for (const capture of captures) {
      console.log(`Capturing ${capture.name}.png`)
      await captureScreenshot({ browserPath, baseUrl, capture })
      console.log(`Captured ${capture.name}.png`)
    }
  } finally {
    await server.close()
  }
}

await main()
