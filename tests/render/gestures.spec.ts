import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { fakeDisk, saveToDisk } from './helpers/disk';
import { counter, drag, layerRow, placeOf, redoButton, rowsIn, sheet, undoButton, viewport } from './helpers/page';

/**
 * A press on the page, followed until it lifts, is one gesture: a drag of a
 * shape, a stroke of the pen, a shape being drawn. These tests are about what
 * every gesture has in common, whichever tool started it.
 *
 * A gesture follows the one pointer that started it. It is dropped, with
 * nothing changed, by Esc, or when the tool or the page is changed from the
 * keyboard while it is under way. It is dropped too when the page it was
 * started on is changed under it, as by Delete or Undo: the key does what it
 * does, and the drag is over.
 */
const shapes = (page: Page): Locator => page.locator('.op-shape:not(.op-shape-preview)');
const ink = (page: Page): Locator => page.locator('.op-ink');

/** Draws a rectangle and leaves it selected, with the Select tool active. */
async function addShape(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.keyboard.press('u');
  await drag(page, from, to);
  await expect(viewport(page)).toHaveAttribute('data-tool', 'select');
}

/** Moves the mouse, with its button as it is, to a point in screen pixels from the sheet's top-left. */
async function moveTo(page: Page, x: number, y: number): Promise<void> {
  const box = (await sheet(page).boundingBox())!;
  await page.mouse.move(box.x + x, box.y + y, { steps: 3 });
}

/**
 * Sends the page an event from a pointer other than the mouse, as a second
 * finger on a touch screen would. It lands on whatever is at that point.
 */
async function otherPointer(page: Page, type: 'pointerdown' | 'pointerup', x: number, y: number): Promise<void> {
  const box = (await sheet(page).boundingBox())!;
  await page.evaluate(
    ([kind, clientX, clientY]) => {
      const target = document.elementFromPoint(clientX, clientY) ?? document.body;
      target.dispatchEvent(new PointerEvent(kind, { pointerId: 99, pointerType: 'touch', button: 0, bubbles: true, clientX, clientY }));
    },
    [type, box.x + x, box.y + y] as const,
  );
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
});

test.describe('Esc drops what is being done with the pointer', () => {
  test('a shape being dragged goes back where it was, and stays selected', async ({ page }) => {
    await addShape(page, [100, 120], [220, 200]);
    const before = await placeOf(page, shapes(page));

    await drag(page, [160, 160], [300, 320], { release: false });
    expect((await placeOf(page, shapes(page))).x).toBeGreaterThan(before.x + 100);
    await page.keyboard.press('Escape');
    expect(await placeOf(page, shapes(page))).toEqual(before);

    // Letting go afterwards does nothing, wherever the pointer has got to.
    await moveTo(page, 340, 360);
    await page.mouse.up();
    expect(await placeOf(page, shapes(page))).toEqual(before);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Add Shape/);
    await expect(shapes(page)).toContainClass('is-selected');

    // And the next drag works as usual.
    await drag(page, [160, 160], [200, 160]);
    expect((await placeOf(page, shapes(page))).x).toBeCloseTo(before.x + 40, 0);
  });

  test('a shape being drawn is not added', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [100, 120], [220, 200], { release: false });
    await expect(page.locator('.op-shape-preview')).toHaveCount(1);

    await page.keyboard.press('Escape');
    await expect(page.locator('.op-shape-preview')).toHaveCount(0);
    await page.mouse.up();
    await expect(shapes(page)).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('a stroke being drawn is not added', async ({ page }) => {
    await page.keyboard.press('b');
    await drag(page, [100, 120], [260, 200], { release: false });
    await expect(page.locator('.op-ink-drawing')).toHaveCount(1);

    await page.keyboard.press('Escape');
    await expect(page.locator('.op-ink-drawing')).toHaveCount(0);
    await page.mouse.up();
    await expect(ink(page)).toHaveCount(0);
  });
});

test.describe('Shift pressed or let go with the pointer still', () => {
  test('changes the shape being drawn at once, and what is saved is what was shown', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [100, 120], [260, 180], { release: false });
    const preview = page.locator('.op-shape-preview');
    expect((await placeOf(page, preview)).height).toBeCloseTo(60, 0);

    // Shift makes a rectangle a square, as wide as the longer side.
    await page.keyboard.down('Shift');
    expect((await placeOf(page, preview)).height).toBeCloseTo(160, 0);
    await page.keyboard.up('Shift');
    expect((await placeOf(page, preview)).height).toBeCloseTo(60, 0);
    await page.keyboard.down('Shift');
    await page.mouse.up();
    await page.keyboard.up('Shift');

    const drawn = await placeOf(page, shapes(page));
    expect(drawn.width).toBeCloseTo(160, 0);
    expect(drawn.height).toBeCloseTo(160, 0);
  });
});

test.describe('changing what the pointer is for drops what it was doing', () => {
  test('turning the page while dragging leaves the shape where it was', async ({ page }) => {
    await addShape(page, [100, 120], [220, 200]);
    const before = await placeOf(page, shapes(page));
    await page.getByRole('button', { name: 'New portrait page' }).click();
    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 2');

    // The shape is selected, so an arrow would nudge it. Page Down turns the page whatever is selected.
    await drag(page, [160, 160], [300, 320], { release: false });
    await page.keyboard.press('PageDown');
    await expect(counter(page)).toHaveText('2 / 2');
    await page.mouse.up();

    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 2');
    expect(await placeOf(page, shapes(page))).toEqual(before);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Add Page/);
  });

  test('choosing another tool while drawing a stroke does not add it', async ({ page }) => {
    await page.keyboard.press('b');
    await drag(page, [100, 120], [260, 200], { release: false });
    await page.keyboard.press('v');
    await expect(viewport(page)).toHaveAttribute('data-tool', 'select');
    await expect(page.locator('.op-ink-drawing')).toHaveCount(0);
    await page.mouse.up();
    await expect(ink(page)).toHaveCount(0);
  });
});

test.describe('a key that changes the page drops what the pointer was doing, and then does what it does', () => {
  const handles = (page: Page): Locator => page.locator('.op-overlay .op-handle');

  test('Delete while a handle is dragged deletes the shape, with no handles left behind and nothing to complain of', async ({ page }) => {
    await addShape(page, [100, 120], [220, 200]);
    await expect(handles(page)).toHaveCount(8);
    // By its bottom-right corner.
    await drag(page, [220, 200], [280, 260], { release: false });
    expect((await placeOf(page, shapes(page))).width).toBeGreaterThan(150);

    await page.keyboard.press('Backspace');
    await expect(shapes(page)).toHaveCount(0);
    await expect(handles(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(handles(page)).toHaveCount(0);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Delete/);

    // Undo brings it back the size it was before the drag began.
    await undoButton(page).click();
    const back = await placeOf(page, shapes(page));
    expect(back.width).toBeCloseTo(120, 0);
    expect(back.height).toBeCloseTo(80, 0);
  });

  test('Undo while a shape is dragged undoes what was there to undo, and the drag moves nothing', async ({ page }) => {
    await addShape(page, [100, 120], [220, 200]);
    const before = await placeOf(page, shapes(page));
    await drag(page, [160, 160], [300, 320], { release: false });

    await page.keyboard.press('Meta+z');
    await expect(shapes(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();

    await redoButton(page).click();
    expect(await placeOf(page, shapes(page))).toEqual(before);
  });

  test('Duplicate while a shape is dragged leaves the one copy it makes, and the drag moves nothing', async ({ page }) => {
    await addShape(page, [100, 120], [220, 200]);
    const before = await placeOf(page, shapes(page));
    await drag(page, [160, 160], [300, 320], { release: false });

    await page.keyboard.press('Meta+d');
    await expect(shapes(page)).toHaveCount(2);
    await page.mouse.up();
    await expect(shapes(page)).toHaveCount(2);
    expect(await placeOf(page, shapes(page).first())).toEqual(before);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Duplicate/);
  });
});

test.describe('what leaves the page as it is does not drop what the pointer is doing', () => {
  test('saving the lesson while a shape is dragged leaves the drag to finish', async ({ page }) => {
    await addShape(page, [100, 120], [220, 200]);
    const before = await placeOf(page, shapes(page));
    await drag(page, [160, 160], [200, 190], { release: false });

    // The lesson is saved as it stands, without the move, and is told so when the file is written.
    await saveToDisk(page);
    await moveTo(page, 260, 240);
    expect((await placeOf(page, shapes(page))).x).toBeCloseTo(before.x + 100, 0);
    await page.mouse.up();

    const after = await placeOf(page, shapes(page));
    expect(after.x).toBeCloseTo(before.x + 100, 0);
    expect(after.y).toBeCloseTo(before.y + 80, 0);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Move/);
  });
});

test.describe('a gesture follows the one pointer that started it', () => {
  test('another pointer lifting does not end the drag of a shape', async ({ page }) => {
    await addShape(page, [100, 120], [220, 200]);
    const before = await placeOf(page, shapes(page));

    await drag(page, [160, 160], [200, 190], { release: false });
    await otherPointer(page, 'pointerup', 400, 400);
    // Still being dragged: it goes on following the mouse, and nothing is saved yet.
    await moveTo(page, 260, 240);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Add Shape/);
    await page.mouse.up();

    const after = await placeOf(page, shapes(page));
    expect(after.x).toBeCloseTo(before.x + 100, 0);
    expect(after.y).toBeCloseTo(before.y + 80, 0);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Move/);
  });

  test('another pointer pressing elsewhere does not start anything, or let go of the selection', async ({ page }) => {
    await addShape(page, [100, 120], [220, 200]);
    const before = await placeOf(page, shapes(page));

    await drag(page, [160, 160], [200, 190], { release: false });
    await otherPointer(page, 'pointerdown', 400, 400);
    await otherPointer(page, 'pointerup', 400, 400);
    await moveTo(page, 260, 240);
    await page.mouse.up();

    await expect(shapes(page)).toContainClass('is-selected');
    expect((await placeOf(page, shapes(page))).x).toBeCloseTo(before.x + 100, 0);
  });

  test('another pointer lifting does not finish a shape being drawn', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [100, 120], [160, 160], { release: false });
    await otherPointer(page, 'pointerup', 400, 400);
    await expect(shapes(page)).toHaveCount(0);
    await expect(page.locator('.op-shape-preview')).toHaveCount(1);

    await moveTo(page, 260, 240);
    await page.mouse.up();
    await expect(shapes(page)).toHaveCount(1);
    const drawn = await placeOf(page, shapes(page));
    expect(drawn.width).toBeCloseTo(160, 0);
    expect(drawn.height).toBeCloseTo(120, 0);
  });

  test('another pointer lifting does not drop a row being dragged in the layers panel', async ({ page }) => {
    for (const [label, y] of [['A', 100], ['B', 200], ['C', 300]] as const) {
      await addShape(page, [100, y], [220, y + 60]);
      await page.getByLabel('Label').fill(label);
      await page.getByLabel('Label').press('Enter');
    }
    expect(await rowsIn(page, 'Middle')).toEqual(['C', 'B', 'A']);

    // Drag the top row, C, to below A.
    const from = (await layerRow(page, 'C').locator('.pick').boundingBox())!;
    const to = (await layerRow(page, 'A').locator('.pick').boundingBox())!;
    await page.mouse.move(from.x + 40, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 40, (from.y + to.y) / 2, { steps: 3 });
    await otherPointer(page, 'pointerup', 400, 400);
    expect(await rowsIn(page, 'Middle')).toEqual(['C', 'B', 'A']);

    await page.mouse.move(to.x + 40, to.y + to.height - 3, { steps: 3 });
    await page.mouse.up();
    expect(await rowsIn(page, 'Middle')).toEqual(['B', 'A', 'C']);
  });

  test('a pointer that presses again without having lifted starts afresh', async ({ page }) => {
    await addShape(page, [100, 120], [220, 200]);
    const before = await placeOf(page, shapes(page));
    const press = (x: number, y: number): Promise<void> => otherPointer(page, 'pointerdown', x, y);

    // The lift was lost, as can happen when a window loses the pointer part-way.
    await press(160, 160);
    // The same pointer pressing on the empty page is a new press: it lets go of the selection.
    await press(400, 400);
    await expect(shapes(page)).not.toContainClass('is-selected');
    await otherPointer(page, 'pointerup', 400, 400);
    expect(await placeOf(page, shapes(page))).toEqual(before);
  });
});
