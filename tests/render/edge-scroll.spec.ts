import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { writeLessonFile } from '../../src/format';
import type { Lesson } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { openLessonFile, pointOnScreen, scrolledTo, selectedIds, teach, undoButton, viewport } from './helpers/page';
import { drawnBoxes } from './helpers/seen';

/**
 * Scrolling near the edge. A portrait page is taller than the window. While
 * an object or a selection box is being dragged, holding the pointer near the
 * top or bottom of the page area scrolls the page under it, so a drag can
 * reach a part of the page that was out of sight. The pen and the Shape tool
 * do not: a page moving under a held pen stretches the handwriting.
 */

/**
 * One portrait page: a rectangle `o1` near the top and some words `o3` that
 * start hidden. Near the bottom, out of sight until the page is scrolled, a
 * rectangle `o4` and a button `o5` that shows the words.
 */
function lesson(): Lesson {
  const rect = { type: 'shape', layer: 'middle', shape: 'rect', width: 120, height: 50, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Tall',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { ...rect, id: 'o1', z: 0, x: 100, y: 100, label: 'One' },
          { id: 'o3', type: 'text', layer: 'middle', z: 2, x: 350, y: 180, width: 100, autoWidth: true, text: 'Shown', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530', hidden: true },
          { ...rect, id: 'o4', z: 3, x: 100, y: 700, label: 'Four' },
          { ...rect, id: 'o5', z: 4, x: 350, y: 700, label: 'Reveal', onTap: { toggle: ['o3'] } },
        ],
      },
    ],
  };
}

/** The top and bottom of the page area on screen. */
async function pageArea(page: Page): Promise<{ top: number; bottom: number }> {
  const box = (await viewport(page).boundingBox())!;
  return { top: box.y, bottom: box.y + box.height };
}

/** Presses at a place on the page, in points, and leaves the button held. Gives back where that is on screen. */
async function pressAt(page: Page, x: number, y: number): Promise<[number, number]> {
  const at = await pointOnScreen(page, x, y);
  await page.mouse.move(...at);
  await page.mouse.down();
  return at;
}

/** Moves the held pointer straight down or up the screen to a height, and leaves it there. */
async function holdAt(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.move(x, y, { steps: 6 });
}

/** Waits long enough for a page that was going to scroll to have done so. */
async function expectNoScroll(page: Page, from = 0): Promise<void> {
  // Fixed wait (nothing): for the page to scroll, had it been going to. A scroll later than this is passed over.
  await page.waitForTimeout(400);
  expect(await scrolledTo(page)).toBe(from);
}

/** Scrolls the page area to a place, or as near it as the page goes, as two fingers would. Gives back where that is. */
async function scrollTo(page: Page, top: number): Promise<number> {
  return viewport(page).evaluate((element, to) => {
    element.scrollTop = to;
    return element.scrollTop;
  }, top);
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Tall', writeLessonFile({ lesson: lesson(), assets: new Map() }));
  await expect(page.locator('.op-object')).toHaveCount(4);
  // The page is taller than the window, and its last object is out of sight.
  const { bottom } = await pageArea(page);
  expect((await pointOnScreen(page, 100, 700))[1]).toBeGreaterThan(bottom);
});

test.describe('while preparing, an object dragged to the edge of the page area', () => {
  test('scrolls a portrait page while it is held at the bottom, stays under the pointer, and lands where it is let go', async ({ page }) => {
    const { bottom } = await pageArea(page);
    // Command held leaves the object exactly under the pointer, pulled into line with nothing it passes.
    await page.keyboard.down('Meta');
    const [x] = await pressAt(page, 160, 125);
    await holdAt(page, x, bottom - 6);

    await expect.poll(() => scrolledTo(page)).toBeGreaterThan(150);
    // The pointer has not moved, and the object is still under it.
    const held = (await page.locator('[data-object-id="o1"]').boundingBox())!;
    expect(held.y).toBeLessThan(bottom - 6);
    expect(held.y + held.height).toBeGreaterThan(bottom - 6);
    await expect(undoButton(page)).toBeDisabled();

    await page.mouse.up();
    await page.keyboard.up('Meta');
    const scrolled = await scrolledTo(page);
    // Where on the page the pointer was let go: it pressed 25 points down the object, so that is where the object is.
    const [, sheetTop] = await pointOnScreen(page, 0, 0);
    const scale = (await pointOnScreen(page, 0, 1))[1] - sheetTop;
    const letGoAt = (bottom - 6 - sheetTop) / scale;
    const now = (await drawnBoxes(page)).o1!;
    expect(now.top).toBeCloseTo(letGoAt - 25, 0);
    expect(now.top).toBeGreaterThan(300);
    expect(now.left).toBeCloseTo(100, 0);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Move/);
    // Letting go leaves the page where it was scrolled to.
    // Fixed wait (nothing): `expectNoScroll` waits for the page to scroll, had it been going to. A scroll later than that is passed over.
    await expectNoScroll(page, scrolled);
  });

  test('scrolls back up while it is held at the top', async ({ page }) => {
    expect(await scrollTo(page, 10_000)).toBeGreaterThan(100);
    const { top } = await pageArea(page);
    const [x] = await pressAt(page, 160, 725);
    await holdAt(page, x, top + 6);

    await expect.poll(() => scrolledTo(page)).toBe(0);
    await page.mouse.up();
    expect((await drawnBoxes(page)).o4!.top).toBeLessThan(100);
  });

  test('stops scrolling when the pointer comes away from the edge', async ({ page }) => {
    const { bottom } = await pageArea(page);
    const [x] = await pressAt(page, 160, 125);
    await holdAt(page, x, bottom - 6);
    await expect.poll(() => scrolledTo(page)).toBeGreaterThan(20);

    await holdAt(page, x, bottom - 200);
    const rested = await scrolledTo(page);
    // Fixed wait (nothing): `expectNoScroll` waits for the page to scroll, had it been going to. A scroll later than that is passed over.
    await expectNoScroll(page, rested);
    await page.mouse.up();
  });

  test('does not scroll for a press near the edge that does not move, or one dragged back up the page', async ({ page }) => {
    // Scrolled so that the last object lies along the bottom edge of the page area.
    const { bottom } = await pageArea(page);
    const [, y] = await pointOnScreen(page, 0, 725);
    const top = await scrollTo(page, Math.round(y - (bottom - 15)));

    const [x, pressedY] = await pressAt(page, 160, 725);
    expect(bottom - pressedY).toBeLessThan(30);
    // Fixed wait (nothing): `expectNoScroll` waits for the page to scroll, had it been going to. A scroll later than that is passed over.
    await expectNoScroll(page, top);
    await page.mouse.up();
    await expect.poll(() => selectedIds(page)).toEqual(['o4']);

    await pressAt(page, 160, 725);
    await holdAt(page, x, pressedY - 12);
    // Fixed wait (nothing): `expectNoScroll` waits for the page to scroll, had it been going to. A scroll later than that is passed over.
    await expectNoScroll(page, top);
    await page.mouse.up();
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Move/);
  });

  test('is put back by Esc, wherever the page has scrolled to', async ({ page }) => {
    const { bottom } = await pageArea(page);
    const [x] = await pressAt(page, 160, 125);
    await holdAt(page, x, bottom - 6);
    await expect.poll(() => scrolledTo(page)).toBeGreaterThan(50);

    await page.keyboard.press('Escape');
    const rested = await scrolledTo(page);
    expect((await drawnBoxes(page)).o1!.top).toBeCloseTo(100, 0);
    // Fixed wait (nothing): `expectNoScroll` waits for the page to scroll, had it been going to. A scroll later than that is passed over.
    await expectNoScroll(page, rested);
    await page.mouse.up();
    await expect(undoButton(page)).toBeDisabled();
  });
});

test('a selection box held at the bottom scrolls the page, and reaches what was out of sight', async ({ page }) => {
  const { bottom } = await pageArea(page);
  const [x] = await pressAt(page, 60, 60);
  await page.mouse.move(x + 150, bottom - 100, { steps: 4 });
  await expect.poll(() => selectedIds(page)).toEqual(['o1']);

  await holdAt(page, x + 150, bottom - 6);
  await expect.poll(() => selectedIds(page), 'the box grows down the page as the page scrolls under the pointer').toEqual(['o1', 'o4']);
  expect(await scrolledTo(page)).toBeGreaterThan(100);
  await page.mouse.up();
  await expect.poll(() => selectedIds(page)).toEqual(['o1', 'o4']);
  await expect(undoButton(page)).toBeDisabled();
});

test.describe('the page does not scroll under', () => {
  test('the pen held at the bottom', async ({ page }) => {
    await page.keyboard.press('b');
    const { bottom } = await pageArea(page);
    const [x] = await pressAt(page, 250, 300);
    await holdAt(page, x, bottom - 6);
    // Fixed wait (nothing): `expectNoScroll` waits for the page to scroll, had it been going to. A scroll later than that is passed over.
    await expectNoScroll(page);
    await page.mouse.up();
    await expect(page.locator('.op-ink')).toHaveCount(1);
  });

  test('a shape being drawn', async ({ page }) => {
    await page.keyboard.press('u');
    const { bottom } = await pageArea(page);
    const [x] = await pressAt(page, 250, 300);
    await holdAt(page, x + 80, bottom - 6);
    // Fixed wait (nothing): `expectNoScroll` waits for the page to scroll, had it been going to. A scroll later than that is passed over.
    await expectNoScroll(page);
    await page.mouse.up();
  });

  test('the eraser', async ({ page }) => {
    await page.keyboard.press('e');
    const { bottom } = await pageArea(page);
    const [x] = await pressAt(page, 250, 300);
    await holdAt(page, x, bottom - 6);
    // Fixed wait (nothing): `expectNoScroll` waits for the page to scroll, had it been going to. A scroll later than that is passed over.
    await expectNoScroll(page);
    await page.mouse.up();
  });
});

test.describe('while teaching', () => {
  test.beforeEach(async ({ page }) => {
    await teach(page);
    const { bottom } = await pageArea(page);
    expect((await pointOnScreen(page, 100, 700))[1], 'the page is still taller than the window').toBeGreaterThan(bottom);
  });

  test('an object dragged to the bottom scrolls the page, stays under the pointer, and is moved for the class', async ({ page }) => {
    const { bottom } = await pageArea(page);
    const [x] = await pressAt(page, 160, 125);
    await holdAt(page, x, bottom - 6);

    await expect.poll(() => scrolledTo(page)).toBeGreaterThan(100);
    const held = (await page.locator('[data-object-id="o1"]').boundingBox())!;
    expect(held.y).toBeLessThan(bottom - 6);
    expect(held.y + held.height).toBeGreaterThan(bottom - 6);

    await page.mouse.up();
    const [, sheetTop] = await pointOnScreen(page, 0, 0);
    const scale = (await pointOnScreen(page, 0, 1))[1] - sheetTop;
    expect((await drawnBoxes(page)).o1!.top).toBeCloseTo((bottom - 6 - sheetTop) / scale - 25, 0);
  });

  test('a button pressed and held near the bottom does not scroll the page, and fires when let go', async ({ page }) => {
    // Scrolled so that the lower button lies along the bottom edge of the page area.
    const { bottom } = await pageArea(page);
    const [, y] = await pointOnScreen(page, 0, 725);
    const top = await scrollTo(page, Math.round(y - (bottom - 15)));

    const [, pressedY] = await pressAt(page, 410, 725);
    expect(bottom - pressedY).toBeLessThan(30);
    // Fixed wait (nothing): `expectNoScroll` waits for the page to scroll, had it been going to. A scroll later than that is passed over.
    await expectNoScroll(page, top);
    await expect(page.locator('[data-object-id="o3"]')).toBeHidden();
    await page.mouse.up();
    await expect(page.locator('[data-object-id="o3"]')).toBeVisible();
  });
});
