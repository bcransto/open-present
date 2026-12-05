import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { writeLessonFile } from '../../src/format';
import type { Lesson } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { counter, dragOnPage, openLessonFile, pointOnScreen, selectedIds, teach, undoButton, viewport } from './helpers/page';
import { drawnBoxes } from './helpers/seen';

/**
 * Selecting by dragging a box. With the Select tool while preparing, a press
 * on an empty part of the page area starts a box, and whatever the box
 * touches is selected as it goes. Nothing in the lesson changes.
 */

/**
 * Two pages. On the first: a rectangle `o1`, a box of words `o2`, a stroke of
 * permanent ink `o3`, a locked rectangle `o4` and a stroke of class ink `k1`.
 * On the second, one rectangle `o6`.
 */
function lesson(): Lesson {
  const rect = { type: 'shape', layer: 'middle', shape: 'rect', width: 120, height: 50, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Boxes',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { ...rect, id: 'o1', z: 0, x: 100, y: 100, label: 'One' },
          { id: 'o2', type: 'text', layer: 'middle', z: 1, x: 300, y: 110, width: 100, autoWidth: true, text: 'Two words', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' },
          { id: 'o3', type: 'ink', layer: 'upper', z: 0, color: '#c0392b', width: 4, points: [[100, 250, 0.5], [150, 256, 0.5], [200, 250, 0.5]] },
          { ...rect, id: 'o4', z: 2, x: 300, y: 230, label: 'Locked', locked: true },
          { id: 'k1', type: 'ink', layer: 'class', z: 0, color: '#1c2530', width: 4, points: [[100, 350, 0.5], [150, 356, 0.5], [200, 350, 0.5]] },
        ],
      },
      { id: 'p2', size: [612, 792], background: null, objects: [{ ...rect, id: 'o6', z: 0, x: 100, y: 100, label: 'Six' }] },
    ],
  };
}

const box = (page: Page): Locator => page.locator('.op-overlay .op-selection-box');
const ignoreLocks = (page: Page): Locator => page.getByRole('button', { name: 'Ignore Locks', exact: true });

async function clickAt(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.click(...(await pointOnScreen(page, x, y)));
}

/** Where the selection box is drawn on the page, in whole points. */
async function boxOnPage(page: Page): Promise<{ left: number; top: number; width: number; height: number }> {
  return box(page).evaluate((element) => {
    const style = (element as HTMLElement).style;
    const whole = (value: string): number => Math.round(parseFloat(value));
    return { left: whole(style.left), top: whole(style.top), width: whole(style.width), height: whole(style.height) };
  });
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Boxes', writeLessonFile({ lesson: lesson(), assets: new Map() }));
  await expect(page.locator('.op-object')).toHaveCount(4);
});

test.describe('a box dragged from an empty part of the page', () => {
  test('is shown while it is dragged, selects what it touches, and changes nothing in the lesson', async ({ page }) => {
    const before = await drawnBoxes(page);
    await dragOnPage(page, [[60, 60], [350, 130]], { release: false });
    expect(await boxOnPage(page)).toEqual({ left: 60, top: 60, width: 290, height: 70 });
    await expect.poll(() => selectedIds(page)).toEqual(['o1', 'o2']);

    await page.mouse.up();
    await expect(box(page)).toHaveCount(0);
    await expect.poll(() => selectedIds(page)).toEqual(['o1', 'o2']);
    expect(await drawnBoxes(page)).toEqual(before);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('can be dragged in any direction, and need only touch an object', async ({ page }) => {
    // Up and to the left, to just inside the bottom-right corner of the rectangle.
    await dragOnPage(page, [[260, 200], [215, 145]], { release: false });
    expect(await boxOnPage(page)).toEqual({ left: 215, top: 145, width: 45, height: 55 });
    await page.mouse.up();
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
  });

  test('selects as it goes: what it no longer touches is let go of', async ({ page }) => {
    await dragOnPage(page, [[60, 60], [350, 130], [200, 130]], { release: false });
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
    await page.mouse.up();
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
  });

  test('selects a text box by the words as drawn, not the width saved for it', async ({ page }) => {
    // "Two words" hugs its words and ends near 380 across, though it could be saved wider.
    const words = (await drawnBoxes(page)).o2!;
    const right = words.left + words.width;
    await dragOnPage(page, [[right + 60, 100], [right + 5, 140]]);
    await expect.poll(() => selectedIds(page)).toEqual([]);
    await dragOnPage(page, [[right + 60, 100], [right - 5, 140]]);
    await expect.poll(() => selectedIds(page)).toEqual(['o2']);
  });

  test('passes over a locked object and class ink, and takes permanent ink', async ({ page }) => {
    await dragOnPage(page, [[60, 215], [450, 380]]);
    await expect.poll(() => selectedIds(page)).toEqual(['o3']);
  });

  test('takes a locked object while locks are ignored, and can start on one when they are not', async ({ page }) => {
    // A press on a locked object lands on the page, so the box starts there.
    await dragOnPage(page, [[360, 255], [150, 240]]);
    await expect.poll(() => selectedIds(page)).toEqual(['o3']);

    await ignoreLocks(page).click();
    await dragOnPage(page, [[60, 215], [450, 380]]);
    await expect.poll(() => selectedIds(page)).toEqual(['o3', 'o4']);
  });

  test('can start on the grey beside the page', async ({ page }) => {
    await dragOnPage(page, [[-6, 80], [150, 130]]);
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
  });

  test('replaces what was selected, and one that touches nothing leaves nothing selected', async ({ page }) => {
    await clickAt(page, 160, 125);
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
    await dragOnPage(page, [[280, 90], [420, 150]]);
    await expect.poll(() => selectedIds(page)).toEqual(['o2']);
    await dragOnPage(page, [[450, 500], [550, 600]]);
    await expect.poll(() => selectedIds(page)).toEqual([]);
  });

  test('is not started by a press that barely moves, which only lets go of the selection', async ({ page }) => {
    await clickAt(page, 160, 125);
    const [x, y] = await pointOnScreen(page, 450, 500);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 2, y + 1);
    await expect(box(page)).toHaveCount(0);
    await page.mouse.up();
    await expect.poll(() => selectedIds(page)).toEqual([]);
  });
});

test.describe('with Shift held', () => {
  test('a box adds what it touches to what was selected', async ({ page }) => {
    await clickAt(page, 160, 125);
    await dragOnPage(page, [[280, 90], [420, 150]], { shift: true });
    await expect.poll(() => selectedIds(page)).toEqual(['o1', 'o2']);

    // One that touches something already selected leaves it selected.
    await dragOnPage(page, [[60, 270], [230, 60]], { shift: true });
    await expect.poll(() => selectedIds(page)).toEqual(['o1', 'o2', 'o3']);
  });

  test('a press that barely moves keeps the selection', async ({ page }) => {
    await clickAt(page, 160, 125);
    await page.keyboard.down('Shift');
    await clickAt(page, 450, 500);
    await page.keyboard.up('Shift');
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
  });
});

test.describe('a box being dragged is dropped', () => {
  test('by Esc, which puts the selection back as it was', async ({ page }) => {
    await clickAt(page, 160, 125);
    await dragOnPage(page, [[280, 90], [420, 150]], { release: false });
    await expect.poll(() => selectedIds(page)).toEqual(['o2']);

    await page.keyboard.press('Escape');
    await expect(box(page)).toHaveCount(0);
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);

    // Letting go afterwards does nothing, wherever the pointer has got to.
    await page.mouse.move(...(await pointOnScreen(page, 150, 260)));
    await page.mouse.up();
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
    await expect(viewport(page)).toHaveAttribute('data-tool', 'select');
  });

  test('by choosing another tool, which leaves nothing selected', async ({ page }) => {
    await clickAt(page, 160, 125);
    await dragOnPage(page, [[280, 90], [420, 150]], { release: false });
    await page.keyboard.press('b');
    await expect(viewport(page)).toHaveAttribute('data-tool', 'pen');
    await expect(box(page)).toHaveCount(0);
    await expect.poll(() => selectedIds(page)).toEqual([]);

    await page.mouse.up();
    await expect(page.locator('.op-ink')).toHaveCount(1);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('by turning the page, which leaves nothing selected on either page', async ({ page }) => {
    await clickAt(page, 160, 125);
    await dragOnPage(page, [[60, 60], [350, 130]], { release: false });
    await expect.poll(() => selectedIds(page)).toEqual(['o1', 'o2']);

    await page.keyboard.press('PageDown');
    await expect(counter(page)).toHaveText('2 / 2');
    await expect(box(page)).toHaveCount(0);
    await expect.poll(() => selectedIds(page)).toEqual([]);
    await page.mouse.up();
    await expect.poll(() => selectedIds(page)).toEqual([]);

    await page.keyboard.press('PageUp');
    await expect(counter(page)).toHaveText('1 / 2');
    await expect.poll(() => selectedIds(page)).toEqual([]);
  });
});

test('while teaching, a drag on an empty part of the page starts no box', async ({ page }) => {
  await teach(page);
  await dragOnPage(page, [[60, 60], [350, 130]], { release: false });
  await expect(box(page)).toHaveCount(0);
  await page.mouse.up();
  await expect(page.locator('.op-object.is-selected')).toHaveCount(0);
});
