import { defineConfig, devices } from '@playwright/test';

const isCI = !!process.env.CI;
const port = 4173;

/**
 * Chrome scrolls a page in one of three ways, and which it is depends on
 * the machine. As Playwright starts it on a Mac, its scroll bars lie over
 * the page, take up no room, and scroll by parts of a pixel. As it starts
 * it on Linux, where GitHub runs these tests, they are hidden, scroll by
 * whole pixels, and keep a gutter that the scrolling takes no account of.
 * And for anyone with a mouse plugged in they take up room, and scroll by
 * whole pixels. What passed in the first failed in the other two.
 *
 * So the tests that measure the page area or scroll it are run in all
 * three, on whatever machine: in Chrome as Playwright starts it, and in
 * each of these. They are told apart here and nowhere else. A test that
 * compares pictures is in none of these files, since a picture is kept for
 * each way of starting Chrome by name.
 */
const SCROLLED = /\/(epson-pens|zoom|edge-scroll|page-view|revealer|touch|ink|crop|option-drag|library|polygons|text-tool)\.spec\.ts$/;
const NO_BARS_OVER = '--disable-features=OverlayScrollbar';
const OTHER_SCROLLING = {
  'bars-hidden': { args: [NO_BARS_OVER] },
  'bars-take-room': { args: [NO_BARS_OVER], ignoreDefaultArgs: ['--hide-scrollbars'] },
};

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
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ...Object.entries(OTHER_SCROLLING).map(([name, launchOptions]) => ({ name, testMatch: SCROLLED, use: { ...devices['Desktop Chrome'], launchOptions } })),
  ],
  // Render tests run against the production build, the same files Pages serves.
  webServer: {
    command: `npm run build && npm run preview -- --port ${port} --strictPort`,
    url: `http://localhost:${port}/`,
    reuseExistingServer: !isCI,
  },
});
