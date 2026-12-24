import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { Lesson } from '../../src/format';
import { fakeDisk, readDiskFile, setDisk, writeDiskFile } from './helpers/disk';
import { dragOnPage, openLessonFile, pointOnScreen, selectRows, selectedIds, teach, undoButton } from './helpers/page';

/**
 * Option and drag, with the Select tool, while preparing: the objects stay
 * where they are, and copies of them are dragged and left where the pointer
 * lets go. Whether Option is held is followed for as long as the drag lasts,
 * so pressing it or letting it go part-way changes a move into a copy and
 * back, and what shows on the page is always what letting go would leave.
 */

/**
 * One page. A button `o1` that shows its hidden answer `o2`, a box `o3`, a
 * locked box `o4`, and a line of words `o5`. Everything is in the top half of
 * the page, which is all of a portrait page that shows without scrolling.
 */
function lesson(): Lesson {
  const look = { fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
  const words = { fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Copies',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 100, y: 100, width: 120, height: 50, ...look, label: 'Reveal', onTap: { toggle: ['o2'] } },
          { id: 'o2', type: 'text', layer: 'middle', z: 1, x: 300, y: 110, width: 100, autoWidth: true, text: 'The answer', ...words, hidden: true },
          { id: 'o3', type: 'shape', layer: 'middle', z: 2, shape: 'rect', x: 100, y: 250, width: 120, height: 50, ...look, label: 'Other' },
          { id: 'o4', type: 'shape', layer: 'middle', z: 3, shape: 'rect', x: 300, y: 250, width: 120, height: 50, ...look, label: 'Locked', locked: true },
          { id: 'o5', type: 'text', layer: 'middle', z: 4, x: 100, y: 400, width: 100, autoWidth: true, text: 'Free words', ...words },
        ],
      },
    ],
  };
}

const element = (page: Page, id: string): Locator => page.locator(`[data-object-id="${id}"]`);
/** The objects of the lesson that are drawn. A copy being dragged is not one of them until it is let go. */
const objects = (page: Page): Locator => page.locator('.op-object[data-object-id]');
/** The copies shown under the pointer while a drag would leave copies. */
const shownCopies = (page: Page): Locator => page.locator('.op-overlay .op-object');
const notice = (page: Page): Locator => page.getByRole('alert');

/** Where an object is drawn from the lesson, in whole points. */
const placeOf = (page: Page, id: string): Promise<number[]> =>
  element(page, id).evaluate((drawn: HTMLElement) => [Math.round(parseFloat(drawn.style.left)), Math.round(parseFloat(drawn.style.top))]);

async function expectAt(page: Page, id: string, place: [number, number]): Promise<void> {
  await expect.poll(() => placeOf(page, id), id).toEqual(place);
}

/** Where something is seen on the page, in whole points, wherever the lesson says it is. */
async function seenAt(page: Page, drawn: Locator): Promise<[number, number]> {
  const [originX, originY] = await pointOnScreen(page, 0, 0);
  const scale = (await pointOnScreen(page, 1, 0))[0] - originX;
  const box = (await drawn.boundingBox())!;
  return [Math.round((box.x - originX) / scale), Math.round((box.y - originY) / scale)];
}

/**
 * Drags on the page through these places, in points, with Option held from before the press.
 *
 * @param options.command hold Command too, so that the copy is pulled into line with nothing: see `dragOnPage`
 */
async function optionDrag(page: Page, points: Array<[number, number]>, options: { release?: boolean; command?: boolean } = {}): Promise<void> {
  await page.keyboard.down('Alt');
  await dragOnPage(page, points, options);
  if (options.release !== false) await page.keyboard.up('Alt');
}

/** Saves the lesson in the window, to the file it was opened from, and reads back what was written. */
async function saved(page: Page): Promise<Lesson> {
  await page.keyboard.press('Meta+s');
  await expect(page.locator('header .state')).toHaveCount(0);
  return readLessonFile((await readDiskFile(page, 'Copies.op'))!).lesson;
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Copies', writeLessonFile({ lesson: lesson(), assets: new Map() }));
  await expect(objects(page)).toHaveCount(5);
});

test.describe('Option and drag', () => {
  test('leaves the object where it is and a copy where it was let go, selected, as one step', async ({ page }) => {
    await optionDrag(page, [[160, 275], [310, 335]], { command: true });

    await expect(objects(page)).toHaveCount(6);
    await expectAt(page, 'o3', [100, 250]);
    await expectAt(page, 'o6', [250, 310]);
    expect(await selectedIds(page)).toEqual(['o6']);
    await expect(shownCopies(page)).toHaveCount(0);
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Duplicate (⌘Z)');

    // The copy is not exactly on anything, and can be dragged on at once.
    await dragOnPage(page, [[310, 335], [330, 355]], { command: true });
    await expectAt(page, 'o6', [270, 330]);

    await page.keyboard.press('Meta+z');
    await page.keyboard.press('Meta+z');
    await expect(objects(page)).toHaveCount(5);
    await expectAt(page, 'o3', [100, 250]);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('shows, while it is under way, the object staying put and its copy under the pointer', async ({ page }) => {
    await optionDrag(page, [[160, 275], [310, 335]], { release: false, command: true });

    expect(await seenAt(page, element(page, 'o3'))).toEqual([100, 250]);
    await expect(shownCopies(page)).toHaveCount(1);
    expect(await seenAt(page, shownCopies(page))).toEqual([250, 310]);
    await expect(shownCopies(page)).toHaveText('Other');
    // Nothing is in the lesson yet.
    await expect(objects(page)).toHaveCount(5);
    await expect(undoButton(page)).toBeDisabled();

    await page.mouse.up();
    await page.keyboard.up('Meta');
    await page.keyboard.up('Alt');
    await expect(shownCopies(page)).toHaveCount(0);
    await expectAt(page, 'o6', [250, 310]);
  });

  test('pressed part-way through a drag, with the pointer still, changes the move to a copy, and let go changes it back', async ({ page }) => {
    await dragOnPage(page, [[160, 275], [310, 335]], { release: false, command: true });
    expect(await seenAt(page, element(page, 'o3'))).toEqual([250, 310]);
    await expect(shownCopies(page)).toHaveCount(0);

    await page.keyboard.down('Alt');
    await expect(shownCopies(page)).toHaveCount(1);
    expect(await seenAt(page, shownCopies(page))).toEqual([250, 310]);
    expect(await seenAt(page, element(page, 'o3'))).toEqual([100, 250]);

    await page.keyboard.up('Alt');
    await expect(shownCopies(page)).toHaveCount(0);
    expect(await seenAt(page, element(page, 'o3'))).toEqual([250, 310]);

    // Let go without Option: it was a move after all.
    await page.mouse.up();
    await page.keyboard.up('Meta');
    await expect(objects(page)).toHaveCount(5);
    await expectAt(page, 'o3', [250, 310]);
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Move (⌘Z)');
  });

  test('pressed with the pointer still and held until it lifts leaves a copy', async ({ page }) => {
    await dragOnPage(page, [[160, 275], [310, 335]], { release: false, command: true });
    await page.keyboard.down('Alt');
    await page.mouse.up();
    await page.keyboard.up('Meta');
    await page.keyboard.up('Alt');

    await expect(objects(page)).toHaveCount(6);
    await expectAt(page, 'o3', [100, 250]);
    await expectAt(page, 'o6', [250, 310]);
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Duplicate (⌘Z)');
  });

  test('copies everything selected, and a copied button shows the answer copied with it', async ({ page }) => {
    await selectRows(page, 'Reveal', 'The answer');
    await optionDrag(page, [[160, 125], [180, 185]], { command: true });

    await expect(objects(page)).toHaveCount(7);
    await expectAt(page, 'o6', [120, 160]);
    await expectAt(page, 'o7', [320, 170]);
    await expectAt(page, 'o1', [100, 100]);
    expect(await selectedIds(page)).toEqual(['o6', 'o7']);
    const { objects: written } = (await saved(page)).pages[0]!;
    expect(written.find((each) => each.id === 'o6')).toMatchObject({ onTap: { toggle: ['o7'] } });
    expect(written.find((each) => each.id === 'o7')).toMatchObject({ hidden: true });
    expect(written.find((each) => each.id === 'o1')).toMatchObject({ onTap: { toggle: ['o2'] } });
  });

  test('copies a locked object selected with the rest, as ⌘D does, and its copy is not locked', async ({ page }) => {
    await selectRows(page, 'Other', 'Locked');
    await optionDrag(page, [[160, 275], [160, 375]], { release: false, command: true });
    // Both copies show, though a plain drag would leave the locked one behind.
    await expect(shownCopies(page)).toHaveCount(2);
    await page.mouse.up();
    await page.keyboard.up('Meta');
    await page.keyboard.up('Alt');

    await expect(objects(page)).toHaveCount(7);
    await expectAt(page, 'o6', [100, 350]);
    await expectAt(page, 'o7', [300, 350]);
    await expectAt(page, 'o4', [300, 250]);
    const { objects: written } = (await saved(page)).pages[0]!;
    expect(written.find((each) => each.id === 'o4')).toMatchObject({ locked: true });
    expect(written.find((each) => each.id === 'o7')).not.toHaveProperty('locked');

    // The copy of the locked one takes a press, and is dragged like any other.
    await dragOnPage(page, [[360, 375], [380, 395]], { command: true });
    await expectAt(page, 'o7', [320, 370]);
  });

  test('goes off the page as a move does, stops a page’s width clear of it, and shows the copy stopped there', async ({ page }) => {
    // The copy is 120 wide: its right edge is a page's width off the left of a page 612 wide when it is at -732.
    await optionDrag(page, [[160, 275], [-5000, 275]], { release: false });
    expect(await seenAt(page, shownCopies(page))).toEqual([-732, 250]);
    await page.mouse.up();
    await page.keyboard.up('Alt');
    await expectAt(page, 'o6', [-732, 250]);
    await expectAt(page, 'o3', [100, 250]);
  });

  test('is dropped by Esc with nothing changed', async ({ page }) => {
    await optionDrag(page, [[160, 275], [310, 335]], { release: false });
    await expect(shownCopies(page)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(shownCopies(page)).toHaveCount(0);
    await page.mouse.up();
    await page.keyboard.up('Alt');

    await expect(objects(page)).toHaveCount(5);
    await expectAt(page, 'o3', [100, 250]);
    expect(await seenAt(page, element(page, 'o3'))).toEqual([100, 250]);
    expect(await selectedIds(page)).toEqual(['o3']);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('dragged back to where it started adds nothing', async ({ page }) => {
    await optionDrag(page, [[160, 275], [310, 335], [160, 275]]);
    await expect(objects(page)).toHaveCount(5);
    expect(await selectedIds(page)).toEqual(['o3']);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('with a click and no drag only selects', async ({ page }) => {
    await page.keyboard.down('Alt');
    await page.mouse.click(...(await pointOnScreen(page, 160, 275)));
    await page.keyboard.up('Alt');
    await expect(objects(page)).toHaveCount(5);
    expect(await selectedIds(page)).toEqual(['o3']);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('scrolls the page when held at the bottom of the page area, and the copy lands where it is let go', async ({ page }) => {
    const area = (await page.locator('.op-viewport').boundingBox())!;
    const bottom = area.y + area.height;
    await page.keyboard.down('Alt');
    const [x, y] = await pointOnScreen(page, 160, 410);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, bottom - 6, { steps: 6 });
    // The page scrolls on to its end while the pointer is held there. Wait for
    // that, so that it is still: read any sooner, the copy would be shown
    // further down by the time the pointer lifted than where it was read.
    const end = await page.locator('.op-viewport').evaluate((view) => view.scrollHeight - view.clientHeight);
    expect(end).toBeGreaterThan(150);
    await expect.poll(() => page.locator('.op-viewport').evaluate((view) => view.scrollTop)).toBe(end);
    // The page has scrolled under a pointer that has not moved, and it is still a copy that shows.
    await expect(shownCopies(page)).toHaveCount(1);
    // These are read from how each is drawn, not from where it is on screen.
    expect(await element(page, 'o5').evaluate((drawn: HTMLElement) => drawn.style.translate)).toBe('');
    const shownY = 400 + (await page.locator('.op-copies').evaluate((copies: HTMLElement) => parseFloat(copies.style.translate.split(' ')[1]!)));
    await page.mouse.up();
    await page.keyboard.up('Alt');

    await expect(objects(page)).toHaveCount(6);
    await expectAt(page, 'o5', [100, 400]);
    const [, landedY] = await placeOf(page, 'o6');
    expect(landedY).toBeGreaterThan(550);
    expect(Math.abs(landedY! - shownY)).toBeLessThanOrEqual(1);
  });

  test('in a lesson that is open read-only, adds nothing, says why, and leaves the selection as it was', async ({ page }) => {
    await writeDiskFile(page, 'future.op', zipSync({ 'lesson.json': strToU8(JSON.stringify({ ...lesson(), formatVersion: 99 })) }));
    await setDisk(page, { open: 'future.op' });
    await page.keyboard.press('Meta+o');
    await expect(notice(page)).toContainText('read-only');
    await notice(page).getByRole('button', { name: 'Dismiss' }).click();

    await optionDrag(page, [[160, 275], [310, 335]], { command: true });
    await expect(notice(page)).toContainText('read-only');
    await expect(objects(page)).toHaveCount(5);
    await expect(shownCopies(page)).toHaveCount(0);
    expect(await selectedIds(page)).toEqual(['o3']);
  });
});

test('while teaching, a drag with Option held moves the object for the class and makes no copy', async ({ page }) => {
  await teach(page);
  // Near the top of the page, which is larger while teaching, so that nothing scrolls.
  await optionDrag(page, [[160, 125], [310, 135]]);
  await expect(objects(page)).toHaveCount(5);
  await expect(shownCopies(page)).toHaveCount(0);
  const { objects: written } = (await saved(page)).pages[0]!;
  expect(written).toHaveLength(5);
  expect(written.find((each) => each.id === 'o1')).toMatchObject({ x: 100, y: 100, movedInClass: [150, 10] });
});
