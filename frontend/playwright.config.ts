import { defineConfig, devices } from '@playwright/test'
import { resolve } from 'node:path'

const camera = resolve('../.weld-runtime/test-media/weld-test.y4m')
const root = resolve('..')
const python = process.env.WELD_PYTHON ?? resolve(root, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python')
const apiPort = 8011
const apiOrigin = 'http://127.0.0.1:' + apiPort
const cameraFlags = [
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
  '--use-file-for-fake-video-capture=' + camera,
]

export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: 'http://127.0.0.1:5174',
    channel: process.env.WELD_BROWSER_CHANNEL,
    launchOptions: { args: cameraFlags },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: '"' + python + '" -m uvicorn weld_api.main:app --host 127.0.0.1 --port ' + apiPort,
      cwd: root,
      url: apiOrigin + '/api/health',
      timeout: 120_000,
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5174 --strictPort',
      url: 'http://127.0.0.1:5174',
      env: { WELD_API_ORIGIN: apiOrigin },
    },
  ],
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1536, height: 1024 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], reducedMotion: 'reduce' } },
  ],
})
