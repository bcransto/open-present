import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { Lesson, Page as LessonPage } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { openLessonFile, sheet, teach, turnToPage } from './helpers/page';
import { boundsOf } from '../../src/model';
import { drawnBoxes, whatIsOnThePage } from './helpers/seen';

/**
 * Opens every fixture lesson in the app and checks each page two ways, in
 * Prep and in Teach:
 *
 *   - a picture of the page, against one saved earlier;
 *   - a list of every object as drawn (its place, size, colours and type),
 *     against one saved earlier, compared exactly.
 *
 * It also checks that each object is drawn in the box the model works out for
 * it without a screen, which is what aligning, and later resizing, go by.
 *
 * A fixture is a `.op` file kept from each format version, so this proves that
 * old files still open and still look the same.
 *
 * What was saved is in fixtures.spec.ts-snapshots/, one set for each operating
 * system, because text is drawn with the system's own fonts. After a change
 * that is meant to alter how pages look, make new ones with:
 *
 *   npm run pictures
 *
 * That only makes them for the system it runs on. The ones for Linux, which
 * the checks on GitHub use, come from a run there: see the README.
 *
 * The last group of tests here checks these two checks themselves. See there.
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

// Tall enough that a whole portrait page is in view, so the picture is of all
// of it, and at two screen pixels to the point, as on the Mac's own display.
test.use({ viewport: { width: 1100, height: 1400 }, deviceScaleFactor: 2 });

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
 * This is deliberately tight. The tests at the end of this file take each
 * object away in turn and require the check to fail, so if any of this is
 * ever loosened too far, they say so.
 */
const PICTURE = { scale: 'device', threshold: 0.01, maxDiffPixels: 4 } as const;

/**
 * How far a drawn box can be from where the lesson says it is, in points. The
 * browser lays things out on a grid of sixty-fourths of a pixel, so a place
 * such as 32.4643 is drawn at 32.4531. The lesson's own number is the true one.
 */
const SNAP = 1 / 64 + 0.001;

const MODES = ['prep', 'teach'] as const;
type Mode = (typeof MODES)[number];

const pictureName = (fixture: { version: string; name: string }, pageNumber: number, mode: Mode): string =>
  `${fixture.version}-${fixture.name}-page-${pageNumber}-${mode}`;

/** Shows one page of the lesson that is open, in Prep or Teach, and waits until it is fully drawn. */
async function showPage(page: Page, lessonPage: LessonPage, number: number, total: number, mode: Mode): Promise<void> {
  await turnToPage(page, number, total);
  if (mode === 'teach') await teach(page);
  await expect(sheet(page)).toHaveAttribute('data-page-id', lessonPage.id);
  if (lessonPage.background) await expect(page.locator('canvas.op-background')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  // The whole page is in view, so nothing of it is left out of the picture.
  const box = (await sheet(page).boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(1400);
}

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
      await openLessonFile(page, fixture.name, bytes);
    });

    test('opens with no warning, and with nothing marked as changed', async ({ page }) => {
      await expect(page.getByRole('status')).toHaveText(`1 / ${pages.length}`);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.locator('header .state')).toHaveCount(0);
    });

    for (const [index, lessonPage] of pages.entries()) {
      for (const mode of MODES) {
        test(`page ${index + 1} in ${mode} looks as it did when saved`, async ({ page }) => {
          await showPage(page, lessonPage, index + 1, pages.length, mode);
          await expect(sheet(page)).toHaveScreenshot(`${pictureName(fixture, index + 1, mode)}.png`, PICTURE);
        });

        test(`page ${index + 1} in ${mode} has every object where it was, as it was`, async ({ page }) => {
          await showPage(page, lessonPage, index + 1, pages.length, mode);
          expect(await whatIsOnThePage(page)).toMatchSnapshot(`${pictureName(fixture, index + 1, mode)}.txt`);
        });
      }

      test(`page ${index + 1} has every object drawn in the box the model works out for it`, async ({ page }) => {
        await showPage(page, lessonPage, index + 1, pages.length, 'prep');
        const drawn = await drawnBoxes(page);

        for (const object of lessonPage.objects) {
          const onScreen = drawn[object.id]!;
          // The size of text is the one thing the model has to be told, so it is
          // told what the screen shows. Everything else it works out for itself.
          const box = boundsOf(object, lessonPage, () => ({ width: onScreen.width, height: onScreen.height }))!;
          for (const side of ['left', 'top', 'width', 'height'] as const) {
            const apart = Math.abs(onScreen[side] - box[side]);
            expect(apart, `${object.id} ${side}: drawn at ${onScreen[side]}, worked out as ${box[side]}`).toBeLessThan(SNAP);
          }
        }
      });
    }
  });
}

/**
 * The two checks above, checked. Each test here opens a fixture with one
 * thing wrong and requires the comparison with what was saved to FAIL.
 *
 * Every object and every stroke of class ink on every fixture page is taken
 * away in turn, so nothing on those pages is too small to be seen. More tests
 * change an object without removing it.
 *
 * The list of objects must notice every one of them. The picture must notice
 * all but the finest: an edge that moves by less than a screen pixel or so is
 * taken for smoothing and passed, which is why the list exists.
 *
 * This is here because the picture check was once loose enough to pass a page
 * with its heading deleted, and nothing said so.
 */
test.describe('a damaged lesson is noticed:', () => {
  type Change = (lesson: Lesson) => void;

  const pageOf = (lesson: Lesson, pageId: string): LessonPage => lesson.pages.find((page) => page.id === pageId)!;

  const withoutObject =
    (pageId: string, id: string): Change =>
    (lesson) => {
      const page = pageOf(lesson, pageId);
      page.objects = page.objects.filter((object) => object.id !== id);
      // Nothing may be left pointing at an object that is gone.
      for (const object of lesson.pages.flatMap((each) => each.objects)) {
        if (object.onTap) object.onTap = { ...object.onTap, toggle: object.onTap.toggle.filter((target) => target !== id) };
      }
    };

  const withoutClassInk =
    (pageId: string, id: string): Change =>
    (lesson) => {
      const page = pageOf(lesson, pageId);
      page.classInk = page.classInk.filter((stroke) => stroke.id !== id);
    };

  const withObjectChanged =
    (pageId: string, id: string, fields: Record<string, unknown>): Change =>
    (lesson) => {
      Object.assign(pageOf(lesson, pageId).objects.find((object) => object.id === id)!, fields);
    };

  /**
   * Opens a fixture with a change made to it and requires both checks to fail.
   *
   * @param tooFineForAPicture the change is one the picture check cannot be expected to see
   */
  async function expectToBeNoticed(
    page: Page,
    fixtureName: string,
    pageId: string,
    change: Change,
    tooFineForAPicture = false,
  ): Promise<void> {
    const fixture = fixtures.find((candidate) => candidate.name === fixtureName)!;
    const file = readLessonFile(new Uint8Array(readFileSync(fixture.path)));
    change(file.lesson);
    const pages = file.lesson.pages;
    const index = pages.findIndex((candidate) => candidate.id === pageId);
    const saved = pictureName(fixture, index + 1, 'prep');

    await fakeDisk(page);
    await page.goto('./');
    await openLessonFile(page, fixture.name, writeLessonFile(file));
    await showPage(page, pages[index]!, index + 1, pages.length, 'prep');

    expect(await whatIsOnThePage(page), 'the list of objects').not.toMatchSnapshot(`${saved}.txt`);
    if (!tooFineForAPicture) await expect(sheet(page), 'the picture').not.toHaveScreenshot(`${saved}.png`, PICTURE);
  }

  for (const fixture of fixtures) {
    const pages = readLessonFile(new Uint8Array(readFileSync(fixture.path))).lesson.pages;
    for (const [index, lessonPage] of pages.entries()) {
      const where = `${fixture.name} page ${index + 1}`;
      for (const object of lessonPage.objects) {
        test(`${where} without object ${object.id}`, async ({ page }) => {
          await expectToBeNoticed(page, fixture.name, lessonPage.id, withoutObject(lessonPage.id, object.id));
        });
      }
      for (const stroke of lessonPage.classInk) {
        test(`${where} without class ink ${stroke.id}`, async ({ page }) => {
          await expectToBeNoticed(page, fixture.name, lessonPage.id, withoutClassInk(lessonPage.id, stroke.id));
        });
      }
    }
  }

  // Changes that leave every object in place. All are to the first page of the
  // fixture that holds one of everything.
  const changes: Array<{ name: string; id: string; fields: Record<string, unknown>; tooFineForAPicture?: true }> = [
    { name: 'a button moved three points', id: 'o5', fields: { x: 103 } },
    { name: 'a heading in another colour', id: 'o2', fields: { color: '#0b6e8f' } },
    { name: 'italic text made upright', id: 'o3', fields: { italic: false } },
    { name: 'text aligned the other way', id: 'o4', fields: { align: 'left' } },
    { name: 'text one point larger', id: 'o3', fields: { fontSize: 15 } },
    { name: 'an outline two points thinner', id: 'o7', fields: { strokeWidth: 1 } },
    { name: 'a fill a shade lighter', id: 'o1', fields: { fill: '#fdf4d4' } },
    { name: 'a label taken off a shape', id: 'o12', fields: { label: undefined } },
    { name: 'ink in a thinner pen', id: 'o10', fields: { width: 3 } },
    { name: 'an object no longer hidden at the start', id: 'o6', fields: { hidden: undefined } },
    { name: 'a highlighter moved to the layer under the text', id: 'o11', fields: { layer: 'base' } },
    { name: 'an outline one point thinner', id: 'o7', fields: { strokeWidth: 2 }, tooFineForAPicture: true },
    { name: 'a button moved a tenth of a point', id: 'o5', fields: { x: 100.1 }, tooFineForAPicture: true },
    { name: 'a box a tenth of a point wider', id: 'o1', fields: { width: 430.1 }, tooFineForAPicture: true },
  ];
  for (const change of changes) {
    test(change.name, async ({ page }) => {
      const altered = withObjectChanged('p1', change.id, change.fields);
      await expectToBeNoticed(page, 'all-objects', 'p1', altered, change.tooFineForAPicture);
    });
  }
});
