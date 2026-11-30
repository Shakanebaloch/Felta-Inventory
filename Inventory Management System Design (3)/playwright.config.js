import { defineConfig } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// A throwaway database/backup folder makes every run isolated from the real data.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'felta-e2e-'))
const PORT = process.env.E2E_PORT || '3017'

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    headless: true,
  },
  webServer: {
    command: 'node --disable-warning=ExperimentalWarning server/index.js',
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PORT,
      HOST: '127.0.0.1',
      FELTA_DB_PATH: path.join(tmp, 'e2e.db'),
      FELTA_BACKUP_DIR: path.join(tmp, 'backups'),
      JWT_SECRET: 'e2e-secret-e2e-secret-e2e-secret-12',
      FELTA_LOGIN_MAX_FAILURES: '1000',
    },
  },
})
