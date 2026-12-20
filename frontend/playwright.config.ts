import { defineConfig } from '@playwright/test'

const production = process.env.REWIND_PRODUCTION === '1'
const capture = process.env.REWIND_SHOWCASE === '1'
const singleServer = production || capture || !!process.env.REWIND_BENCH
const backend = 'http://127.0.0.1:8000'
const frontend = 'http://127.0.0.1:5173'
const match = production ? '**/*.production.ts' : process.env.REWIND_BENCH ? '**/*.bench.ts' : '**/*.spec.ts'

export default defineConfig({
  testDir: './tests', testMatch: capture ? '**/*.capture.ts' : match,
  use: { baseURL: singleServer ? backend : frontend, viewport: { width: 1366, height: 850 } },
  webServer: singleServer ? { command: 'cd .. && ./rewind', url: backend } : [
    { command: 'cd .. && .venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000',
      url: backend + '/openapi.json' },
    { command: 'npm run dev', url: frontend },
  ],
})
