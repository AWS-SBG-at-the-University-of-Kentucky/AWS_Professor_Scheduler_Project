import { defineConfig, devices } from '@playwright/test';
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:5173';
const port = Number(new URL(baseURL).port || 5173);
const desktop = { viewport: { width: 1440, height: 1000 } };
const chromium = process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } } : {};
export default defineConfig({
  testDir: './tests/browser', fullyParallel: false,
  use: { baseURL, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', testIgnore: /mobile\.spec/, use: { ...devices['Desktop Chrome'], ...desktop, ...chromium } },
    { name: 'firefox', testIgnore: /mobile\.spec/, use: { ...devices['Desktop Firefox'], ...desktop } },
    { name: 'webkit', testIgnore: /mobile\.spec/, use: { ...devices['Desktop Safari'], ...desktop } },
    { name: 'mobile-chrome', testMatch: /mobile\.spec/, use: { ...devices['Pixel 7'], ...chromium } },
    { name: 'mobile-safari', testMatch: /mobile\.spec/, use: { ...devices['iPhone 14'] } },
  ],
  webServer: process.env.PLAYWRIGHT_EXTERNAL_SERVER ? undefined : { command: 'npm run dev -- --port ' + port, url: baseURL, reuseExistingServer: !process.env.CI },
});
