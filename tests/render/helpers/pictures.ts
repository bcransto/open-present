import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import type { TestInfo } from '@playwright/test';

/**
 * What the tests that compare pictures of fixture pages share: which lessons
 * there are, what their saved pictures are called, and how closely a page has
 * to match one.
 */
const fixturesDir = fileURLToPath(new URL('../../fixtures/', import.meta.url));

/** Every fixture lesson: a `.op` file kept from each format version. */
export const fixtures = readdirSync(fixturesDir)
  .filter((dir) => /^v\d+$/.test(dir))
  .sort()
  .flatMap((dir) =>
    readdirSync(`${fixturesDir}${dir}`)
      .filter((file) => file.endsWith('.op'))
      .sort()
      .map((file) => ({ version: dir, name: file.slice(0, -'.op'.length), path: `${fixturesDir}${dir}/${file}` })),
  );

/**
 * How a page is compared with its saved picture.
 *
 * `scale: 'device'` keeps both screen pixels to the point. Left out, the
 * picture is quietly taken at one, whatever the screen is set to.
 *
 * `threshold` is how far one pixel's colour may be off before it counts as
 * different, from 0 to 1. Playwright's own setting is 0.2, which calls a pale
 * yellow band on a pale grey page the same colour as no band at all.
 *
 * `maxDiffPixels` is how many pixels may count as different. The smallest
 * thing on any fixture page, a dot of class ink, covers several times this.
 *
 * This is deliberately tight. The tests at the end of fixtures.spec.ts take each
 * object away in turn and require the check to fail, so if any of this is
 * ever loosened too far, they say so.
 */
export const PICTURE = { scale: 'device', threshold: 0.01, maxDiffPixels: 4 } as const;

export const MODES = ['prep', 'teach'] as const;
export type Mode = (typeof MODES)[number];

export const pictureName = (fixture: { version: string; name: string }, pageNumber: number, mode: Mode): string =>
  `${fixture.version}-${fixture.name}-page-${pageNumber}-${mode}`;

/**
 * Requires a picture from the tool to be the same as one from the app, as
 * closely as the app's own pages must match their saved pictures.
 *
 * The app's picture is put where Playwright looks for a saved one, in a folder
 * beside the test's file that is not kept, so that a difference is reported
 * the usual way, with both pictures and what differs between them.
 */
export function expectSamePicture(testInfo: TestInfo, fromTheTool: Buffer, fromTheApp: Buffer, name: string): void {
  const path = testInfo.snapshotPath(`${name}.png`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, fromTheApp);
  expect(fromTheTool, name).toMatchSnapshot(`${name}.png`, { threshold: PICTURE.threshold, maxDiffPixels: PICTURE.maxDiffPixels });
}
