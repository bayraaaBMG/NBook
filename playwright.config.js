// NBook E2E — runs the real pages against the Firebase Emulator Suite (no real project, no
// real users, nothing billable). Run: npm run test:e2e
// Browsers: the locally installed Google Chrome (desktop + Android emulation) and Playwright's
// WebKit build for iPhone emulation (install once with: npx playwright install webkit).
const { defineConfig, devices } = require('@playwright/test');

const base = 'http://127.0.0.1:5173';
module.exports = defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: base, trace: 'retain-on-failure', screenshot: 'only-on-failure', locale: 'mn-MN' },
  webServer: { command: 'node tests/e2e/server.js', url: base, reuseExistingServer: true, timeout: 20_000 },
  projects: [
    { name: 'desktop-chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1366, height: 850 } } },
    { name: 'android-chrome', use: { ...devices['Pixel 7'], channel: 'chrome' } },
    { name: 'ios-webkit', use: { ...devices['iPhone 14'] } },
  ],
});
