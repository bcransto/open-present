import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readLessonFile } from '../../src/format';
import { buildPdf } from '../helpers/minimal-pdf';
import { fakeDisk, readDiskFile, setDisk, storedCopies } from './helpers/disk';

const sheet = (page: Page) => page.locator('.op-page');
const viewport = (page: Page) => page.locator('.op-viewport');
/** Strokes of permanent ink, which are objects. */
const ink = (page: Page) => page.locator('.op-ink');
/** Strokes of class ink, not counting one that is being drawn. */
const classInk = (page: Page) => page.locator('.op-class-ink path:not(.op-ink-drawing)');
const drawing = (page: Page) => page.locator('.op-ink-drawing');
const shapes = (page: Page) => page.locator('.op-shape');
const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Tools' });
const toolButton = (page: Page, name: string) => toolbar(page).getByRole('button', { name, exact: true });
const modeButton = (page: Page, name: 'Prep' | 'Teach') =>
  page.getByRole('group', { name: 'Mode' }).getByRole('button', { name });
const layers = (page: Page) => page.getByRole('complementary', { name: 'Layers' });
const layerGroup = (page: Page, name: 'Upper' | 'Middle' | 'Base') =>
  layers(page).getByRole('region', { name: `${name} layer` });
const undoButton = (page: Page) => page.getByRole('button', { name: 'Undo' });
const counter = (page: Page) => page.getByRole('status');

async function rowsIn(page: Page, name: 'Upper' | 'Middle' | 'Base'): Promise<string[]> {
  return layerGroup(page, name).locator('.row .name').allTextContents();
}

async function expectTool(page: Page, name: string): Promise<void> {
  await expect(toolButton(page, name)).toHaveAttribute('aria-pressed', 'true');
  await expect(viewport(page)).toHaveAttribute('data-tool', name.toLowerCase());
}

/** Drags on the page through the given points, in screen pixels from the sheet's top-left. */
async function stroke(page: Page, ...points: Array<[number, number]>): Promise<void> {
  const box = (await sheet(page).boundingBox())!;
  const [first, ...rest] = points;
  await page.mouse.move(box.x + first![0], box.y + first![1]);
  await page.mouse.down();
  for (const [x, y] of rest) await page.mouse.move(box.x + x, box.y + y, { steps: 4 });
  await page.mouse.up();
}

async function clickPage(page: Page, x: number, y: number): Promise<void> {
  await sheet(page).click({ position: { x, y } });
}

/** Draws a filled rectangle in prep, and leaves the Select tool active. */
async function addShape(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.keyboard.press('u');
  await stroke(page, from, to);
  await expect(viewport(page)).toHaveAttribute('data-tool', 'select');
}

/** Where a stroke is on screen, relative to the sheet's top-left. */
async function placeOf(page: Page, locator: Locator) {
  const origin = (await sheet(page).boundingBox())!;
  const box = (await locator.boundingBox())!;
  return { left: box.x - origin.x, top: box.y - origin.y, right: box.x - origin.x + box.width, bottom: box.y - origin.y + box.height };
}

async function teach(page: Page): Promise<void> {
  await modeButton(page, 'Teach').click();
  await expect(modeButton(page, 'Teach')).toHaveAttribute('aria-pressed', 'true');
}

async function prep(page: Page): Promise<void> {
  await modeButton(page, 'Prep').click();
  await expect(modeButton(page, 'Prep')).toHaveAttribute('aria-pressed', 'true');
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
});

test.describe('the pen, while preparing', () => {
  test('B picks it, and it has a button', async ({ page }) => {
    await page.keyboard.press('b');
    await expectTool(page, 'Pen');
    await page.keyboard.press('v');
    await toolButton(page, 'Pen').click();
    await expectTool(page, 'Pen');
  });

  test('draws a stroke of permanent ink on the Upper layer, where the pointer went', async ({ page }) => {
    await page.keyboard.press('b');
    await stroke(page, [100, 200], [200, 150], [300, 220]);

    await expect(ink(page)).toHaveCount(1);
    await expect(classInk(page)).toHaveCount(0);
    await expect(drawing(page)).toHaveCount(0);
    expect(await rowsIn(page, 'Upper')).toEqual(['Ink']);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Draw/);

    // The stroke runs the width of the drag. Its one sharp corner, at the top,
    // is rounded off a little, as a smoothed line is.
    const place = await placeOf(page, ink(page).locator('path'));
    expect(place.left).toBeGreaterThan(92);
    expect(place.left).toBeLessThan(102);
    expect(place.right).toBeGreaterThan(298);
    expect(place.right).toBeLessThan(308);
    expect(place.top).toBeGreaterThan(142);
    expect(place.top).toBeLessThan(165);
    expect(place.bottom).toBeGreaterThan(218);
    expect(place.bottom).toBeLessThan(228);
  });

  test('shows the stroke growing under the pen while it is being drawn', async ({ page }) => {
    await page.keyboard.press('b');
    const box = (await sheet(page).boundingBox())!;
    const width = async (): Promise<number> => (await drawing(page).boundingBox())!.width;

    await page.mouse.move(box.x + 100, box.y + 200);
    await page.mouse.down();
    // On the press there is a dot.
    await expect(drawing(page)).toHaveCount(1);
    expect(await width()).toBeLessThan(14);

    // As the pen moves, the stroke follows it, before the pen lifts.
    await page.mouse.move(box.x + 200, box.y + 210, { steps: 5 });
    await expect.poll(width).toBeGreaterThan(90);
    await page.mouse.move(box.x + 300, box.y + 220, { steps: 5 });
    await expect.poll(width).toBeGreaterThan(190);
    await expect(ink(page)).toHaveCount(0);

    const shown = (await drawing(page).boundingBox())!;
    await page.mouse.up();
    await expect(drawing(page)).toHaveCount(0);
    await expect(ink(page)).toHaveCount(1);
    // What was shown while drawing is what is left on the page.
    const kept = (await ink(page).locator('path').boundingBox())!;
    expect(kept.x).toBeCloseTo(shown.x, 0);
    expect(kept.width).toBeCloseTo(shown.width, 0);
  });

  test('shows class ink growing under the pen while teaching, too', async ({ page }) => {
    await teach(page);
    await page.keyboard.press('b');
    const box = (await sheet(page).boundingBox())!;

    await page.mouse.move(box.x + 100, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 400, box.y + 230, { steps: 8 });

    await expect.poll(async () => (await drawing(page).boundingBox())!.width).toBeGreaterThan(290);
    await expect(classInk(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(classInk(page)).toHaveCount(1);
  });

  test('a tap leaves a dot', async ({ page }) => {
    await page.keyboard.press('b');
    await clickPage(page, 200, 200);

    await expect(ink(page)).toHaveCount(1);
    const place = await placeOf(page, ink(page).locator('path'));
    expect(place.right - place.left).toBeLessThan(14);
    expect((place.left + place.right) / 2).toBeCloseTo(200, -1);
  });

  test('stays the active tool, so one stroke can follow another', async ({ page }) => {
    await page.keyboard.press('b');
    await stroke(page, [100, 200], [300, 200]);
    await stroke(page, [100, 260], [300, 260]);

    await expect(ink(page)).toHaveCount(2);
    await expectTool(page, 'Pen');
    await undoButton(page).click();
    await expect(ink(page)).toHaveCount(1);
  });

  test('draws in the colour and width chosen', async ({ page }) => {
    await page.keyboard.press('b');
    const pen = page.getByRole('region', { name: 'Pen' });
    await stroke(page, [100, 150], [300, 150]);

    await pen.getByRole('button', { name: 'Red' }).click();
    await pen.getByRole('button', { name: 'Marker' }).click();
    await stroke(page, [100, 300], [300, 300]);

    const first = ink(page).nth(0).locator('path');
    const second = ink(page).nth(1).locator('path');
    await expect(first).toHaveAttribute('fill', '#1c2530');
    await expect(second).toHaveAttribute('fill', '#c0392b');
    const thin = await placeOf(page, first);
    const thick = await placeOf(page, second);
    expect(thick.bottom - thick.top).toBeGreaterThan((thin.bottom - thin.top) * 3);
  });

  test('cannot draw off the edge of the page', async ({ page }) => {
    await page.keyboard.press('b');
    await stroke(page, [100, 100], [-200, 100]);

    const place = await placeOf(page, ink(page).locator('path'));
    expect(place.left).toBeGreaterThan(-6);
  });
});

test.describe('the prep/teach switch', () => {
  test('is always in view, starts on Prep, and makes Teach obvious', async ({ page }) => {
    await expect(modeButton(page, 'Prep')).toHaveAttribute('aria-pressed', 'true');
    const bar = page.locator('header.bar');
    const prepColour = await bar.evaluate((element) => getComputedStyle(element).backgroundColor);

    await teach(page);

    await expect(modeButton(page, 'Prep')).toHaveAttribute('aria-pressed', 'false');
    await expect(bar).toHaveAttribute('data-mode', 'teach');
    expect(await bar.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(prepColour);
    await expect(modeButton(page, 'Prep')).toBeVisible();
  });

  test('hides both panels while teaching, so the page fills the window beside a slim tool strip', async ({ page }) => {
    const before = (await viewport(page).boundingBox())!;
    await teach(page);

    await expect(layers(page)).toHaveCount(0);
    await expect(page.getByRole('complementary', { name: 'Tool controls' })).toHaveCount(0);
    const after = (await viewport(page).boundingBox())!;
    const strip = (await page.locator('.strip').boundingBox())!;
    expect(after.x).toBe(0);
    expect(after.width).toBeGreaterThan(before.width + 400);
    expect(after.x + after.width).toBeCloseTo(strip.x, 0);
    expect(strip.width).toBeLessThan(60);

    await prep(page);
    await expect(layers(page)).toBeVisible();
    expect((await viewport(page).boundingBox())!.width).toBeCloseTo(before.width, 0);
  });

  test('offers only Select, Pen, Eraser and Hand while teaching', async ({ page }) => {
    await page.keyboard.press('t');
    await teach(page);

    await expect(toolbar(page).getByRole('button')).toHaveText(['', '', '', '']);
    expect(await toolbar(page).getByRole('button').evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')))).toEqual([
      'Select',
      'Pen',
      'Eraser',
      'Hand',
    ]);
    // The Text tool was active. It is not a teaching tool, so Select takes over.
    await expectTool(page, 'Select');

    await page.keyboard.press('t');
    await expectTool(page, 'Select');
    await page.keyboard.press('u');
    await expectTool(page, 'Select');
    await page.keyboard.press('b');
    await expectTool(page, 'Pen');
  });

  test('keeps the Pen, Eraser or Hand active across the switch', async ({ page }) => {
    await page.keyboard.press('b');
    await teach(page);
    await expectTool(page, 'Pen');
    await prep(page);
    await expectTool(page, 'Pen');
  });

  test('while teaching, nothing on the page can be selected, moved or deleted', async ({ page }) => {
    await addShape(page, [100, 120], [260, 240]);
    const before = await placeOf(page, shapes(page));
    await teach(page);

    await clickPage(page, 180, 180);
    await expect(page.locator('.is-selected')).toHaveCount(0);
    await stroke(page, [180, 180], [320, 300]);
    await page.keyboard.press('Meta+a');
    await page.keyboard.press('Delete');

    await expect(shapes(page)).toHaveCount(1);
    await expect(ink(page)).toHaveCount(0);
    await prep(page);
    expect((await placeOf(page, shapes(page))).left).toBeCloseTo(before.left, 0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Add Shape/);
  });

  test('an object that starts hidden shows faintly while preparing and not at all while teaching', async ({ page }) => {
    await addShape(page, [100, 120], [260, 240]);
    await layers(page).getByRole('button', { name: 'Starts hidden' }).click();
    await expect(shapes(page)).toBeVisible();
    await expect(shapes(page)).toContainClass('starts-hidden');

    await teach(page);
    await expect(shapes(page)).toBeHidden();

    await prep(page);
    await expect(shapes(page)).toBeVisible();
  });

  test('a reload in the middle of a class comes back in teach mode', async ({ page }) => {
    await page.keyboard.press('b');
    await stroke(page, [100, 200], [300, 200]);
    await teach(page);
    await expect.poll(async () => (await storedCopies(page)).length).toBe(1);
    await page.waitForTimeout(1200);

    await page.reload();

    await expect(modeButton(page, 'Teach')).toHaveAttribute('aria-pressed', 'true');
    await expect(ink(page)).toHaveCount(1);
    await expect(layers(page)).toHaveCount(0);
  });
});

test.describe('the pen, while teaching', () => {
  test.beforeEach(async ({ page }) => {
    await teach(page);
    await page.keyboard.press('b');
  });

  test('draws class ink, not an object', async ({ page }) => {
    await stroke(page, [100, 200], [300, 250]);

    await expect(classInk(page)).toHaveCount(1);
    await expect(ink(page)).toHaveCount(0);

    await prep(page);
    expect(await rowsIn(page, 'Upper')).toEqual([]);
    await expect(layers(page).getByRole('button', { name: 'Clear' })).toBeEnabled();
  });

  test('has its colours and widths in the tool strip, since there is no panel', async ({ page }) => {
    const strip = page.locator('.strip');
    await strip.getByRole('button', { name: 'Blue' }).click();
    await strip.getByRole('button', { name: 'Thick' }).click();
    await stroke(page, [100, 200], [300, 200]);

    await expect(classInk(page)).toHaveAttribute('fill', '#0b6e8f');
    const place = await placeOf(page, classInk(page));
    const scale = (await sheet(page).boundingBox())!.width / 612;
    expect(place.bottom - place.top).toBeCloseTo(6 * scale, -1);
  });

  test('can be undone a stroke at a time', async ({ page }) => {
    await stroke(page, [100, 200], [300, 200]);
    await stroke(page, [100, 260], [300, 260]);
    await page.keyboard.press('Meta+z');
    await expect(classInk(page)).toHaveCount(1);
    await page.keyboard.press('Shift+Meta+z');
    await expect(classInk(page)).toHaveCount(2);
  });
});

/** One stroke of permanent ink at y = 200 and one of class ink at y = 300, both from x = 100 to 300. Ends in prep. */
async function bothKinds(page: Page): Promise<void> {
  await page.keyboard.press('b');
  await stroke(page, [100, 200], [300, 200]);
  await teach(page);
  // The page is larger while teaching, so the same place on the page is at other pixels.
  const grown = (await sheet(page).boundingBox())!.width;
  await prep(page);
  const scale = grown / (await sheet(page).boundingBox())!.width;
  await teach(page);
  await stroke(page, [100 * scale, 300 * scale], [300 * scale, 300 * scale]);
  await prep(page);
  await expect(ink(page)).toHaveCount(1);
  await expect(classInk(page)).toHaveCount(1);
}

test.describe('clearing class ink', () => {
  test.beforeEach(async ({ page }) => {
    await bothKinds(page);
  });

  test('with the C key leaves permanent ink where it is', async ({ page }) => {
    await page.keyboard.press('c');

    await expect(classInk(page)).toHaveCount(0);
    await expect(ink(page)).toHaveCount(1);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Clear Class Ink/);

    await undoButton(page).click();
    await expect(classInk(page)).toHaveCount(1);
  });

  test('with the Clear button in the layers panel does the same', async ({ page }) => {
    await layers(page).getByRole('button', { name: 'Clear' }).click();
    await expect(classInk(page)).toHaveCount(0);
    await expect(ink(page)).toHaveCount(1);
    await expect(layers(page).getByRole('button', { name: 'Clear' })).toBeDisabled();
  });

  test('with the eraser’s button does the same, while preparing or teaching', async ({ page }) => {
    await page.keyboard.press('e');
    await page.getByRole('region', { name: 'Eraser' }).getByRole('button', { name: 'Clear class ink on this page' }).click();
    await expect(classInk(page)).toHaveCount(0);
    await expect(ink(page)).toHaveCount(1);

    await undoButton(page).click();
    await teach(page);
    await page.locator('.strip').getByRole('button', { name: 'Clear class ink on this page' }).click();
    await expect(classInk(page)).toHaveCount(0);
    await expect(ink(page)).toHaveCount(1);
  });

  test('clears only the page in view', async ({ page }) => {
    await page.getByRole('button', { name: 'New portrait page' }).click();
    await expect(counter(page)).toHaveText('2 / 2');
    await teach(page);
    await page.keyboard.press('b');
    await stroke(page, [100, 200], [300, 200]);
    await page.keyboard.press('c');
    await expect(classInk(page)).toHaveCount(0);

    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 2');
    await expect(classInk(page)).toHaveCount(1);
  });
});

test.describe('saving ink', () => {
  test('both kinds are in the saved file, and come back when it is opened', async ({ page }) => {
    await bothKinds(page);
    await setDisk(page, { saveAs: 'Ink.op' });
    await page.keyboard.press('Meta+s');
    await expect(page.locator('header .state')).toHaveCount(0);

    const saved = readLessonFile((await readDiskFile(page, 'Ink.op'))!).lesson.pages[0]!;
    expect(saved.objects).toMatchObject([{ type: 'ink', layer: 'upper', color: '#1c2530', width: 3 }]);
    expect(saved.classInk).toMatchObject([{ color: '#1c2530', width: 3 }]);
    const permanent = saved.objects[0] as { points: number[][] };
    expect(permanent.points.length).toBeGreaterThan(2);
    expect(permanent.points.every((point) => point.length === 3 && point[2] === 0.5)).toBe(true);
    expect(saved.classInk[0]!.points.length).toBeGreaterThan(2);

    const before = {
      ink: await placeOf(page, ink(page).locator('path')),
      classInk: await placeOf(page, classInk(page)),
    };
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: 'New Lesson' }).click();
    await expect(ink(page)).toHaveCount(0);
    await expect(classInk(page)).toHaveCount(0);

    await setDisk(page, { open: 'Ink.op' });
    await page.keyboard.press('Meta+o');

    await expect(ink(page)).toHaveCount(1);
    await expect(classInk(page)).toHaveCount(1);
    const after = {
      ink: await placeOf(page, ink(page).locator('path')),
      classInk: await placeOf(page, classInk(page)),
    };
    for (const kind of ['ink', 'classInk'] as const) {
      for (const edge of ['left', 'top', 'right', 'bottom'] as const) {
        expect(after[kind][edge], `${kind} ${edge}`).toBeCloseTo(before[kind][edge], 0);
      }
    }
  });
});

test.describe('the eraser', () => {
  test('E picks it, and it has a button', async ({ page }) => {
    await page.keyboard.press('e');
    await expectTool(page, 'Eraser');
  });

  test('while preparing, removes every stroke it touches, whole, as one step', async ({ page }) => {
    await bothKinds(page);
    await page.keyboard.press('b');
    await stroke(page, [100, 400], [300, 400]);
    await expect(ink(page)).toHaveCount(2);

    await page.keyboard.press('e');
    // Down through the first two strokes, well clear of the third.
    await stroke(page, [200, 170], [200, 330]);

    await expect(ink(page)).toHaveCount(1);
    await expect(classInk(page)).toHaveCount(0);
    expect((await placeOf(page, ink(page).locator('path'))).top).toBeGreaterThan(390);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Erase/);

    await undoButton(page).click();
    await expect(ink(page)).toHaveCount(2);
    await expect(classInk(page)).toHaveCount(1);
  });

  test('fades a stroke when it touches it, and removes it when it lifts', async ({ page }) => {
    await page.keyboard.press('b');
    await stroke(page, [100, 200], [300, 200]);
    await page.keyboard.press('e');

    const box = (await sheet(page).boundingBox())!;
    await page.mouse.move(box.x + 200, box.y + 170);
    await page.mouse.down();
    await page.mouse.move(box.x + 200, box.y + 230, { steps: 6 });
    await expect(ink(page)).toContainClass('is-erasing');
    await expect(ink(page)).toHaveCount(1);

    await page.mouse.up();
    await expect(ink(page)).toHaveCount(0);
  });

  test('misses a stroke it does not come near', async ({ page }) => {
    await page.keyboard.press('b');
    await stroke(page, [100, 200], [300, 200]);
    await page.keyboard.press('e');
    await stroke(page, [100, 240], [300, 240]);

    await expect(ink(page)).toHaveCount(1);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Draw/);
  });

  test('while teaching, only touches class ink', async ({ page }) => {
    await bothKinds(page);
    await teach(page);
    await page.keyboard.press('e');

    // Straight down the page through the middle of both strokes.
    const origin = (await sheet(page).boundingBox())!;
    const permanent = (await ink(page).locator('path').boundingBox())!;
    const temporary = (await classInk(page).boundingBox())!;
    const x = permanent.x + permanent.width / 2 - origin.x;
    await stroke(page, [x, permanent.y - origin.y - 40], [x, temporary.y - origin.y + 40]);

    await expect(classInk(page)).toHaveCount(0);
    await expect(ink(page)).toHaveCount(1);
    await expect(ink(page)).not.toContainClass('is-erasing');
  });
});

test.describe('ink never blocks a click', () => {
  test('with the Select tool, a click passes through class ink to the shape under it', async ({ page }) => {
    await addShape(page, [100, 120], [300, 280]);
    await page.keyboard.press('Escape');
    await teach(page);
    const grown = (await sheet(page).boundingBox())!.width;
    await prep(page);
    const scale = grown / (await sheet(page).boundingBox())!.width;
    await teach(page);
    await page.keyboard.press('b');
    await page.locator('.strip').getByRole('button', { name: 'Marker' }).click();
    await stroke(page, [120 * scale, 200 * scale], [280 * scale, 200 * scale]);
    await prep(page);
    await page.keyboard.press('v');

    // Right on the class ink stroke.
    await clickPage(page, 200, 200);

    await expect(shapes(page)).toContainClass('is-selected');
  });

  test('while preparing, the Select tool picks up permanent ink by the stroke itself and nothing around it', async ({ page }) => {
    await addShape(page, [100, 120], [300, 280]);
    await page.keyboard.press('b');
    await stroke(page, [120, 150], [280, 250]);
    await page.keyboard.press('v');

    // On the stroke: the ink.
    await clickPage(page, 200, 200);
    await expect(ink(page)).toContainClass('is-selected');
    await expect(shapes(page)).not.toContainClass('is-selected');

    // Inside the ink's bounding box but off the stroke: the shape underneath.
    await clickPage(page, 260, 165);
    await expect(shapes(page)).toContainClass('is-selected');
    await expect(ink(page)).not.toContainClass('is-selected');
  });
});

test.describe('permanent ink is an ordinary object', () => {
  test.beforeEach(async ({ page }) => {
    await page.keyboard.press('b');
    await stroke(page, [120, 150], [280, 250]);
    await page.keyboard.press('v');
  });

  test('it can be selected, dragged and deleted', async ({ page }) => {
    const before = await placeOf(page, ink(page).locator('path'));
    await stroke(page, [200, 200], [260, 300]);

    await expect(ink(page)).toContainClass('is-selected');
    const after = await placeOf(page, ink(page).locator('path'));
    expect(after.left - before.left).toBeCloseTo(60, 0);
    expect(after.top - before.top).toBeCloseTo(100, 0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Move/);

    await page.keyboard.press('Delete');
    await expect(ink(page)).toHaveCount(0);
    await page.keyboard.press('Meta+z');
    await page.keyboard.press('Meta+z');
    expect((await placeOf(page, ink(page).locator('path'))).left).toBeCloseTo(before.left, 0);
  });

  test('a shape whose row is dragged to Upper, above the ink, sits above it', async ({ page }) => {
    await addShape(page, [100, 120], [300, 280]);
    expect(await rowsIn(page, 'Upper')).toEqual(['Ink']);
    expect(await rowsIn(page, 'Middle')).toEqual(['Rectangle']);
    const stacking = async () => ({
      shape: Number(await shapes(page).evaluate((element) => getComputedStyle(element).zIndex)),
      ink: Number(await ink(page).evaluate((element) => getComputedStyle(element).zIndex)),
    });
    expect((await stacking()).ink).toBeGreaterThan((await stacking()).shape);

    const from = (await layers(page).locator('.row', { hasText: 'Rectangle' }).locator('.pick').boundingBox())!;
    const to = (await layers(page).locator('.row', { hasText: 'Ink' }).locator('.pick').boundingBox())!;
    await page.mouse.move(from.x + 40, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + 40, to.y + 12, { steps: 4 });
    await page.mouse.move(to.x + 40, to.y + 3, { steps: 3 });
    await page.mouse.up();

    expect(await rowsIn(page, 'Upper')).toEqual(['Rectangle', 'Ink']);
    expect((await stacking()).shape).toBeGreaterThan((await stacking()).ink);
  });

  test('it can be moved to another layer, under a shape', async ({ page }) => {
    await addShape(page, [100, 120], [300, 280]);
    await layers(page).locator('.row', { hasText: 'Ink' }).locator('.pick').click();
    await page.getByRole('region', { name: 'Arrange' }).getByRole('button', { name: 'Base' }).click();

    expect(await rowsIn(page, 'Base')).toEqual(['Ink']);
    const shapeZ = Number(await shapes(page).evaluate((element) => getComputedStyle(element).zIndex));
    const inkZ = Number(await ink(page).evaluate((element) => getComputedStyle(element).zIndex));
    expect(shapeZ).toBeGreaterThan(inkZ);
  });
});

test.describe('the hand', () => {
  test('H picks it, and a drag scrolls a portrait page without drawing anything', async ({ page }) => {
    await page.keyboard.press('h');
    await expectTool(page, 'Hand');
    expect(await viewport(page).evaluate((element) => element.scrollTop)).toBe(0);

    await stroke(page, [300, 400], [300, 250]);

    expect(await viewport(page).evaluate((element) => element.scrollTop)).toBeCloseTo(150, 0);
    await expect(ink(page)).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();

    const box = (await viewport(page).boundingBox())!;
    await page.mouse.move(box.x + 300, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 300, box.y + 600, { steps: 4 });
    await page.mouse.up();
    expect(await viewport(page).evaluate((element) => element.scrollTop)).toBe(0);
  });
});

test.describe('ink over a PDF', () => {
  test('is drawn above the PDF page, in both modes', async ({ page }) => {
    await page.locator('input[type="file"]').setInputFiles({
      name: 'Notes.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(buildPdf([{ width: 612, height: 792 }])),
    });
    await expect(page.locator('canvas.op-background')).toBeVisible();

    await page.keyboard.press('b');
    await stroke(page, [100, 200], [300, 200]);
    await teach(page);
    await stroke(page, [100, 300], [300, 300]);

    await expect(ink(page)).toHaveCount(1);
    await expect(classInk(page)).toHaveCount(1);
    await expect(page.locator('canvas.op-background')).toBeVisible();
  });
});
