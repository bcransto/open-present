import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { writeLessonFile } from '../../src/format';
import type { Lesson } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { counter, dragOnPage, openLessonFile, pointOnScreen, selectRows, selectedIds, teach, undoButton } from './helpers/page';
import { drawnBoxes } from './helpers/seen';

/**
 * Resizing by dragging. While preparing with the Select tool, the one object
 * that is selected shows handles: the corners and sides of a rectangle or an
 * ellipse, the two ends of a line, and the two sides of a text box.
 */

/**
 * Two pages. On the first, a portrait page: a rectangle `o1`, a line `o2`
 * that runs up and to the right, a text box `o3` that wraps at 150 points, a
 * stroke of permanent ink `o4`, a locked rectangle `o5`, an ellipse `o6`, and
 * a text box `o7` that hugs its words. On the second, a landscape page, one
 * rectangle `o8`.
 */
function lesson(): Lesson {
  const look = { type: 'shape', layer: 'middle', fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
  const words = { type: 'text', layer: 'middle', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Handles',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { ...look, id: 'o1', shape: 'rect', z: 0, x: 100, y: 100, width: 200, height: 100, label: 'One' },
          { ...look, id: 'o2', shape: 'line', z: 1, x: 100, y: 330, width: 200, height: -80, fill: null },
          { ...words, id: 'o3', z: 2, x: 100, y: 380, width: 150, text: 'Words that wrap at a width of their own' },
          { id: 'o4', type: 'ink', layer: 'upper', z: 0, color: '#c0392b', width: 4, points: [[100, 500, 0.5], [150, 506, 0.5], [200, 500, 0.5]] },
          { ...look, id: 'o5', shape: 'rect', z: 3, x: 350, y: 480, width: 120, height: 50, label: 'Locked', locked: true },
          { ...look, id: 'o6', shape: 'ellipse', z: 4, x: 380, y: 100, width: 120, height: 60 },
          { ...words, id: 'o7', z: 5, x: 350, y: 380, width: 100, autoWidth: true, text: 'Hugging' },
        ],
      },
      {
        id: 'p2',
        size: [792, 612],
        background: null,
        objects: [{ ...look, id: 'o8', shape: 'rect', z: 0, x: 100, y: 100, width: 200, height: 100, label: 'Eight' }],
      },
    ],
  };
}

const handles = (page: Page): Locator => page.locator('.op-overlay .op-handle');
const handle = (page: Page, name: string): Locator => page.locator(`.op-overlay .op-handle[data-handle="${name}"]`);
const ignoreLocks = (page: Page): Locator => page.getByRole('button', { name: 'Ignore Locks', exact: true });

async function clickAt(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.click(...(await pointOnScreen(page, x, y)));
}

/** Where each handle showing is drawn on the page, by its name, in points to one decimal place. */
async function handlePlaces(page: Page): Promise<Record<string, [number, number]>> {
  const origin = await pointOnScreen(page, 0, 0);
  const unit = await pointOnScreen(page, 1, 1);
  const places: Record<string, [number, number]> = {};
  for (const each of await handles(page).all()) {
    const box = (await each.boundingBox())!;
    const onPage = (centre: number, axis: 0 | 1): number => Math.round(((centre - origin[axis]) / (unit[axis] - origin[axis])) * 10) / 10;
    places[(await each.getAttribute('data-handle'))!] = [onPage(box.x + box.width / 2, 0), onPage(box.y + box.height / 2, 1)];
  }
  return places;
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Handles', writeLessonFile({ lesson: lesson(), assets: new Map() }));
  await expect(page.locator('.op-object')).toHaveCount(7);
});

test.describe('the handles of the one selected object', () => {
  test('are not there with nothing selected', async ({ page }) => {
    await expect(page.locator('.op-overlay *')).toHaveCount(0);
  });

  test('are the four corners and four sides of a rectangle or an ellipse', async ({ page }) => {
    await clickAt(page, 200, 150);
    await expect(handles(page)).toHaveCount(8);
    expect(await handlePlaces(page)).toEqual({
      'top-left': [100, 100], top: [200, 100], 'top-right': [300, 100], right: [300, 150],
      'bottom-right': [300, 200], bottom: [200, 200], 'bottom-left': [100, 200], left: [100, 150],
    });

    await clickAt(page, 440, 130);
    await expect.poll(() => selectedIds(page)).toEqual(['o6']);
    await expect(handles(page)).toHaveCount(8);
    expect((await handlePlaces(page))['bottom-right']).toEqual([500, 160]);
  });

  test('are the two ends of a line', async ({ page }) => {
    await clickAt(page, 200, 290);
    await expect.poll(() => selectedIds(page)).toEqual(['o2']);
    expect(await handlePlaces(page)).toEqual({ start: [100, 330], end: [300, 250] });
  });

  test('are the two sides of a text box, halfway down its words as they are drawn', async ({ page }) => {
    await clickAt(page, 120, 390);
    await expect.poll(() => selectedIds(page)).toEqual(['o3']);
    const wrapping = (await drawnBoxes(page)).o3!;
    const places = await handlePlaces(page);
    expect(Object.keys(places)).toEqual(['left', 'right']);
    expect(places.left![0]).toBe(100);
    expect(places.right![0]).toBe(250);
    expect(places.left![1]).toBeCloseTo(wrapping.top + wrapping.height / 2, 0);

    // One that hugs its words has its right handle where they end, not where its saved width says.
    await clickAt(page, 360, 390);
    await expect.poll(() => selectedIds(page)).toEqual(['o7']);
    const hugging = (await drawnBoxes(page)).o7!;
    expect((await handlePlaces(page)).right![0]).toBeCloseTo(hugging.left + hugging.width, 0);
  });

  test('are none for ink, which is not resized', async ({ page }) => {
    await clickAt(page, 150, 506);
    await expect.poll(() => selectedIds(page)).toEqual(['o4']);
    await expect(handles(page)).toHaveCount(0);
  });

  test('are none with several objects selected', async ({ page }) => {
    await clickAt(page, 200, 150);
    await expect(handles(page)).toHaveCount(8);
    await page.keyboard.down('Shift');
    await clickAt(page, 440, 130);
    await page.keyboard.up('Shift');
    await expect.poll(() => selectedIds(page)).toEqual(['o1', 'o6']);
    await expect(handles(page)).toHaveCount(0);
  });

  test('are none for a locked object selected by its row, until locks are ignored', async ({ page }) => {
    await selectRows(page, 'Locked');
    await expect.poll(() => selectedIds(page)).toEqual(['o5']);
    await expect(handles(page)).toHaveCount(0);

    await ignoreLocks(page).click();
    await expect(handles(page)).toHaveCount(8);
    await ignoreLocks(page).click();
    await expect(handles(page)).toHaveCount(0);
  });

  test('go when the selection is let go of, when another tool is chosen, and while teaching', async ({ page }) => {
    await clickAt(page, 200, 150);
    await expect(handles(page)).toHaveCount(8);
    await page.keyboard.press('Escape');
    await expect(page.locator('.op-overlay *')).toHaveCount(0);

    await clickAt(page, 200, 150);
    await expect(handles(page)).toHaveCount(8);
    await page.keyboard.press('b');
    await expect(handles(page)).toHaveCount(0);

    await page.keyboard.press('v');
    await clickAt(page, 200, 150);
    await expect(handles(page)).toHaveCount(8);
    await teach(page);
    await expect(handles(page)).toHaveCount(0);
  });

  test('go while a text box is typed in, and come back when it is left', async ({ page }) => {
    await clickAt(page, 120, 390);
    await expect(handles(page)).toHaveCount(2);
    await page.mouse.dblclick(...(await pointOnScreen(page, 120, 390)));
    await expect(page.locator('.op-text-editor')).toHaveCount(1);
    await expect(handles(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.op-text-editor')).toHaveCount(0);
    await expect(handles(page)).toHaveCount(2);
  });

  test('are the same size on screen whatever the size of the page', async ({ page }) => {
    await clickAt(page, 200, 150);
    const onPortrait = (await handle(page, 'top-left').boundingBox())!;
    await page.keyboard.press('Escape');
    await page.keyboard.press('PageDown');
    await expect(counter(page)).toHaveText('2 / 2');
    await clickAt(page, 200, 150);
    await expect.poll(() => selectedIds(page)).toEqual(['o8']);
    const onLandscape = (await handle(page, 'top-left').boundingBox())!;

    expect(onPortrait.width).toBeCloseTo(20, 0);
    expect(onPortrait.height).toBeCloseTo(20, 0);
    expect(onLandscape.width).toBeCloseTo(onPortrait.width, 1);
  });

  test('go with the object while it is dragged, and stay with it after', async ({ page }) => {
    await dragOnPage(page, [[200, 150], [260, 190]], { release: false });
    await expect.poll(async () => (await handlePlaces(page))['top-left']).toEqual([160, 140]);
    await page.mouse.up();
    await expect.poll(async () => (await handlePlaces(page))['top-left']).toEqual([160, 140]);
    expect((await handlePlaces(page))['bottom-right']).toEqual([360, 240]);

    await undoButton(page).click();
    await expect.poll(async () => (await handlePlaces(page))['top-left']).toEqual([100, 100]);
  });

  test('go back with the object when a drag is dropped with Esc', async ({ page }) => {
    await dragOnPage(page, [[200, 150], [260, 190]], { release: false });
    await expect.poll(async () => (await handlePlaces(page))['top-left']).toEqual([160, 140]);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await handlePlaces(page))['top-left']).toEqual([100, 100]);
    await page.mouse.up();
  });

  test('go with the object while an arrow key is held, and stay with it after', async ({ page }) => {
    await clickAt(page, 200, 150);
    await page.keyboard.down('Shift');
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('ArrowRight');
    await expect.poll(async () => (await handlePlaces(page))['top-left']).toEqual([120, 100]);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('Shift');
    await expect.poll(async () => (await handlePlaces(page))['top-left']).toEqual([120, 100]);
  });
});
