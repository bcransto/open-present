import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { Lesson, Page as LessonPage } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { openLessonFile, sheet, teach, turnToPage } from './helpers/page';
import { MODES, PICTURE, fixtures, pictureName } from './helpers/pictures';
import type { Mode } from './helpers/pictures';
import { boundsOf, isClassInk, rotationOf } from '../../src/model';
import { SIDES, drawnBoxes, drawnWithin, whatIsOnThePage } from './helpers/seen';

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
// Tall enough that a whole portrait page is in view, so the picture is of all
// of it, and at two screen pixels to the point, as on the Mac's own display.
test.use({ viewport: { width: 1100, height: 1400 }, deviceScaleFactor: 2 });

/** Shows one page of the lesson that is open, in Prep or Teach, and waits until it is fully drawn. */
async function showPage(page: Page, lessonPage: LessonPage, number: number, total: number, mode: Mode): Promise<void> {
  await turnToPage(page, number, total);
  if (mode === 'teach') await teach(page);
  await expect(sheet(page)).toHaveAttribute('data-page-id', lessonPage.id);
  if (lessonPage.background) await expect(page.locator('canvas.op-background')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  // Every picture on the page has its file drawn. One with no file to draw has no img to wait for.
  const pending = (): Promise<number> =>
    page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.op-image img')].filter((img) => !img.complete || img.naturalWidth === 0).length);
  await expect.poll(pending, 'every picture is drawn').toBe(0);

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

        // Class ink is drawn all together, apart from the objects, and has no box of its own on screen.
        for (const object of lessonPage.objects.filter((each) => !isClassInk(each))) {
          const onScreen = drawn[object.id]!;
          // The size of text is the one thing the model has to be told, so it is
          // told what the screen shows. Everything else it works out for itself.
          // Where its words are in its box is not asked for here: a box is the box, wherever they are.
          const box = boundsOf(object, lessonPage, () => ({ ...onScreen.own, words: { left: 0, width: onScreen.own.width } }))!;
          for (const side of SIDES) {
            const apart = Math.abs(onScreen[side] - box[side]);
            expect(apart, `${object.id} ${side}: drawn at ${onScreen[side]}, worked out as ${box[side]}`).toBeLessThan(drawnWithin(side, rotationOf(object)));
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
 * Every object on every fixture page, every stroke of class ink among them,
 * is taken away in turn, so nothing on those pages is too small to be seen. More tests
 * change an object without removing it: a look, an angle, a picture's file, a polygon's corners.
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
    fixture: (typeof fixtures)[number],
    pageId: string,
    change: Change,
    tooFineForAPicture = false,
  ): Promise<void> {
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
      const where = `${fixture.version} ${fixture.name} page ${index + 1}`;
      for (const object of lessonPage.objects) {
        test(`${where} without object ${object.id}`, async ({ page }) => {
          await expectToBeNoticed(page, fixture, lessonPage.id, withoutObject(lessonPage.id, object.id));
        });
      }
    }
  }

  // Changes that leave every object in place. All are to the first page of the
  // first fixture that holds one of everything.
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
      await expectToBeNoticed(page, fixtures.find((fixture) => fixture.name === 'all-objects')!, 'p1', altered, change.tooFineForAPicture);
    });
  }

  // Changes to an angle alone, on the fixture of turned objects.
  const turns: Array<{ name: string; id: string; fields: Record<string, unknown>; tooFineForAPicture?: true }> = [
    { name: 'a turned rectangle turned five degrees further', id: 'o2', fields: { rotation: 35 } },
    { name: 'a turned ellipse set upright', id: 'o3', fields: { rotation: undefined } },
    { name: 'turned text turned the other way up', id: 'o4', fields: { rotation: 270 } },
    { name: 'text that is upside down set upright', id: 'o5', fields: { rotation: undefined } },
    { name: 'a turned button turned a tenth of a degree', id: 'o6', fields: { rotation: 12.1 }, tooFineForAPicture: true },
    { name: 'turned ink turned five degrees further', id: 'o11', fields: { rotation: 45 } },
    { name: 'turned ink set as it was drawn', id: 'o11', fields: { rotation: undefined } },
    { name: 'a highlighter stood on end laid level again', id: 'o12', fields: { rotation: undefined } },
    { name: 'turned ink turned a tenth of a degree', id: 'o11', fields: { rotation: 40.1 }, tooFineForAPicture: true },
  ];
  for (const turn of turns) {
    test(turn.name, async ({ page }) => {
      const altered = withObjectChanged('p1', turn.id, turn.fields);
      await expectToBeNoticed(page, fixtures.find((fixture) => fixture.name === 'turned')!, 'p1', altered, turn.tooFineForAPicture);
    });
  }

  // Changes to a picture that leave it in place, on the fixture of pictures.
  const pictures = fixtures.find((fixture) => fixture.name === 'pictures')!;
  const filesIn = (page: LessonPage): string[] => page.objects.flatMap((object) => ('asset' in object ? [String(object.asset)] : []));
  // The files on its first page, each once, in the order they are first placed: the four-coloured PNG, then the SVG.
  const [quarters, ring] = [...new Set(filesIn(readLessonFile(new Uint8Array(readFileSync(pictures.path))).lesson.pages[0]!))] as [string, string];
  const altered: Array<{ name: string; id: string; fields: Record<string, unknown>; tooFineForAPicture?: true }> = [
    { name: 'a picture showing another file of the lesson’s', id: 'o2', fields: { asset: ring } },
    { name: 'a turned picture showing another file', id: 'o5', fields: { asset: quarters } },
    { name: 'a picture whose file is not in the lesson', id: 'o7', fields: { asset: 'assets/0a1b2c.png' } },
    { name: 'a picture of a type that is not drawn', id: 'o4', fields: { asset: ring.replace(/svg$/, 'tiff') } },
    { name: 'a picture squashed by ten points', id: 'o2', fields: { height: 110 } },
    { name: 'a picture moved three points', id: 'o4', fields: { x: 63 } },
    { name: 'a turned picture turned five degrees further', id: 'o3', fields: { rotation: 25 } },
    { name: 'a turned picture set upright', id: 'o5', fields: { rotation: undefined } },
    { name: 'a picture no longer hidden at the start', id: 'o9', fields: { hidden: undefined } },
    { name: 'a picture brought from under the words to over them', id: 'o11', fields: { layer: 'upper' } },
    { name: 'a picture a tenth of a point wider', id: 'o2', fields: { width: 160.1 }, tooFineForAPicture: true },
    { name: 'a turned picture turned a tenth of a degree', id: 'o3', fields: { rotation: 20.1 }, tooFineForAPicture: true },
  ];
  for (const change of altered) {
    test(change.name, async ({ page }) => {
      await expectToBeNoticed(page, pictures, 'p1', withObjectChanged('p1', change.id, change.fields), change.tooFineForAPicture);
    });
  }

  // Changes to a polygon that leave it in place, on the fixture of polygons.
  const polygons = fixtures.find((fixture) => fixture.name === 'polygons')!;
  const reshaped: Array<{ name: string; id: string; fields: Record<string, unknown>; tooFineForAPicture?: true }> = [
    // The corner that points inward is moved within the box around the others, which stays the box it was.
    { name: 'a polygon with a corner moved inside its own box', id: 'o4', fields: { points: [[400, 100], [560.5, 150.25], [400, 200.5], [470.75, 150.25]] } },
    { name: 'a polygon with a corner taken away', id: 'o4', fields: { points: [[400, 100], [560.5, 150.25], [400, 200.5]] } },
    { name: 'a hexagon made a square in the same box', id: 'o3', fields: { points: [[220, 100], [360, 100], [360, 200], [220, 200]] } },
    { name: 'a polygon with its corners in another order, so that its sides cross', id: 'o16', fields: { points: [[350, 570], [450, 640], [430, 560], [370, 660]] } },
    { name: 'a flipped polygon flipped back', id: 'o7', fields: { points: [[360, 250], [460, 370], [360, 370]] } },
    { name: 'a turned polygon turned five degrees further', id: 'o5', fields: { rotation: 35 } },
    { name: 'a turned polygon set upright', id: 'o5', fields: { rotation: undefined } },
    { name: 'a polygon turned and flipped, turned the way it was before the flip', id: 'o12', fields: { rotation: 30 } },
    { name: 'a polygon with no fill given one', id: 'o8', fields: { fill: '#fde2de' } },
    { name: 'a polygon with no outline given one', id: 'o9', fields: { stroke: '#1c2530', strokeWidth: 2 } },
    { name: 'a polygon with nothing to see given an outline', id: 'o13', fields: { stroke: '#1c2530', strokeWidth: 1 } },
    { name: 'a polygon’s outline two points thinner', id: 'o14', fields: { strokeWidth: 4 } },
    { name: 'a polygon’s fill a shade lighter', id: 'o3', fields: { fill: '#fdf4d4' } },
    { name: 'a polygon no longer hidden at the start', id: 'o10', fields: { hidden: undefined } },
    { name: 'a polygon brought from under another to over it', id: 'o16', fields: { layer: 'upper' } },
    { name: 'a polygon moved three points', id: 'o2', fields: { points: [[123, 100], [183, 200], [63, 200]] } },
    { name: 'a polygon with a corner moved a tenth of a point', id: 'o4', fields: { points: [[400, 100], [560.5, 150.25], [400, 200.5], [450.85, 150.25]] }, tooFineForAPicture: true },
    { name: 'a turned polygon turned a tenth of a degree', id: 'o5', fields: { rotation: 30.1 }, tooFineForAPicture: true },
  ];
  for (const change of reshaped) {
    test(change.name, async ({ page }) => {
      await expectToBeNoticed(page, polygons, 'p1', withObjectChanged('p1', change.id, change.fields), change.tooFineForAPicture);
    });
  }

  // Changes to the marks on a box's words that leave the words as they were, on the fixture of formatted words.
  const formatted = fixtures.find((fixture) => fixture.name === 'formatted')!;
  const marked: Array<{ name: string; id: string; fields: Record<string, unknown> }> = [
    { name: 'a bold word made plain', id: 'o8', fields: { runs: undefined } },
    { name: 'an italic word made upright in a bold box', id: 'o1', fields: { runs: undefined } },
    { name: 'an underline taken off a word', id: 'o7', fields: { runs: undefined } },
    { name: 'an underlined word made bold instead', id: 'o7', fields: { runs: [{ start: 2, end: 7, bold: true }] } },
    { name: 'a letter below the line set on it', id: 'o3', fields: { runs: [{ start: 9, end: 10, shift: 'super' }] } },
    { name: 'a letter above the line set below it', id: 'o3', fields: { runs: [{ start: 1, end: 2, shift: 'sub' }, { start: 9, end: 10, shift: 'sub' }] } },
    { name: 'bold that stops a letter sooner', id: 'o5', fields: { runs: [{ start: 5, end: 13, bold: true }] } },
    { name: 'an underline that starts after the emoji and not on it', id: 'o6', fields: { runs: [{ start: 0, end: 5, bold: true }, { start: 7, end: 13, underline: true }] } },
  ];
  for (const change of marked) {
    test(change.name, async ({ page }) => {
      await expectToBeNoticed(page, formatted, 'p1', withObjectChanged('p1', change.id, change.fields));
    });
  }

  // Changes to the web links on a box's words that leave the words as they were, on the fixture of links on words.
  // A link that opens another page is not among them: nothing drawn says where a link goes. The fixture's own test reads that.
  const wordLinks = fixtures.find((fixture) => fixture.name === 'word-links')!;
  const linked: Array<{ name: string; id: string; fields: Record<string, unknown> }> = [
    { name: 'a link taken off a word', id: 'o3', fields: { runs: undefined } },
    { name: 'a link that stops a letter sooner', id: 'o4', fields: { runs: [{ start: 19, end: 23, link: 'http://example.org/a/page?of=it#here' }] } },
    { name: 'a link that stops at the end of its line and does not go on to the next', id: 'o5', fields: { runs: [{ start: 17, end: 26, link: 'https://example.com/heat' }] } },
    { name: 'a link that starts after the emoji and not on it', id: 'o6', fields: { runs: [{ start: 0, end: 5, link: 'https://example.com/heat' }, { start: 7, end: 13, link: 'https://example.org/light' }] } },
    { name: 'a linked word made bold and no link', id: 'o9', fields: { runs: [{ start: 27, end: 36, bold: true }] } },
  ];
  for (const change of linked) {
    test(change.name, async ({ page }) => {
      await expectToBeNoticed(page, wordLinks, 'p1', withObjectChanged('p1', change.id, change.fields));
    });
  }

  // Changes to the colors on a box's words that leave the words as they were, on the fixture of colors on words.
  const wordColors = fixtures.find((fixture) => fixture.name === 'word-colors')!;
  const colored: Array<{ name: string; id: string; fields: Record<string, unknown> }> = [
    { name: 'a color taken off a word', id: 'o2', fields: { runs: undefined } },
    { name: 'a word given another color', id: 'o4', fields: { runs: [{ start: 19, end: 25, color: '#0b6e8f' }] } },
    { name: 'a color that stops a letter sooner', id: 'o4', fields: { runs: [{ start: 19, end: 24, color: '#6b3fa0' }] } },
    { name: 'a color that stops at the end of its line and does not go on to the next', id: 'o5', fields: { runs: [{ start: 18, end: 27, color: '#c0392b' }] } },
    { name: 'a color taken off a linked word, which is then a link’s color', id: 'o8', fields: { runs: [{ start: 2, end: 10, link: 'https://example.com/heat' }, { start: 18, end: 35, link: 'https://example.com/heat' }] } },
    { name: 'a linked word in a colored box that loses the color it holds of its own', id: 'o10', fields: { runs: [{ start: 18, end: 26, color: '#c0392b' }, { start: 33, end: 42, link: 'https://example.com/heat' }] } },
    { name: 'a box whose color is changed back with its words left as they were', id: 'o9', fields: { color: '#1c2530' } },
  ];
  for (const change of colored) {
    test(change.name, async ({ page }) => {
      await expectToBeNoticed(page, wordColors, 'p1', withObjectChanged('p1', change.id, change.fields));
    });
  }
});
