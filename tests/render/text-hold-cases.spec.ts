import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { writeLessonFile } from '../../src/format';
import type { Lesson, LessonObject } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { dragOnPage, openLessonFile, pointOnScreen, selectedIds, teach, wordsOf } from './helpers/page';

/**
 * More of where a text box is held: the cases `text-hold.spec.ts` has no room
 * for on its one page. Wrapped paragraphs, several lines set in the middle, a
 * locked box, a box that is a button, a box in a group, a turned box under a
 * box dragged to select, and a single letter, which is held by more than itself.
 */

const PARAGRAPH = 'Kinetic energy is the energy an object has because it is moving, and the faster it moves the more of it there is to pass on.';

/**
 * One page.
 *
 *   o1 to o3  the same paragraph wrapped in boxes 306 wide from 50 across, set to the left, the middle and the right
 *   o4        two short lines set in the middle of a box 306 wide from (50, 380)
 *   o5        "Locked", locked, a button that shows o6
 *   o7        "Tap me", a button that shows o8, at the top of the page, which is in view while teaching
 *   o9, o10   a rectangle and "Grouped", in one group
 *   o11       "Down", in a box 200 wide turned a quarter turn about (560, 60): it runs down the page to 260
 *   o12       "?", one letter in a box 80 wide from (500, 10), a button that shows o8 too
 */
function lesson(): Lesson {
  const words = { fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  const wrapped = { type: 'text', layer: 'middle', x: 50, width: 306, text: PARAGRAPH, ...words, fontSize: 14 } as const;
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Holding more',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { ...wrapped, id: 'o1', z: 0, y: 40 },
          { ...wrapped, id: 'o2', z: 1, y: 150, align: 'center' },
          { ...wrapped, id: 'o3', z: 2, y: 260, align: 'right' },
          { id: 'o4', type: 'text', layer: 'middle', z: 3, x: 50, y: 380, width: 306, text: 'One\nTwo three', ...words, align: 'center' },
          { id: 'o5', type: 'text', layer: 'middle', z: 4, x: 50, y: 450, width: 306, text: 'Locked', ...words, locked: true, onTap: { toggle: ['o6'] } },
          { id: 'o6', type: 'text', layer: 'middle', z: 5, x: 420, y: 450, width: 60, autoWidth: true, text: 'Shown', ...words, hidden: true },
          { id: 'o7', type: 'text', layer: 'middle', z: 6, x: 50, y: 10, width: 306, text: 'Tap me', ...words, onTap: { toggle: ['o8'] } },
          { id: 'o8', type: 'text', layer: 'middle', z: 7, x: 420, y: 10, width: 60, autoWidth: true, text: 'Second', ...words, hidden: true },
          { id: 'o9', type: 'shape', layer: 'middle', z: 8, shape: 'rect', x: 50, y: 600, width: 60, height: 40, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5, group: 'g1' },
          { id: 'o10', type: 'text', layer: 'middle', z: 9, x: 130, y: 610, width: 306, text: 'Grouped', ...words, group: 'g1' },
          { id: 'o11', type: 'text', layer: 'middle', z: 10, x: 560, y: 60, width: 200, text: 'Down', ...words, rotation: 90 },
          { id: 'o12', type: 'text', layer: 'middle', z: 11, x: 500, y: 10, width: 80, text: '?', ...words, onTap: { toggle: ['o8'] } },
        ] as LessonObject[],
      },
    ],
  };
}

const element = (page: Page, id: string): Locator => page.locator(`[data-object-id="${id}"]`);

/** Clicks the page at a point, in points. */
async function clickAt(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.click(...(await pointOnScreen(page, x, y)));
}

/** Clicks the middle of something drawn, with the mouse itself, whatever is on top there. */
async function clickMiddleOf(page: Page, drawn: Locator): Promise<void> {
  const box = (await drawn.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test.use({ viewport: { width: 1280, height: 1100 } });

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Holding more', writeLessonFile({ lesson: lesson(), assets: new Map() }));
  await expect(page.locator('.op-object')).toHaveCount(12);
});

for (const [id, set] of [['o1', 'to the left'], ['o2', 'in the middle'], ['o3', 'to the right']] as const) {
  test(`the hold of a wrapped paragraph set ${set} is inside its box, and most of it`, async ({ page }) => {
    const box = (await element(page, id).boundingBox())!;
    const hold = (await wordsOf(element(page, id)).boundingBox())!;
    // The spaces that hang at the end of a wrapped line are measured past the box's edge. The hold is not.
    expect(hold.x).toBeGreaterThanOrEqual(box.x - 0.01);
    expect(hold.x + hold.width).toBeLessThanOrEqual(box.x + box.width + 0.01);
    expect(hold.width).toBeGreaterThan(box.width * 0.75);
    expect(hold.height).toBeCloseTo(box.height, 0);
  });
}

test('several lines set in the middle are held by one rectangle round them all, in the middle of the box', async ({ page }) => {
  const box = (await element(page, 'o4').boundingBox())!;
  const hold = (await wordsOf(element(page, 'o4')).boundingBox())!;
  expect(hold.x + hold.width / 2).toBeCloseTo(box.x + box.width / 2, 0);
  expect(hold.width).toBeLessThan(box.width / 2);
  expect(hold.height).toBeCloseTo(box.height, 0);
  // Beside the shorter first line, and inside the rectangle round both: the box is taken.
  await page.mouse.click(hold.x + 3, box.y + box.height / 4);
  expect(await selectedIds(page)).toEqual(['o4']);
  await page.keyboard.press('Escape');
  // To the left of both lines, in the empty part of the box: the page is.
  await page.mouse.click(box.x + 10, box.y + box.height / 2);
  expect(await selectedIds(page)).toEqual([]);
});

test('a locked text box takes no press by its words while preparing, and is still tapped by them while teaching', async ({ page }) => {
  await clickMiddleOf(page, wordsOf(element(page, 'o5')));
  expect(await selectedIds(page)).toEqual([]);
  await teach(page);
  await expect(element(page, 'o6')).toBeHidden();
  await clickMiddleOf(page, wordsOf(element(page, 'o5')));
  await expect(element(page, 'o6')).toBeVisible();
});

test('a text box that is a button is tapped on its words, and not on the empty part of its box', async ({ page }) => {
  await teach(page);
  // Inside its box, well to the right of its words.
  await clickAt(page, 300, 21);
  await expect(element(page, 'o8')).toBeHidden();
  await clickMiddleOf(page, wordsOf(element(page, 'o7')));
  await expect(element(page, 'o8')).toBeVisible();
});

test('a text box in a group brings its group when its words are pressed, and nothing when its empty part is', async ({ page }) => {
  await clickAt(page, 400, 621);
  expect(await selectedIds(page)).toEqual([]);
  await clickMiddleOf(page, wordsOf(element(page, 'o10')));
  expect(await selectedIds(page)).toEqual(['o10', 'o9']);
});

test('a box dragged to select takes a turned text box by its words, where they are drawn', async ({ page }) => {
  // The box runs down the page from 60 to 260, a line deep to the left of 560. Its words are at the top of that.
  await dragOnPage(page, [[525, 200], [575, 250]]);
  expect(await selectedIds(page)).toEqual([]);
  await dragOnPage(page, [[525, 62], [575, 90]]);
  expect(await selectedIds(page)).toEqual(['o11']);
});

test.describe('a single letter', () => {
  // A line of 18 point text is 22.5 deep, and the letter is held by a square of that: from 500 to 522.5 across.
  test('is picked up by a press just beside it, and not by one further along its box', async ({ page }) => {
    const letter = (await wordsOf(element(page, 'o12')).boundingBox())!;
    const points = (await pointOnScreen(page, 1, 0))[0] - (await pointOnScreen(page, 0, 0))[0];
    expect(letter.width / points).toBeCloseTo(22.5, 1);
    expect(letter.width).toBeCloseTo(letter.height, 1);
    // The question mark is some 9 points across. This is beside it, in the square.
    await clickAt(page, 518, 21);
    expect(await selectedIds(page)).toEqual(['o12']);
    await page.keyboard.press('Escape');
    await clickAt(page, 540, 21);
    expect(await selectedIds(page)).toEqual([]);
  });

  test('is taken by a box dragged beside it, as far as a press is', async ({ page }) => {
    await dragOnPage(page, [[530, 5], [570, 40]]);
    expect(await selectedIds(page)).toEqual([]);
    await dragOnPage(page, [[516, 5], [570, 40]]);
    expect(await selectedIds(page)).toEqual(['o12']);
  });

  test('that is a button is tapped just beside it while teaching', async ({ page }) => {
    await teach(page);
    await expect(element(page, 'o8')).toBeHidden();
    await clickAt(page, 518, 21);
    await expect(element(page, 'o8')).toBeVisible();
  });
});
