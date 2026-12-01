import { defineConfig } from '@playwright/test';
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:5173';
const port = Number(new URL(baseURL).port || 5173);
export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  use: { baseURL, browserName: 'chromium', channel: process.env.PLAYWRIGHT_EXECUTABLE_PATH || process.env.CI ? undefined : 'msedge', launchOptions: { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }, viewport: { width: 1440, height: 1000 }, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  webServer: process.env.PLAYWRIGHT_EXTERNAL_SERVER ? undefined : { command: `npm run dev -- --port ${port}`, url: baseURL, reuseExistingServer: !process.env.CI },
});
