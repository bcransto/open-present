import { defineConfig, devices } from '@playwright/test';

const isCI = !!process.env.CI;
const port = 4173;

/**
 * Chrome keeps room for a scroll bar in one of three ways, and which it is
 * depends on the machine. All three scroll to a whole pixel.
 *
 * - With scroll bars that lie over the page and take up no room: as
 *   Playwright starts Chrome on a Mac, and as a Mac with a trackpad has it.
 * - With scroll bars that take up room, 15 pixels each: as anyone with a
 *   mouse plugged in has it.
 * - With scroll bars hidden: as Playwright starts Chrome on Linux, where
 *   GitHub runs these tests, and as no teacher has it. A page area that
 *   keeps a gutter for a scroll bar keeps it there too, but scrolls as if
 *   it kept none, so its far end is a gutter short of its ground less its
 *   own size.
 *
 * What passed in the first failed in the other two. So the tests that
 * measure the page area or scroll it are run in each of the three, on
 * whatever machine, as well as in Chrome as Playwright starts it, which is
 * one of the three over again. How each is started and what is true of it
 * are said here and nowhere else, and a test in zoom.spec.ts checks that
 * Chrome so started is the kind it is said to be. A test that compares
 * pictures is in none of these files, since a picture is kept for each way
 * of starting Chrome by name.
 */
const SCROLLED = /\/(epson-pens|zoom|edge-scroll|page-view|revealer|touch|ink|crop|option-drag|library|polygons|text-tool)\.spec\.ts$/;

/** What is true of the page area in one kind of Chrome: whether a scroll bar has room kept for it, and whether the far end is that much short. */
export interface Scrolling {
  roomForBar: boolean;
  farEndShort: boolean;
}
const BARS_OVER = 'OverlayScrollbar';
const KINDS: Record<string, { launchOptions: { args: string[]; ignoreDefaultArgs?: string[] }; scrolling: Scrolling }> = {
  'bars-over': { launchOptions: { args: [`--enable-features=${BARS_OVER}`] }, scrolling: { roomForBar: false, farEndShort: false } },
  'bars-take-room': { launchOptions: { args: [`--disable-features=${BARS_OVER}`], ignoreDefaultArgs: ['--hide-scrollbars'] }, scrolling: { roomForBar: true, farEndShort: false } },
  'bars-hidden': { launchOptions: { args: [`--disable-features=${BARS_OVER}`] }, scrolling: { roomForBar: true, farEndShort: true } },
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
    ...Object.entries(KINDS).map(([name, { launchOptions, scrolling }]) => ({ name, testMatch: SCROLLED, metadata: { scrolling }, use: { ...devices['Desktop Chrome'], launchOptions } })),
  ],
  // Render tests run against the production build, the same files Pages serves.
  webServer: {
    command: `npm run build && npm run preview -- --port ${port} --strictPort`,
    url: `http://localhost:${port}/`,
    reuseExistingServer: !isCI,
  },
});
