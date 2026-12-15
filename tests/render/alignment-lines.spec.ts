import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { writeLessonFile } from '../../src/format';
import type { Lesson } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { dragOnPage, openLessonFile, pointOnScreen, selectedIds, teach, undoButton } from './helpers/page';

/**
 * Alignment lines, with the Select tool, while preparing: a drag that comes near to lining up with
 * something that stays where it is, or with the page, is pulled the rest of the way, and a line
 * shows what it is lined up with. Command held leaves the drag where the pointer has it.
 *
 * The page is drawn a little bigger than its points here, so the reach of six pixels is about five points.
 */

/**
 * One page. A box `o1`, a box `o2` down and to the right of it, a small box `o3` further down and
 * right, and a box `o4` turned 30 degrees, which covers the rectangle from 80, 400 to 186.6, 484.6.
 * And a stroke of ink `o9`, to the right, from 200 to 230 down the page.
 * No two of them line up in any way. Everything is in the top of the page, which is all of a
 * portrait page that shows without scrolling.
 */
function lesson(): Lesson {
  const look = { fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Lines',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 100, y: 100, width: 120, height: 50, ...look, label: 'A' },
          { id: 'o2', type: 'shape', layer: 'middle', z: 1, shape: 'rect', x: 300, y: 300, width: 80, height: 60, ...look, label: 'B' },
          { id: 'o3', type: 'shape', layer: 'middle', z: 2, shape: 'rect', x: 400, y: 440, width: 60, height: 40, ...look, label: 'C' },
          { id: 'o4', type: 'shape', layer: 'middle', z: 3, shape: 'rect', x: 100, y: 400, width: 100, height: 40, ...look, label: 'Turned', rotation: 30 },
          { id: 'o9', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 6, points: [[450, 200, 0.5], [500, 230, 0.5]] },
        ],
      },
    ],
  };
}

const element = (page: Page, id: string): Locator => page.locator(`[data-object-id="${id}"]`);
const lines = (page: Page): Locator => page.locator('.op-alignment-lines line');

/** Where an object is drawn from the lesson, in whole points. */
const placeOf = (page: Page, id: string): Promise<number[]> =>
  element(page, id).evaluate((drawn: HTMLElement) => [Math.round(parseFloat(drawn.style.left)), Math.round(parseFloat(drawn.style.top))]);

async function expectAt(page: Page, id: string, place: [number, number]): Promise<void> {
  await expect.poll(() => placeOf(page, id), id).toEqual(place);
}

/** How far an object is seen from where the lesson has it, in whole points: how far a drag under way has it. */
async function seenMovedBy(page: Page, id: string): Promise<[number, number]> {
  const [left, top] = await pointOnScreen(page, 0, 0);
  const scale = (await pointOnScreen(page, 1, 0))[0] - left;
  const box = (await element(page, id).boundingBox())!;
  const [x, y] = await placeOf(page, id);
  return [Math.round((box.x - left) / scale) - x!, Math.round((box.y - top) / scale) - y!];
}

/** Where each line that shows runs, in whole points: across the page at `x`, or down it at `y`, and from where to where. */
const shownLines = (page: Page): Promise<number[][]> =>
  lines(page).evaluateAll((all) => all.map((line) => ['x1', 'y1', 'x2', 'y2'].map((name) => Math.round(Number(line.getAttribute(name))))));

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Lines', writeLessonFile({ lesson: lesson(), assets: new Map() }));
  await expect(page.locator('.op-object[data-object-id]')).toHaveCount(5);
});

test.describe('a drag that comes near to lining up', () => {
  test('is pulled onto the edge of another object, with a line through both, and is left there', async ({ page }) => {
    // Its left edge would be at 302, two from the left edge of B.
    await dragOnPage(page, [[160, 125], [362, 205]], { release: false });
    expect(await seenMovedBy(page, 'o1')).toEqual([200, 80]);
    // Down the page at 300, from the top of A where it is shown to the bottom of B.
    expect(await shownLines(page)).toEqual([[300, 180, 300, 360]]);
    // Nothing is in the lesson yet.
    await expect(undoButton(page)).toBeDisabled();

    await page.mouse.up();
    await expect(lines(page)).toHaveCount(0);
    await expectAt(page, 'o1', [300, 180]);
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Move (⌘Z)');
  });

  test('is left alone when it is not near enough', async ({ page }) => {
    // Its left edge would be at 290, ten from the left edge of B, and nothing else of it is nearer to anything.
    await dragOnPage(page, [[160, 125], [350, 205]], { release: false });
    await expect(lines(page)).toHaveCount(0);
    await page.mouse.up();
    await expectAt(page, 'o1', [290, 180]);
  });

  test('is pulled to the middle of the page, with a line the whole way down it', async ({ page }) => {
    // The middle of B would be at 309, three from the middle of the page at 306.
    await dragOnPage(page, [[340, 330], [309, 230]], { release: false });
    expect(await shownLines(page)).toEqual([[306, 0, 306, 792]]);
    await page.mouse.up();
    await expectAt(page, 'o2', [266, 200]);
  });

  test('is not pulled while Command is held, pressed or let go at any time with the pointer still', async ({ page }) => {
    await page.keyboard.down('Meta');
    await dragOnPage(page, [[160, 125], [362, 205]], { release: false });
    await expect(lines(page)).toHaveCount(0);
    expect(await seenMovedBy(page, 'o1')).toEqual([202, 80]);

    await page.keyboard.up('Meta');
    await expect(lines(page)).toHaveCount(1);
    expect(await seenMovedBy(page, 'o1')).toEqual([200, 80]);

    await page.keyboard.down('Meta');
    await expect(lines(page)).toHaveCount(0);
    await page.mouse.up();
    await page.keyboard.up('Meta');
    await expectAt(page, 'o1', [302, 180]);
  });

  test('is pulled by the box round everything dragged, and never to one of the things dragged', async ({ page }) => {
    await element(page, 'o1').click();
    await element(page, 'o2').click({ modifiers: ['Shift'] });
    expect(await selectedIds(page)).toEqual(['o1', 'o2']);

    // Together they run from 100 to 380 across. The right of that would be at 398, two from the left edge of C.
    // Down, the top of A would come to 297: three from where B was, which is being dragged too and pulls nothing.
    await dragOnPage(page, [[160, 125], [178, 322]], { release: false });
    expect(await shownLines(page)).toEqual([[400, 297, 400, 557]]);
    await page.mouse.up();
    await expectAt(page, 'o1', [120, 297]);
    await expectAt(page, 'o2', [320, 497]);
  });

  test('is pulled by the rectangle a turned object covers', async ({ page }) => {
    // Turned, it covers from 80 across. That would come to 98, two from the left edge of A.
    await dragOnPage(page, [[133, 442], [151, 242]], { release: false });
    // Down the page at 100, from the top of A to the bottom of the rectangle it covers where it is shown.
    expect(await shownLines(page)).toEqual([[100, 100, 100, 285]]);
    await page.mouse.up();
    await expectAt(page, 'o4', [120, 200]);
  });

  test('pulls a copy dragged with Option onto the object it is a copy of, which stays', async ({ page }) => {
    await page.keyboard.down('Alt');
    // The copy would be three to the right of A, straight below it.
    await dragOnPage(page, [[160, 125], [163, 225]], { release: false });
    expect(await shownLines(page)).toEqual([[100, 100, 100, 250], [160, 100, 160, 250], [220, 100, 220, 250]]);
    await page.mouse.up();
    await page.keyboard.up('Alt');
    await expectAt(page, 'o1', [100, 100]);
    await expectAt(page, 'o10', [100, 200]);
  });

  test('still leaves a copy when Option and a drag go only a little way, beside what it is a copy of and never on it', async ({ page }) => {
    await page.keyboard.down('Alt');
    // Three across and two down: near enough to be pulled back both ways, which would leave nothing.
    await dragOnPage(page, [[160, 125], [163, 127]], { release: false });
    // Lined up with A down the page, and as far across as it was dragged.
    expect(await shownLines(page)).toEqual([[100, 100, 223, 100], [100, 125, 223, 125], [100, 150, 223, 150]]);
    await page.mouse.up();
    await page.keyboard.up('Alt');
    await expect(page.locator('.op-object[data-object-id]')).toHaveCount(6);
    await expectAt(page, 'o1', [100, 100]);
    await expectAt(page, 'o10', [103, 100]);
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Duplicate (⌘Z)');
  });

  test('is never pulled to a stroke of ink, though a stroke that is dragged is pulled to other things', async ({ page }) => {
    // The top of A would be at 202, two from the top of the stroke, and nothing else is near.
    await dragOnPage(page, [[160, 125], [170, 227]], { release: false });
    await expect(lines(page)).toHaveCount(0);
    await page.mouse.up();
    await expectAt(page, 'o1', [110, 202]);

    // The stroke, dragged until its top is two from the top of B.
    await dragOnPage(page, [[475, 215], [475, 313]], { release: false });
    await expect(lines(page)).not.toHaveCount(0);
    await page.mouse.up();
  });

  test('shows no line once the drag is dropped with Esc, and moves nothing', async ({ page }) => {
    await dragOnPage(page, [[160, 125], [362, 205]], { release: false });
    await expect(lines(page)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(lines(page)).toHaveCount(0);
    await page.mouse.up();
    await expectAt(page, 'o1', [100, 100]);
  });

  test('is not pulled by the arrow keys, which move by their own steps', async ({ page }) => {
    await element(page, 'o2').click();
    // Four steps of a point leave its left edge at 304, two from the middle of the page, and there it stays.
    for (let press = 0; press < 4; press++) await page.keyboard.press('ArrowRight');
    await expect(lines(page)).toHaveCount(0);
    await expectAt(page, 'o2', [304, 300]);
  });

  test('is not pulled while teaching, where a drag is the class’s', async ({ page }) => {
    await teach(page);
    await dragOnPage(page, [[160, 125], [362, 205]], { release: false });
    await expect(lines(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(lines(page)).toHaveCount(0);
  });
});
