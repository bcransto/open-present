import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readLessonFile, writeLessonFile } from '../../src/format';
import { buildPdf } from '../helpers/minimal-pdf';
import { fakeDisk, readDiskFile, setDisk, storedCopies } from './helpers/disk';
import { classInk, clickPage, counter, drag, expectTool, layers, modeButton, openLessonFile, placeOf, prep, rowsIn, sheet, stroke, swatch, teach, toolButton, undoButton, viewport } from './helpers/page';

/** Strokes of permanent ink, which are objects. */
const ink = (page: Page) => page.locator('.op-ink');
const drawing = (page: Page) => page.locator('.op-ink-drawing');
const shapes = (page: Page) => page.locator('.op-shape');
const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Tools' });

/** Draws a filled rectangle in prep, and goes back to Select. */
async function addShape(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.keyboard.press('u');
  await stroke(page, from, to);
  await page.keyboard.press('v');
  await expect(viewport(page)).toHaveAttribute('data-tool', 'select');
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

  test('offers only Select, Shape, Pen, Highlighter, Eraser and Hand while teaching', async ({ page }) => {
    await page.keyboard.press('t');
    await teach(page);

    await expect(toolbar(page).getByRole('button')).toHaveText(['', '', '', '', '', '']);
    expect(await toolbar(page).getByRole('button').evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')))).toEqual([
      'Select',
      'Shape',
      'Pen',
      'Highlighter',
      'Eraser',
      'Hand',
    ]);
    // The Text tool was active. It is not a teaching tool, so Select takes over.
    await expectTool(page, 'Select');

    await page.keyboard.press('t');
    await expectTool(page, 'Select');
    await page.keyboard.press('u');
    await expectTool(page, 'Shape');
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
    // Stored as it now is: the stroke in it, and being taught. A copy stored a moment before teaching began is not that.
    await expect.poll(async () => (await storedCopies(page)).map((copy) => [copy.teaching, copy.lessonJson.includes('"type":"ink"')])).toEqual([[true, true]]);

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

  test('draws class ink, on the class layer and not on Upper', async ({ page }) => {
    await stroke(page, [100, 200], [300, 250]);

    await expect(classInk(page)).toHaveCount(1);
    await expect(ink(page)).toHaveCount(0);

    await prep(page);
    expect(await rowsIn(page, 'Upper')).toEqual([]);
    expect(await rowsIn(page, 'Class')).toEqual(['Class ink']);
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

test.describe('the highlighter', () => {
  const YELLOW = '#ffd60a80';

  test('L picks it, and it has a button, while preparing and while teaching', async ({ page }) => {
    await page.keyboard.press('l');
    await expectTool(page, 'Highlighter');
    await page.keyboard.press('v');
    await toolButton(page, 'Highlighter').click();
    await expectTool(page, 'Highlighter');
    await teach(page);
    await expectTool(page, 'Highlighter');
    await page.keyboard.press('b');
    await page.keyboard.press('l');
    await expectTool(page, 'Highlighter');
  });

  test('draws see-through ink, wider than any the pen draws: permanent while preparing, and class ink while teaching', async ({ page }) => {
    await page.keyboard.press('b');
    await swatch(page, 'Pen width', 'Marker').click();
    await stroke(page, [100, 150], [300, 150]);
    await page.keyboard.press('l');
    await stroke(page, [100, 250], [300, 250]);

    await expect(ink(page)).toHaveCount(2);
    expect(await rowsIn(page, 'Upper')).toEqual(['Ink', 'Ink']);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Draw/);
    const marker = await placeOf(page, ink(page).nth(0).locator('path'));
    const highlight = await placeOf(page, ink(page).nth(1).locator('path'));
    await expect(ink(page).nth(1).locator('path')).toHaveAttribute('fill', YELLOW);
    expect(highlight.bottom - highlight.top).toBeGreaterThan(marker.bottom - marker.top + 2);
    // It stays in hand, as the pen does.
    await expectTool(page, 'Highlighter');

    await teach(page);
    await stroke(page, [100, 350], [300, 350]);
    await expect(classInk(page)).toHaveCount(1);
    await expect(classInk(page)).toHaveAttribute('fill', YELLOW);
    await expect(ink(page)).toHaveCount(2);
  });

  test('is saved as a stroke of ink like any other, in its colour and its width', async ({ page }) => {
    await page.keyboard.press('l');
    await stroke(page, [100, 250], [300, 250]);
    await page.keyboard.press('Meta+s');
    await expect(page.locator('header .state')).toHaveCount(0);
    const [saved] = readLessonFile((await readDiskFile(page, 'Untitled Lesson.op'))!).lesson.pages[0]!.objects;
    expect(Object.keys(saved!)).toEqual(['id', 'type', 'layer', 'z', 'color', 'width', 'points']);
    expect(saved).toMatchObject({ id: 'o1', type: 'ink', layer: 'upper', color: YELLOW, width: 20 });
  });

  test('has colours and widths of its own, and the pen has no highlighter among its colours', async ({ page }) => {
    await page.keyboard.press('b');
    const names = (group: Locator): Promise<Array<string | null>> => group.getByRole('button').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')));
    expect(await names(page.getByRole('group', { name: 'Pen color' }))).toEqual(['Black', 'Red', 'Blue', 'Green']);
    await page.keyboard.press('l');
    const controls = page.getByRole('region', { name: 'Highlighter' });
    expect(await names(controls.getByRole('group', { name: 'Highlighter color' }))).toEqual(['Yellow', 'Green', 'Pink', 'Blue']);
    expect(await names(controls.getByRole('group', { name: 'Highlighter width' }))).toEqual(['Narrow', 'Medium', 'Wide']);
    await expect(swatch(page, 'Highlighter color', 'Yellow')).toHaveAttribute('aria-pressed', 'true');
    await expect(swatch(page, 'Highlighter width', 'Medium')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('region', { name: 'Pen' })).toHaveCount(0);
  });

  test('keeps its colour and width apart from the pen’s, and both are as they were left when the app is next opened', async ({ page }) => {
    await page.keyboard.press('b');
    await swatch(page, 'Pen color', 'Red').click();
    await swatch(page, 'Pen width', 'Thick').click();
    await page.keyboard.press('l');
    // The pen's red and its width have not come with it.
    await expect(swatch(page, 'Highlighter color', 'Yellow')).toHaveAttribute('aria-pressed', 'true');
    await swatch(page, 'Highlighter color', 'Pink').click();
    await swatch(page, 'Highlighter width', 'Wide').click();
    await page.keyboard.press('b');
    await expect(swatch(page, 'Pen color', 'Red')).toHaveAttribute('aria-pressed', 'true');
    await expect(swatch(page, 'Pen width', 'Thick')).toHaveAttribute('aria-pressed', 'true');

    await stroke(page, [100, 150], [300, 150]);
    await page.keyboard.press('l');
    await stroke(page, [100, 250], [300, 250]);
    await expect(ink(page).nth(0).locator('path')).toHaveAttribute('fill', '#c0392b');
    await expect(ink(page).nth(1).locator('path')).toHaveAttribute('fill', '#ff6fb580');

    await page.reload();
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press('l');
    await expect(swatch(page, 'Highlighter color', 'Pink')).toHaveAttribute('aria-pressed', 'true');
    await expect(swatch(page, 'Highlighter width', 'Wide')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('b');
    await expect(swatch(page, 'Pen color', 'Red')).toHaveAttribute('aria-pressed', 'true');
    await expect(swatch(page, 'Pen width', 'Thick')).toHaveAttribute('aria-pressed', 'true');
  });

  test('has its colours and widths in the tool strip while teaching, since there is no panel', async ({ page }) => {
    await teach(page);
    await page.keyboard.press('l');
    const strip = page.locator('.strip');
    await strip.getByRole('group', { name: 'Highlighter color' }).getByRole('button', { name: 'Green' }).click();
    await strip.getByRole('group', { name: 'Highlighter width' }).getByRole('button', { name: 'Narrow' }).click();
    await stroke(page, [100, 200], [300, 200]);

    await expect(classInk(page)).toHaveAttribute('fill', '#5fd35f80');
    const place = await placeOf(page, classInk(page));
    const scale = (await sheet(page).boundingBox())!.width / 612;
    expect(place.bottom - place.top).toBeCloseTo(14 * scale, -1);
    // The pen's own are not shown with them.
    await expect(strip.getByRole('group', { name: 'Pen color' })).toHaveCount(0);
  });

  test('is rubbed out by the eraser as the pen’s ink is, and cleared with the class ink', async ({ page }) => {
    await teach(page);
    await page.keyboard.press('l');
    await stroke(page, [100, 200], [300, 200]);
    await page.keyboard.press('e');
    await stroke(page, [200, 150], [200, 250]);
    await expect(classInk(page)).toHaveCount(2);
    await page.keyboard.press('c');
    await expect(classInk(page)).toHaveCount(0);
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
    // With no class ink left, nor is its row, or its button.
    await expect(layers(page).getByRole('button', { name: 'Clear' })).toHaveCount(0);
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
    expect(saved.objects).toMatchObject([
      { type: 'ink', layer: 'upper', color: '#1c2530', width: 3 },
      { type: 'ink', layer: 'class', color: '#1c2530', width: 3 },
    ]);
    const [permanent, temporary] = saved.objects as Array<{ points: number[][] }>;
    expect(permanent!.points.length).toBeGreaterThan(2);
    expect(permanent!.points.every((point) => point.length === 3 && point[2] === 0.5)).toBe(true);
    expect(temporary!.points.length).toBeGreaterThan(2);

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
  /** The ring that shows how far the eraser reaches, while it is down. */
  const ring = (page: Page) => page.locator('.op-eraser');
  /** How many separate runs of ink a stroke's path is drawn as: one for a whole stroke. */
  const runsDrawn = async (path: Locator): Promise<number> => ((await path.getAttribute('d')) ?? '').split('M').length - 1;

  test('E picks it, and it has a button', async ({ page }) => {
    await page.keyboard.press('e');
    await expectTool(page, 'Eraser');
  });

  test('while preparing, rubs out of each stroke it crosses only where it crosses, as one step', async ({ page }) => {
    await bothKinds(page);
    await page.keyboard.press('b');
    await stroke(page, [100, 400], [300, 400]);
    await expect(ink(page)).toHaveCount(2);

    await page.keyboard.press('e');
    // Down through the first two strokes, well clear of the third.
    await stroke(page, [200, 170], [200, 330]);

    // Each is left as two strokes, either side of where the eraser went.
    await expect(ink(page)).toHaveCount(3);
    await expect(classInk(page)).toHaveCount(2);
    expect(await rowsIn(page, 'Upper')).toEqual(['Ink', 'Ink', 'Ink']);
    const places = await Promise.all([0, 1, 2].map((index) => placeOf(page, ink(page).nth(index).locator('path'))));
    const [left, right] = places.filter((place) => place.top < 300).sort((a, b) => a.left - b.left);
    expect(left!.left).toBeLessThan(105);
    expect(left!.right).toBeLessThan(200);
    expect(right!.left).toBeGreaterThan(200);
    expect(right!.right).toBeGreaterThan(295);
    // The gap is the eraser's width and no more.
    expect(right!.left - left!.right).toBeLessThan(40);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Erase/);

    await undoButton(page).click();
    await expect(ink(page)).toHaveCount(2);
    await expect(classInk(page)).toHaveCount(1);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Draw/);
    await page.keyboard.press('Shift+Meta+z');
    await expect(ink(page)).toHaveCount(3);
    await expect(classInk(page)).toHaveCount(2);
  });

  test('shows what is left as it goes, with a ring for its reach, and changes the lesson when it lifts', async ({ page }) => {
    await page.keyboard.press('b');
    await stroke(page, [100, 200], [300, 200]);
    await page.keyboard.press('e');
    const path = ink(page).locator('path');
    expect(await runsDrawn(path)).toBe(1);

    const box = (await sheet(page).boundingBox())!;
    await page.mouse.move(box.x + 200, box.y + 170);
    await page.mouse.down();
    await expect(ring(page)).toBeVisible();
    await page.mouse.move(box.x + 200, box.y + 230, { steps: 6 });
    // The stroke is shown in two parts, and is still one stroke in the lesson.
    await expect.poll(() => runsDrawn(path)).toBe(2);
    await expect(ink(page)).toHaveCount(1);
    expect(await rowsIn(page, 'Upper')).toEqual(['Ink']);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Draw/);
    // The ring is where the eraser is.
    const round = (await ring(page).boundingBox())!;
    expect(round.x + round.width / 2).toBeCloseTo(box.x + 200, 0);
    expect(round.y + round.height / 2).toBeCloseTo(box.y + 230, 0);

    await page.mouse.up();
    await expect(ring(page)).toHaveCount(0);
    await expect(ink(page)).toHaveCount(2);
    for (const index of [0, 1]) expect(await runsDrawn(ink(page).nth(index).locator('path'))).toBe(1);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Erase/);
  });

  test('goes on showing what is left when the page is drawn again in the middle of a rub, and the rub is still made when it lifts', async ({ page }) => {
    await page.keyboard.press('b');
    await stroke(page, [100, 200], [300, 200]);
    await page.keyboard.press('e');
    const path = ink(page).locator('path');

    const box = (await sheet(page).boundingBox())!;
    await page.mouse.move(box.x + 200, box.y + 170);
    await page.mouse.down();
    await page.mouse.move(box.x + 200, box.y + 230, { steps: 6 });
    await expect.poll(() => runsDrawn(path)).toBe(2);

    // The lesson is saved with the eraser still down. When the save finishes the page is drawn again, from a lesson that still has the stroke whole.
    await page.keyboard.press('Meta+s');
    await expect(page.locator('header .state')).toHaveCount(0);
    await expect.poll(() => runsDrawn(ink(page).locator('path'))).toBe(2);
    await expect(ink(page)).toHaveCount(1);
    await expect(ring(page)).toBeVisible();

    await page.mouse.up();
    await expect(ink(page)).toHaveCount(2);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Erase/);
  });

  test('a whole rub, however many strokes it crosses and however often, is one step to undo', async ({ page }) => {
    await page.keyboard.press('b');
    await stroke(page, [100, 200], [300, 200]);
    await stroke(page, [100, 260], [300, 260]);
    await page.keyboard.press('e');
    // Down across both, along, and back up across both.
    await stroke(page, [150, 170], [150, 290], [250, 290], [250, 170]);
    await expect(ink(page)).toHaveCount(6);

    await undoButton(page).click();
    await expect(ink(page)).toHaveCount(2);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Draw/);
  });

  test('Esc part-way leaves every stroke as it was', async ({ page }) => {
    await page.keyboard.press('b');
    await stroke(page, [100, 200], [300, 200]);
    await page.keyboard.press('e');
    const path = ink(page).locator('path');
    const whole = await path.getAttribute('d');

    const box = (await sheet(page).boundingBox())!;
    await page.mouse.move(box.x + 200, box.y + 170);
    await page.mouse.down();
    await page.mouse.move(box.x + 200, box.y + 230, { steps: 6 });
    await expect.poll(() => runsDrawn(path)).toBe(2);
    await page.keyboard.press('Escape');
    await expect(ring(page)).toHaveCount(0);
    expect(await path.getAttribute('d')).toBe(whole);
    await page.mouse.up();

    await expect(ink(page)).toHaveCount(1);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Draw/);
  });

  test('takes a stroke whole when it is run the length of it, and a dot it is pressed on', async ({ page }) => {
    await page.keyboard.press('b');
    await stroke(page, [100, 200], [300, 200]);
    await clickPage(page, 200, 300);
    await expect(ink(page)).toHaveCount(2);
    await page.keyboard.press('e');
    await stroke(page, [90, 200], [310, 200]);
    await expect(ink(page)).toHaveCount(1);
    await clickPage(page, 202, 300);
    await expect(ink(page)).toHaveCount(0);
  });

  test('comes in three sizes, chosen beside the tools while teaching and in the controls while preparing', async ({ page }) => {
    await page.keyboard.press('b');
    await stroke(page, [100, 200], [300, 200]);
    await page.keyboard.press('e');
    const sizes = page.getByRole('region', { name: 'Eraser' }).getByRole('group', { name: 'Eraser size' });
    await expect(sizes.getByRole('button')).toHaveText(['', '', '']);
    await expect(swatch(page, 'Eraser size', 'Medium')).toHaveAttribute('aria-pressed', 'true');

    /** How wide a gap the eraser leaves in the stroke when it is pressed on the middle of it, in screen pixels, and how wide its ring is. The gap is undone again. */
    const pressed = async (): Promise<{ gap: number; ring: number }> => {
      const box = (await sheet(page).boundingBox())!;
      await page.mouse.move(box.x + 200, box.y + 200);
      await page.mouse.down();
      const round = (await ring(page).boundingBox())!.width;
      await page.mouse.up();
      await expect(ink(page)).toHaveCount(2);
      const [left, right] = (await Promise.all([0, 1].map((index) => placeOf(page, ink(page).nth(index).locator('path'))))).sort((a, b) => a.left - b.left);
      await undoButton(page).click();
      await expect(ink(page)).toHaveCount(1);
      return { gap: right!.left - left!.right, ring: round };
    };
    const medium = await pressed();
    await swatch(page, 'Eraser size', 'Small').click();
    await expect(swatch(page, 'Eraser size', 'Small')).toHaveAttribute('aria-pressed', 'true');
    await expect(swatch(page, 'Eraser size', 'Medium')).toHaveAttribute('aria-pressed', 'false');
    const small = await pressed();
    await swatch(page, 'Eraser size', 'Large').click();
    const large = await pressed();
    // Small reaches 4 points, Medium 10 and Large 24, and the ring is as wide as the eraser reaches both ways.
    expect(medium.ring / small.ring).toBeCloseTo(10 / 4, 1);
    expect(large.ring / small.ring).toBeCloseTo(24 / 4, 1);
    // The gap is the ring's width less the round ends of the ink either side, which reach back to its edge.
    expect(small.gap).toBeGreaterThan(small.ring - 2);
    expect(small.gap).toBeLessThan(small.ring + 2);
    expect(large.gap).toBeGreaterThan(large.ring - 2);
    expect(large.gap).toBeLessThan(large.ring + 2);

    // While teaching there is no panel: the sizes are under the tools, and the one chosen is still chosen.
    await teach(page);
    const strip = page.locator('.strip').getByRole('group', { name: 'Eraser size' });
    await expect(strip.getByRole('button', { name: 'Large' })).toHaveAttribute('aria-pressed', 'true');
    await strip.getByRole('button', { name: 'Small' }).click();
    await prep(page);
    await expect(swatch(page, 'Eraser size', 'Small')).toHaveAttribute('aria-pressed', 'true');
  });

  test('is the size it was left at when the app is next opened', async ({ page }) => {
    await page.keyboard.press('e');
    await swatch(page, 'Eraser size', 'Large').click();
    await page.reload();
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press('e');
    await expect(swatch(page, 'Eraser size', 'Large')).toHaveAttribute('aria-pressed', 'true');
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
    const permanent = ink(page).locator('path');
    const whole = await permanent.getAttribute('d');
    const over = (await permanent.boundingBox())!;
    const temporary = (await classInk(page).boundingBox())!;
    const x = over.x + over.width / 2 - origin.x;
    await stroke(page, [x, over.y - origin.y - 40], [x, temporary.y - origin.y + 40]);

    await expect(classInk(page)).toHaveCount(2);
    await expect(ink(page)).toHaveCount(1);
    expect(await permanent.getAttribute('d')).toBe(whole);
    // The parts of class ink are class ink: Clear takes them both.
    await page.keyboard.press('c');
    await expect(classInk(page)).toHaveCount(0);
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
    // Command is held so that the stroke is left as far as the pointer went, and is not pulled into line with the page.
    await drag(page, [200, 200], [260, 300], { command: true });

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
    await page.locator('input[type="file"][aria-label="PDF to start a new lesson from"]').setInputFiles({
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

test.describe('a press of the pen on the very top row of the page', () => {
  /**
   * A page that fits whole sits in the middle of the page area, so its top
   * can be part-way down a pixel. Chrome then gives a press on the pixel row
   * above it to the page, a hair above the page's top, where the line is
   * kept on the page as anywhere else off it.
   */
  for (const mode of ['prep', 'teach'] as const) {
    test(`draws, while ${mode === 'prep' ? 'preparing' : 'teaching'}, though the press is a hair above the page’s top`, async ({ page }) => {
      const lesson = { format: 'openpresent', formatVersion: 2, title: 'Wide', pages: [{ id: 'p1', size: [960, 540], background: null, objects: [] }] } as const;
      await openLessonFile(page, 'Wide', writeLessonFile({ lesson: structuredClone(lesson) as never, assets: new Map() }));
      if (mode === 'teach') await teach(page);

      // A window in which the page's top is in the upper half of a pixel, so that the middle of that pixel is on the page:
      // one of these sizes, whatever the page area's own width.
      let top = 0;
      const partWay = (): number => top - Math.floor(top);
      // Narrow enough that the page fits the page area by its width in either mode, with grey above and below it.
      // The width is changed as well as the height, since a height more moves the top by half a pixel exactly.
      for (let step = 0; step < 60 && (partWay() < 0.1 || partWay() > 0.45); step++) {
        await page.setViewportSize({ width: 1000 + step, height: 650 + (step % 2) });
        // The page is fitted to its new room a frame or two after the window changes size.
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        top = (await sheet(page).boundingBox())!.y;
      }
      expect(partWay(), 'the page’s top is part-way down a pixel').toBeGreaterThanOrEqual(0.1);
      expect(partWay(), 'the page’s top is part-way down a pixel').toBeLessThanOrEqual(0.45);
      const row = Math.floor(top);
      const left = (await sheet(page).boundingBox())!.x;
      const onPage = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('.op-page') !== null, [left + 200, row]);
      test.skip(!onPage, 'this browser gives the pixel row above a page whose top is part-way down it to the grey');

      await page.keyboard.press('b');
      await page.mouse.move(left + 200, row);
      await page.mouse.down();
      await page.mouse.move(left + 260, row + 40, { steps: 4 });
      await page.mouse.up();
      await expect(mode === 'prep' ? ink(page) : classInk(page)).toHaveCount(1);
    });
  }
});
