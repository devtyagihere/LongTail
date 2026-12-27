/**
 * Browser tests with several players at once. Build first:
 *   npm run build && npm run test:e2e
 * The suite starts the server (port 4000, embedded database) and the web app
 * (port 3000). Set E2E_REUSE=1 to run against ones you already have running.
 */
import { defineConfig, devices } from '@playwright/test';

export const ADMIN_TOKEN = process.env.E2E_ADMIN_TOKEN ?? 'e2e-admin-token';
const reuse = process.env.E2E_REUSE === '1';

export default defineConfig({
  testDir: './tests',
  outputDir: '../test-results',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  // One server holds all rooms; run files one at a time so public matchmaking stays predictable.
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3000',
    ...devices['Desktop Chrome'],
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {},
  },
  webServer: [
    {
      command: 'npm run start -w @longtail/server',
      cwd: '..',
      url: 'http://localhost:4000/api/health',
      env: { PORT: '4000', ADMIN_TOKEN, DATA_DIR: '.data/e2e', DATABASE_URL: process.env.E2E_DATABASE_URL ?? '' },
      reuseExistingServer: reuse,
      timeout: 120_000,
    },
    { command: 'npm run start -w @longtail/web', cwd: '..', url: 'http://localhost:3000', reuseExistingServer: reuse, timeout: 120_000 },
  ],
});
