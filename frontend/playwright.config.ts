import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests of the main journeys. They need both servers running:
 *   backend   npm run start:dev > ../backend.log   (development mode prints one-time codes;
 *             set RATE_LIMIT_DISABLED=true, because the tests register many accounts)
 *   frontend  npm run build && npm start
 *   tests     WORKERA_LOG=../backend.log npm run test:ui
 * Each test creates its own company, so existing data is not touched.
 */
export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    baseURL: process.env.WEB_URL || 'http://localhost:3000',
    actionTimeout: 10_000,
    screenshot: 'only-on-failure',
  },
});
