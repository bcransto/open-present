import { defineConfig, devices } from '@playwright/test';

const isCI = !!process.env.CI;
const port = 4173;

export default defineConfig({
  testDir: 'tests/render',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${port}/`,
    trace: 'on-first-retry',
  },
  // Chrome is the only supported browser.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Render tests run against the production build, the same files Pages serves.
  webServer: {
    command: `npm run build && npm run preview -- --port ${port} --strictPort`,
    url: `http://localhost:${port}/`,
    reuseExistingServer: !isCI,
  },
});
