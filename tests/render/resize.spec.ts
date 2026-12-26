import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { writeLessonFile } from '../../src/format';
import type { Lesson } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { clickAt, counter, dragOnPage, handle, handles, ignoreLocks, openLessonFile, pointOnScreen, scrolledTo, selectedIds, selectRows, teach, undoButton, viewport } from './helpers/page';
import { drawnBoxes } from './helpers/seen';

/**
 * Resizing by dragging. While preparing, the one object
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
  test('are there, and are taken hold of, with the Text tool in hand too', async ({ page }) => {
    await page.keyboard.press('t');
    await clickAt(page, 350, 250);
    await page.keyboard.type('Words');
    // Saving finishes the box and leaves it selected, whatever the tool.
    await page.keyboard.press('Meta+s');
    await expect(viewport(page)).toHaveAttribute('data-tool', 'text');
    await expect(handles(page)).toHaveCount(2);

    const [x, y] = (await handlePlaces(page)).right!;
    await dragOnPage(page, [[x, y], [x - 100, y]]);
    // Resized, where a press of the tool in hand would have started another box.
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Resize/);
    await expect(page.locator('.op-text-editor')).toHaveCount(0);
    expect((await handlePlaces(page)).right![0]).toBeCloseTo(x - 100, 0);
  });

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
    await dragOnPage(page, [[200, 150], [260, 190]], { release: false, command: true });
    await expect.poll(async () => (await handlePlaces(page))['top-left']).toEqual([160, 140]);
    await page.mouse.up();
    await page.keyboard.up('Meta');
    await expect.poll(async () => (await handlePlaces(page))['top-left']).toEqual([160, 140]);
    expect((await handlePlaces(page))['bottom-right']).toEqual([360, 240]);

    await undoButton(page).click();
    await expect.poll(async () => (await handlePlaces(page))['top-left']).toEqual([100, 100]);
  });

  test('go back with the object when a drag is dropped with Esc', async ({ page }) => {
    await dragOnPage(page, [[200, 150], [260, 190]], { release: false, command: true });
    await expect.poll(async () => (await handlePlaces(page))['top-left']).toEqual([160, 140]);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await handlePlaces(page))['top-left']).toEqual([100, 100]);
    await page.mouse.up();
    await page.keyboard.up('Meta');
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

test.describe('a small object, whose handles would cover it', () => {
  /** A square 12 points across, and a text box of one letter. */
  const small = (): Lesson => ({
    format: 'openpresent',
    formatVersion: 2,
    title: 'Small',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 100, y: 100, width: 12, height: 12, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 },
          { id: 'o2', type: 'text', layer: 'middle', z: 1, x: 100, y: 200, width: 10, autoWidth: true, text: 'A', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' },
        ],
      },
    ],
  });

  test.beforeEach(async ({ page }) => {
    await openLessonFile(page, 'Small', writeLessonFile({ lesson: small(), assets: new Map() }));
    await expect(page.locator('.op-object[data-object-id]')).toHaveCount(2);
  });

  test('has smaller handles, which leave its middle to be pressed', async ({ page }) => {
    await clickAt(page, 106, 106);
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
    await expect(handles(page)).toHaveCount(8);
    const hold = (await handle(page, 'top-left').boundingBox())!;
    expect(hold.width).toBeLessThan(12);
    expect(hold.width).toBeGreaterThanOrEqual(6);
    // What is under the pointer at its middle is the square itself, not a handle.
    const [x, y] = await pointOnScreen(page, 106, 106);
    const pressed = await page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)?.closest('[data-handle], [data-object-id]')?.getAttribute('data-object-id') ?? null, [x, y]);
    expect(pressed).toBe('o1');
  });

  test('has its handles sized again when the window is made bigger, and the page with it', async ({ page }) => {
    await clickAt(page, 106, 106);
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
    const widths = async (): Promise<[hold: number, square: number]> => [
      (await handle(page, 'top-left').boundingBox())!.width,
      (await page.locator('.op-object[data-object-id="o1"]').boundingBox())!.width,
    ];
    const [, before] = await widths();
    await page.setViewportSize({ width: 1900, height: 720 });
    await expect.poll(async () => (await widths())[1]).toBeGreaterThan(before * 1.3);
    // Half as wide as the square is now, as before, and not left the size they were.
    await expect.poll(async () => { const [hold, square] = await widths(); return Math.abs(hold - square / 2); }).toBeLessThan(0.5);
  });

  test('is moved by a drag from its middle once it is selected, and not resized', async ({ page }) => {
    await clickAt(page, 106, 106);
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
    await dragOnPage(page, [[106, 106], [206, 156]]);
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 200, top: 150, width: 12, height: 12 });
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Move/);
  });

  test('is still resized by a drag from its corner', async ({ page }) => {
    await clickAt(page, 106, 106);
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
    await dragOnPage(page, [[112, 112], [160, 150]]);
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 60, height: 50 });
  });

  test('is opened for typing by a double-click when it is a text box of one letter', async ({ page }) => {
    const middle = await page.locator('.op-object[data-object-id="o2"]').boundingBox();
    const at: [number, number] = [middle!.x + middle!.width / 2, middle!.y + middle!.height / 2];
    // Wide enough on screen for its two handles to leave a middle: narrower than 12 pixels, they meet.
    expect(middle!.width).toBeGreaterThan(12);
    expect(middle!.width).toBeLessThan(20);
    await page.mouse.click(...at);
    await expect.poll(() => selectedIds(page)).toEqual(['o2']);
    await expect(handles(page)).toHaveCount(2);
    await page.mouse.dblclick(...at);
    await expect(page.locator('.op-text-editor')).toHaveCount(1);
  });
});

/** The box an object is drawn in on the page, in points to one decimal place. */
async function boxOf(page: Page, id: string): Promise<{ left: number; top: number; width: number; height: number }> {
  const box = (await drawnBoxes(page))[id]!;
  const tenth = (value: number): number => Math.round(value * 10) / 10;
  return { left: tenth(box.left), top: tenth(box.top), width: tenth(box.width), height: tenth(box.height) };
}

const arrangeField = (page: Page, name: 'X' | 'Y' | 'W' | 'H'): Locator =>
  page.getByRole('region', { name: 'Arrange' }).getByLabel(name, { exact: true });

test.describe('dragging a handle', () => {
  test('by a corner resizes a rectangle, shown as it goes and saved once when it is let go', async ({ page }) => {
    await clickAt(page, 200, 150);
    await dragOnPage(page, [[300, 200], [360, 260]], { release: false });
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 260, height: 160 });
    // The handles go with it, and nothing is in the lesson yet.
    expect((await handlePlaces(page))['bottom-right']).toEqual([360, 260]);
    expect((await handlePlaces(page)).top).toEqual([230, 100]);
    await expect(undoButton(page)).toBeDisabled();

    await page.mouse.up();
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Resize/);
    expect(await boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 260, height: 160 });
    expect((await handlePlaces(page))['bottom-right']).toEqual([360, 260]);
    await expect(arrangeField(page, 'W')).toHaveValue('260');
    await expect(arrangeField(page, 'H')).toHaveValue('160');
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);

    await undoButton(page).click();
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 200, height: 100 });
    await expect(undoButton(page)).toBeDisabled();
  });

  test('by the corner opposite moves the place too, and the far corner stays', async ({ page }) => {
    await clickAt(page, 200, 150);
    await dragOnPage(page, [[100, 100], [60, 70]]);
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 60, top: 70, width: 240, height: 130 });
  });

  test('by a side moves that side alone, wherever the pointer goes up or down', async ({ page }) => {
    await clickAt(page, 440, 130);
    await dragOnPage(page, [[380, 130], [340, 190]]);
    await expect.poll(() => boxOf(page, 'o6')).toEqual({ left: 340, top: 100, width: 160, height: 60 });
    await dragOnPage(page, [[420, 160], [470, 200]]);
    await expect.poll(() => boxOf(page, 'o6')).toEqual({ left: 340, top: 100, width: 160, height: 100 });
  });

  test('by an end moves that end of a line and leaves the other', async ({ page }) => {
    await clickAt(page, 200, 290);
    await expect.poll(() => selectedIds(page)).toEqual(['o2']);
    await dragOnPage(page, [[300, 250], [340, 300]]);
    await expect.poll(() => handlePlaces(page)).toEqual({ start: [100, 330], end: [340, 300] });
    await dragOnPage(page, [[100, 330], [60, 240]]);
    await expect.poll(() => handlePlaces(page)).toEqual({ start: [60, 240], end: [340, 300] });
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Resize/);
  });

  test('keeps the handle as far from the pointer as it was when pressed', async ({ page }) => {
    await clickAt(page, 200, 150);
    // Pressed four points inside the corner, which is still on the handle.
    await dragOnPage(page, [[296, 196], [356, 256]]);
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 260, height: 160 });
  });

  test('saves what it shows when Shift is pressed or let go with the pointer still', async ({ page }) => {
    await clickAt(page, 200, 150);
    // Dragged free, then Shift pressed with the pointer where it is: shown in proportion, and saved so.
    await dragOnPage(page, [[300, 200], [400, 210]], { release: false });
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 300, height: 110 });
    await page.keyboard.down('Shift');
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 300, height: 150 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Resize/);
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 300, height: 150 });

    // And the other way: Shift let go with the pointer still, which dragOnPage does before it returns.
    await page.keyboard.press('Meta+z');
    await dragOnPage(page, [[300, 200], [400, 210]], { shift: true, release: false });
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 300, height: 110 });
    await page.mouse.up();
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 300, height: 110 });
  });

  test('with Shift held keeps a rectangle’s proportions by a corner, and a line’s direction', async ({ page }) => {
    await clickAt(page, 200, 150);
    // Half as wide again is asked for, and a tenth as tall again: the more decides.
    await dragOnPage(page, [[300, 200], [400, 210]], { shift: true });
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 300, height: 150 });

    await clickAt(page, 200, 290);
    await expect.poll(() => selectedIds(page)).toEqual(['o2']);
    // Five across for every two up, to the place on that line nearest the pointer.
    await dragOnPage(page, [[300, 250], [350, 260]], { shift: true });
    const { start, end } = await handlePlaces(page);
    expect(start).toEqual([100, 330]);
    expect(end![0]).toBeCloseTo(339.7, 0);
    expect((end![1] - 330) / (end![0] - 100)).toBeCloseTo(-0.4, 2);
  });

  test('by a side gives a text box a width to wrap at, and its height follows its words', async ({ page }) => {
    await clickAt(page, 120, 390);
    await expect.poll(() => selectedIds(page)).toEqual(['o3']);
    const before = await boxOf(page, 'o3');
    const { right } = await handlePlaces(page);
    await dragOnPage(page, [right!, [400, right![1]]]);
    await expect.poll(async () => (await boxOf(page, 'o3')).width).toBe(300);
    const after = await boxOf(page, 'o3');
    expect(after.left).toBe(100);
    expect(after.top).toBe(before.top);
    expect(after.height).toBeLessThan(before.height);
    expect(Object.keys(await handlePlaces(page))).toEqual(['left', 'right']);
  });

  test('by a side stops a text box hugging its words, as typing a width does', async ({ page }) => {
    await clickAt(page, 360, 390);
    await expect.poll(() => selectedIds(page)).toEqual(['o7']);
    const fits = page.getByRole('region', { name: 'Arrange' }).getByLabel('Fit width to text');
    await expect(fits).toBeChecked();
    const { left } = await handlePlaces(page);
    const right = (await handlePlaces(page)).right![0];
    await dragOnPage(page, [left!, [300, left![1]]]);
    await expect(fits).not.toBeChecked();
    const box = await boxOf(page, 'o7');
    expect(box.left).toBe(300);
    expect(box.left + box.width).toBeCloseTo(right, 0);
  });

  test('stops a point short of the side opposite, goes off the page, and stops a page’s width clear of it', async ({ page }) => {
    await clickAt(page, 200, 150);
    await dragOnPage(page, [[300, 150], [20, 150]]);
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 1, height: 100 });
    await undoButton(page).click();

    await dragOnPage(page, [[300, 200], [700, 150]]);
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 600, height: 50 });
    await undoButton(page).click();

    await dragOnPage(page, [[300, 200], [5000, 150]]);
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 1124, height: 50 });
  });

  test('is not started by a press that barely moves, which changes nothing', async ({ page }) => {
    await clickAt(page, 200, 150);
    const [x, y] = await pointOnScreen(page, 300, 200);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 2, y + 1);
    await page.mouse.up();
    expect(await boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 200, height: 100 });
    await expect(undoButton(page)).toBeDisabled();
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
    await expect(page.locator('.op-selection-box')).toHaveCount(0);
  });

  test('resizes a locked object while locks are ignored', async ({ page }) => {
    await ignoreLocks(page).click();
    await clickAt(page, 410, 505);
    await expect.poll(() => selectedIds(page)).toEqual(['o5']);
    await dragOnPage(page, [[470, 530], [500, 560]]);
    await expect.poll(() => boxOf(page, 'o5')).toEqual({ left: 350, top: 480, width: 150, height: 80 });
  });

  test('does not scroll the page when held at the bottom of the page area', async ({ page }) => {
    await clickAt(page, 200, 150);
    const area = (await viewport(page).boundingBox())!;
    const [x, y] = await pointOnScreen(page, 200, 200);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, area.y + area.height - 4, { steps: 4 });
    // Fixed wait (nothing): for the page to scroll, had it been going to. A scroll later than this is passed over.
    await page.waitForTimeout(400);
    expect(await scrolledTo(page)).toBe(0);
    await page.mouse.up();
    expect((await boxOf(page, 'o1')).height).toBeGreaterThan(200);
    expect(await scrolledTo(page)).toBe(0);
  });
});

test.describe('a handle being dragged is dropped', () => {
  test('by Esc, which puts the object back and keeps it selected', async ({ page }) => {
    await clickAt(page, 200, 150);
    await dragOnPage(page, [[300, 200], [360, 260]], { release: false });
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 260, height: 160 });

    await page.keyboard.press('Escape');
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 200, height: 100 });
    expect((await handlePlaces(page))['bottom-right']).toEqual([300, 200]);
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);

    // Letting go afterwards does nothing, wherever the pointer has got to.
    await page.mouse.move(...(await pointOnScreen(page, 400, 300)));
    await page.mouse.up();
    expect(await boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 200, height: 100 });
    await expect(undoButton(page)).toBeDisabled();
  });

  test('by choosing another tool, which puts the object back', async ({ page }) => {
    await clickAt(page, 200, 150);
    await dragOnPage(page, [[300, 200], [360, 260]], { release: false });
    await page.keyboard.press('b');
    await expect(viewport(page)).toHaveAttribute('data-tool', 'pen');
    await expect.poll(() => boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 200, height: 100 });
    await expect(handles(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(undoButton(page)).toBeDisabled();
  });

  test('by turning the page, which leaves both pages as they were', async ({ page }) => {
    await clickAt(page, 200, 150);
    await dragOnPage(page, [[300, 200], [360, 260]], { release: false });
    await page.keyboard.press('PageDown');
    await expect(counter(page)).toHaveText('2 / 2');
    await expect(handles(page)).toHaveCount(0);
    await page.mouse.up();
    expect(await boxOf(page, 'o8')).toEqual({ left: 100, top: 100, width: 200, height: 100 });

    await page.keyboard.press('PageUp');
    await expect(counter(page)).toHaveText('1 / 2');
    expect(await boxOf(page, 'o1')).toEqual({ left: 100, top: 100, width: 200, height: 100 });
    await expect(undoButton(page)).toBeDisabled();
  });

  test('by a text box’s side too, which goes back to hugging its words as it was', async ({ page }) => {
    await clickAt(page, 360, 390);
    await expect.poll(() => selectedIds(page)).toEqual(['o7']);
    const before = await boxOf(page, 'o7');
    const { right } = await handlePlaces(page);
    await dragOnPage(page, [right!, [550, right![1]]], { release: false });
    await expect.poll(async () => (await boxOf(page, 'o7')).width).toBe(200);
    await page.keyboard.press('Escape');
    await expect.poll(() => boxOf(page, 'o7')).toEqual(before);
    await page.mouse.up();
    await expect(page.getByRole('region', { name: 'Arrange' }).getByLabel('Fit width to text')).toBeChecked();
  });
});
