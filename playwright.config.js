import { defineConfig, devices } from '@playwright/test'

const PORT = 8790

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Locally reuse the installed Chrome; CI installs Playwright's Chromium.
        channel: process.env.CI ? undefined : 'chrome',
        viewport: { width: 1400, height: 900 },
        launchOptions: { args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] },
      },
    },
  ],
  // The server only needs the standard library, so it runs without the project's (heavy) environment.
  webServer: {
    command: `node e2e/make-fixture.mjs e2e/.library && uv run --no-project --python 3.10 python -m tocardoida --port ${PORT} --library e2e/.library`,
    url: `http://127.0.0.1:${PORT}/api/library`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
