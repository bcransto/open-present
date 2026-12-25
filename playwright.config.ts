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
 * measure the page area or scroll it are run in every kind the machine
 * can be made to give, each once:
 *
 * - On a Mac, all three: Chrome as Playwright starts it, which has its
 *   bars over the page, and the other two started by a switch.
 * - On Linux, two: Chrome as Playwright starts it, which has its bars
 *   hidden, and bars that take up room, by a switch. Bars over the page
 *   are not run there. Chrome's switch for them was tried on GitHub and
 *   left room kept for a bar all the same, and no other is known to work.
 *
 * Which kind Chrome is as Playwright starts it, how the others are started
 * and what is true of each are said here and nowhere else. A test in
 * zoom.spec.ts checks that every Chrome these tests run in is the kind it
 * is said to be, Playwright's own included. A test that compares pictures
 * is in none of these files, since a picture is kept for each way of
 * starting Chrome by name.
 */
const SCROLLED = /\/(epson-pens|zoom|edge-scroll|page-view|revealer|touch|ink|crop|option-drag|library|polygons|text-tool)\.spec\.ts$/;

/** What is true of the page area in one kind of Chrome: whether a scroll bar has room kept for it, and whether the far end is that much short. */
export interface Scrolling {
  roomForBar: boolean;
  farEndShort: boolean;
}
const BARS_OVER = 'OverlayScrollbar';
/** Each kind, with how Chrome is started to be it. None is said for bars over the page: Chrome is that kind only where Playwright starts it so. */
const KINDS = {
  'bars-over': { scrolling: { roomForBar: false, farEndShort: false } },
  'bars-take-room': { launchOptions: { args: [`--disable-features=${BARS_OVER}`], ignoreDefaultArgs: ['--hide-scrollbars'] }, scrolling: { roomForBar: true, farEndShort: false } },
  'bars-hidden': { launchOptions: { args: [`--disable-features=${BARS_OVER}`] }, scrolling: { roomForBar: true, farEndShort: true } },
} satisfies Record<string, { launchOptions?: { args: string[]; ignoreDefaultArgs?: string[] }; scrolling: Scrolling }>;
/** The kind Chrome is as Playwright starts it: on a Mac one, and on Linux, as anywhere else is taken to be, another. It is not started again by its switch. */
const AS_STARTED: keyof typeof KINDS = process.platform === 'darwin' ? 'bars-over' : 'bars-hidden';
const started = Object.entries(KINDS).flatMap(([name, kind]) => (name !== AS_STARTED && 'launchOptions' in kind ? [{ name, ...kind }] : []));

export default defineConfig({
  testDir: 'tests/render',
  fullyParallel: true,
  forbidOnly: isCI,
  // A test that fails once has failed, on GitHub as on a Mac: one that passes the second time is hiding a fault.
  retries: 0,
  reporter: isCI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${port}/`,
  },
  // Chrome is the only supported browser.
  projects: [
    { name: 'chromium', metadata: { scrolling: KINDS[AS_STARTED].scrolling }, use: { ...devices['Desktop Chrome'] } },
    ...started.map(({ name, launchOptions, scrolling }) => ({ name, testMatch: SCROLLED, metadata: { scrolling }, use: { ...devices['Desktop Chrome'], launchOptions } })),
  ],
  // Render tests run against the production build, the same files Pages serves.
  webServer: {
    command: `npm run build && npm run preview -- --port ${port} --strictPort`,
    url: `http://localhost:${port}/`,
    reuseExistingServer: !isCI,
  },
});
