import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { readLessonFile } from '../../src/format';
import { fakeDisk, setDisk, writeDiskFile } from './helpers/disk';

/**
 * Opens every fixture lesson in the app and compares a picture of each page
 * with one saved earlier. A fixture is a `.op` file kept from each format
 * version, so this proves that old files still open and still look the same.
 *
 * The saved pictures are in fixtures.spec.ts-snapshots/, one set for each
 * operating system, because text is drawn with the system's own fonts. After
 * a change that is meant to alter how pages look, make new ones with:
 *
 *   npx playwright test fixtures --update-snapshots
 *
 * That only makes the pictures for the system it runs on. The ones for Linux,
 * which the checks on GitHub use, come from a run there: see the README.
 */
const fixturesDir = fileURLToPath(new URL('../fixtures/', import.meta.url));

const fixtures = readdirSync(fixturesDir)
  .filter((dir) => /^v\d+$/.test(dir))
  .sort()
  .flatMap((dir) =>
    readdirSync(`${fixturesDir}${dir}`)
      .filter((file) => file.endsWith('.op'))
      .sort()
      .map((file) => ({ version: dir, name: file.slice(0, -'.op'.length), path: `${fixturesDir}${dir}/${file}` })),
  );

// Tall enough that a whole portrait page is in view, so the picture is of all of it.
test.use({ viewport: { width: 1100, height: 1400 }, deviceScaleFactor: 1 });

test('there are fixtures to open', () => {
  expect(fixtures.length).toBeGreaterThan(0);
  for (const fixture of fixtures) expect(existsSync(fixture.path)).toBe(true);
});

for (const fixture of fixtures) {
  const bytes = new Uint8Array(readFileSync(fixture.path));
  const pages = readLessonFile(bytes).lesson.pages;

  test.describe(`${fixture.version} ${fixture.name}`, () => {
    test.beforeEach(async ({ page }) => {
      await fakeDisk(page);
      await page.goto('./');
      await writeDiskFile(page, `${fixture.name}.op`, bytes);
      await setDisk(page, { open: `${fixture.name}.op` });
      await page.keyboard.press('Meta+o');
      await expect(page.locator('header .name')).toHaveText(fixture.name);
    });

    test('opens with no warning, and with nothing marked as changed', async ({ page }) => {
      await expect(page.getByRole('status')).toHaveText(`1 / ${pages.length}`);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.locator('header .state')).toHaveCount(0);
    });

    for (const [index, lessonPage] of pages.entries()) {
      test(`page ${index + 1} looks as it did when saved`, async ({ page }) => {
        for (let turn = 0; turn < index; turn++) await page.keyboard.press('ArrowRight');
        await expect(page.getByRole('status')).toHaveText(`${index + 1} / ${pages.length}`);
        const sheet = page.locator('.op-page');
        await expect(sheet).toHaveAttribute('data-page-id', lessonPage.id);
        if (lessonPage.background) await expect(page.locator('canvas.op-background')).toBeVisible();
        await page.evaluate(() => document.fonts.ready);

        // The whole page is in view, so nothing of it is left out of the picture.
        const box = (await sheet.boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(1400);

        await expect(sheet).toHaveScreenshot(`${fixture.version}-${fixture.name}-page-${index + 1}.png`, {
          // Room for the last pixel of difference in how two machines smooth an edge,
          // and nowhere near enough for an object that moved, vanished or changed colour.
          maxDiffPixelRatio: 0.005,
        });
      });
    }
  });
}
