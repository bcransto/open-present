import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readLessonFile } from '../../src/format';
import type { ShapeObject, TextObject } from '../../src/format';
import { isPickedColour, labelRefused } from '../../src/model';
import { fakeDisk, readDiskFile, saveToDisk, setDisk, writeDiskFile } from './helpers/disk';
import { clickPage, drag, element, expectTool, placeOf, prep, shapes, sheet, teach, toolButton, undoButton } from './helpers/page';

const preview = (page: Page) => page.locator('.op-shape-preview');
const outlineOf = (shape: Locator) => shape.locator('.op-shape-outline');
const shapeControls = (page: Page) => page.getByRole('region', { name: 'Shape' });
const kindButton = (page: Page, name: 'Rectangle' | 'Ellipse' | 'Line') =>
  shapeControls(page).getByRole('button', { name });
const fill = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Fill' }).getByRole('button', { name, exact: true });
const outline = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Outline' }).getByRole('button', { name, exact: true });

/** Draws a shape with the Shape tool, and goes back to Select with the shape still selected. */
async function draw(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.keyboard.press('u');
  await drag(page, from, to);
  await page.keyboard.press('v');
  await expectTool(page, 'Select');
}

async function drawnAs(shape: Locator) {
  return outlineOf(shape).evaluate((element) => ({
    kind: element.tagName,
    fill: element.getAttribute('fill'),
    stroke: element.getAttribute('stroke'),
    strokeWidth: element.getAttribute('stroke-width'),
  }));
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
});

test.describe('the Shape tool', () => {
  test('U picks it, and it has a button', async ({ page }) => {
    await page.keyboard.press('u');
    await expectTool(page, 'Shape');
    await page.keyboard.press('v');
    await toolButton(page, 'Shape').click();
    await expectTool(page, 'Shape');
    await expect(shapeControls(page)).toBeVisible();
  });

  test('a drag draws a rectangle between its two ends, and leaves it selected with the Shape tool still in hand', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [100, 120], [260, 220]);

    await expect(shapes(page)).toHaveCount(1);
    await expect(preview(page)).toHaveCount(0);
    const place = await placeOf(page, shapes(page));
    expect(place.x).toBeCloseTo(100, 0);
    expect(place.y).toBeCloseTo(120, 0);
    expect(place.width).toBeCloseTo(160, 0);
    expect(place.height).toBeCloseTo(100, 0);
    expect(await drawnAs(shapes(page))).toEqual({ kind: 'rect', fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: '1.5' });

    await expect(shapes(page)).toContainClass('is-selected');
    await expectTool(page, 'Shape');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Add Shape/);
  });

  test('draws one after another, even from inside the last, and undo takes them back one at a time', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [100, 120], [260, 220]);
    const first = await placeOf(page, shapes(page));
    // From the middle of the first, which is selected: it is not moved.
    await drag(page, [180, 170], [330, 300]);
    await drag(page, [60, 350], [160, 420]);
    await expect(shapes(page)).toHaveCount(3);
    await expect(page.locator('.op-shape.is-selected')).toHaveCount(1);
    await expect(element(page, 'o3')).toContainClass('is-selected');
    expect(await placeOf(page, element(page, 'o1'))).toEqual(first);

    for (const left of [2, 1, 0]) {
      await page.keyboard.press('Meta+z');
      await expect(shapes(page)).toHaveCount(left);
      await expectTool(page, 'Shape');
    }
    await expect(undoButton(page)).toBeDisabled();
  });

  test('the handles of the shape just drawn resize it and turn it, and a drag from just beside one draws another', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [100, 120], [260, 220]);
    await drag(page, [260, 220], [300, 260]);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Resize/);
    const place = await placeOf(page, shapes(page));
    expect([place.right, place.bottom].map(Math.round)).toEqual([300, 260]);

    const turn = await placeOf(page, page.locator('.op-turn-handle'));
    await drag(page, [turn.x + turn.width / 2, turn.y + turn.height / 2], [400, 190]);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Turn/);
    await page.keyboard.press('Meta+z');
    await expect(shapes(page)).toHaveCount(1);
    await expectTool(page, 'Shape');

    // A handle is taken hold of within ten pixels of its middle.
    await drag(page, [314, 274], [360, 320]);
    await expect(shapes(page)).toHaveCount(2);
  });

  test('Esc, V and the Select button each go back to Select with the shape still selected, and it can then be moved', async ({ page }) => {
    const ways = [() => page.keyboard.press('Escape'), () => page.keyboard.press('v'), () => toolButton(page, 'Select').click()];
    for (const [index, back] of ways.entries()) {
      await page.keyboard.press('u');
      await drag(page, [100, 80 + index * 110], [200, 150 + index * 110]);
      await back();
      await expectTool(page, 'Select');
      await expect(element(page, `o${index + 1}`)).toContainClass('is-selected');
    }
    await drag(page, [150, 335], [260, 345]);
    await expect(shapes(page)).toHaveCount(3);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Move/);
    // Esc again, with Select in hand, lets go of it.
    await page.keyboard.press('Escape');
    await expect(page.locator('.is-selected')).toHaveCount(0);
  });

  test('a click without a drag lets go of the shape just drawn, and Esc part-way through a drag leaves it selected', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [100, 120], [260, 220]);
    await drag(page, [100, 300], [200, 400], { release: false });
    await expect(page.locator('.is-selected')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(shapes(page)).toHaveCount(1);
    await expect(shapes(page)).toContainClass('is-selected');
    await expectTool(page, 'Shape');

    await clickPage(page, 180, 170);
    await expect(shapes(page)).toHaveCount(1);
    await expect(shapes(page)).not.toContainClass('is-selected');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Add Shape/);
    await expectTool(page, 'Shape');
  });

  test('the shape shows while it is being drawn, and is the same once the drag ends', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [100, 120], [260, 220], { release: false });

    await expect(preview(page)).toHaveCount(1);
    await expect(shapes(page)).toHaveCount(0);
    const drawing = await placeOf(page, preview(page));

    await page.mouse.up();
    await expect(preview(page)).toHaveCount(0);
    const drawn = await placeOf(page, shapes(page));
    expect(drawn.x).toBeCloseTo(drawing.x, 0);
    expect(drawn.y).toBeCloseTo(drawing.y, 0);
    expect(drawn.width).toBeCloseTo(drawing.width, 0);
    expect(drawn.height).toBeCloseTo(drawing.height, 0);
  });

  test('a drag up and to the left draws the same rectangle', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [260, 220], [100, 120]);

    const place = await placeOf(page, shapes(page));
    expect(place.x).toBeCloseTo(100, 0);
    expect(place.y).toBeCloseTo(120, 0);
    expect(place.width).toBeCloseTo(160, 0);
    expect(place.height).toBeCloseTo(100, 0);
  });

  test('a click without a drag draws nothing', async ({ page }) => {
    await page.keyboard.press('u');
    await clickPage(page, 200, 200);

    await expect(shapes(page)).toHaveCount(0);
    await expect(preview(page)).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
    await expectTool(page, 'Shape');
  });

  test('the kind chosen in the panel is the kind drawn', async ({ page }) => {
    await page.keyboard.press('u');
    await kindButton(page, 'Ellipse').click();
    await drag(page, [100, 100], [220, 180]);
    expect((await drawnAs(shapes(page))).kind).toBe('ellipse');

    await page.keyboard.press('u');
    await expect(kindButton(page, 'Ellipse')).toHaveAttribute('aria-pressed', 'true');
    await kindButton(page, 'Line').click();
    await drag(page, [100, 300], [300, 360]);

    await expect(shapes(page)).toHaveCount(2);
    const line = shapes(page).filter({ has: page.locator('line.op-shape-outline') });
    expect(await drawnAs(line)).toMatchObject({ kind: 'line', fill: 'none', stroke: '#0b6e8f' });
  });

  test('a kind chosen with the Shape tool still in hand is for the next shape, and leaves the one just drawn as it is', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [100, 100], [220, 180]);
    await kindButton(page, 'Ellipse').click();
    await expect(kindButton(page, 'Ellipse')).toHaveAttribute('aria-pressed', 'true');
    expect((await drawnAs(element(page, 'o1'))).kind).toBe('rect');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Add Shape/);
    await drag(page, [100, 300], [220, 380]);
    expect((await drawnAs(element(page, 'o2'))).kind).toBe('ellipse');
    expect((await drawnAs(element(page, 'o1'))).kind).toBe('rect');

    // Its colours are another matter: they are for the shape just drawn, and for the next.
    await outline(page, 'Red').click();
    await drag(page, [300, 300], [400, 380]);
    expect((await Promise.all(['o1', 'o2', 'o3'].map((id) => drawnAs(element(page, id))))).map(({ stroke }) => stroke)).toEqual(['#0b6e8f', '#c0392b', '#c0392b']);
  });

  test('a line runs from where the drag starts to where it ends, even up and to the left', async ({ page }) => {
    await page.keyboard.press('u');
    await kindButton(page, 'Line').click();
    await drag(page, [300, 260], [120, 140]);

    const ends = await outlineOf(shapes(page)).evaluate((line) => {
      const scale = document.querySelector<HTMLElement>('.op-surface')!.getBoundingClientRect().width /
        document.querySelector<HTMLElement>('.op-surface')!.offsetWidth;
      const sheetBox = document.querySelector('.op-page')!.getBoundingClientRect();
      const origin = line.closest('.op-shape')!.getBoundingClientRect();
      const at = (x: string, y: string) => [
        Math.round(origin.left - sheetBox.left + Number(line.getAttribute(x)) * scale),
        Math.round(origin.top - sheetBox.top + Number(line.getAttribute(y)) * scale),
      ];
      return { start: at('x1', 'y1'), end: at('x2', 'y2') };
    });
    expect(ends).toEqual({ start: [300, 260], end: [120, 140] });
  });

  test('holding Shift draws a square', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [100, 100], [260, 150], { shift: true });

    const place = await placeOf(page, shapes(page));
    expect(place.width).toBeCloseTo(160, 0);
    expect(place.height).toBeCloseTo(160, 0);
  });

  test('a shape that is started on the page can be drawn out past its edge', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [100, 100], [-80, -60]);

    const place = await placeOf(page, shapes(page));
    expect(place.x).toBeCloseTo(-80, 0);
    expect(place.y).toBeCloseTo(-60, 0);
    expect(place.width).toBeCloseTo(180, 0);
    expect(place.height).toBeCloseTo(160, 0);
  });

  test('a press on the grey round the page draws nothing', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [-10, 100], [200, 300]);
    await expect(shapes(page)).toHaveCount(0);
    await expectTool(page, 'Shape');
  });

  test('while teaching, a shape cannot be drawn past the edge of the page', async ({ page }) => {
    await teach(page);
    await page.keyboard.press('u');
    await drag(page, [100, 100], [-80, -60]);

    const place = await placeOf(page, shapes(page));
    expect(place.x).toBeCloseTo(0, 0);
    expect(place.y).toBeCloseTo(0, 0);
    expect(place.width).toBeCloseTo(100, 0);
    expect(place.height).toBeCloseTo(100, 0);
  });
});

test.describe('a drawn shape', () => {
  test.beforeEach(async ({ page }) => {
    await draw(page, [100, 120], [260, 220]);
  });

  test('can be moved with the Select tool, and the move undone', async ({ page }) => {
    const before = await placeOf(page, shapes(page));
    await drag(page, [150, 160], [270, 240]);

    const after = await placeOf(page, shapes(page));
    expect(after.x - before.x).toBeCloseTo(120, 0);
    expect(after.y - before.y).toBeCloseTo(80, 0);
    expect(after.width).toBeCloseTo(before.width, 0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Move/);

    await page.keyboard.press('Meta+z');
    const undone = await placeOf(page, shapes(page));
    expect(undone.x).toBeCloseTo(before.x, 0);
    expect(undone.y).toBeCloseTo(before.y, 0);
  });

  test('can be restyled: fill, outline, width and kind', async ({ page }) => {
    await fill(page, 'Pale yellow').click();
    await outline(page, 'Red').click();
    await page.getByLabel('Width', { exact: true }).fill('4');
    await page.getByLabel('Width', { exact: true }).press('Enter');
    expect(await drawnAs(shapes(page))).toEqual({ kind: 'rect', fill: '#fdf0c4', stroke: '#c0392b', strokeWidth: '4' });

    await kindButton(page, 'Ellipse').click();
    expect(await drawnAs(shapes(page))).toEqual({ kind: 'ellipse', fill: '#fdf0c4', stroke: '#c0392b', strokeWidth: '4' });

    await fill(page, 'None').click();
    expect((await drawnAs(shapes(page))).fill).toBe('none');
    await expect(fill(page, 'None')).toHaveAttribute('aria-pressed', 'true');

    // Each change is its own step.
    for (let step = 0; step < 5; step++) await undoButton(page).click();
    expect(await drawnAs(shapes(page))).toEqual({ kind: 'rect', fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: '1.5' });
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Add Shape/);
  });

  test('has an outline from 0 to 40 points wide, in halves of a point, whatever is typed', async ({ page }) => {
    const width = page.getByLabel('Width', { exact: true });
    for (const [typed, comes] of [['99', '40'], ['1.3', '1.5'], ['2.2', '2'], ['-3', '0']] as const) {
      await width.fill(typed);
      await width.press('Enter');
      await expect(width).toHaveValue(comes);
      expect((await drawnAs(shapes(page))).strokeWidth).toBe(comes);
    }
    // Nothing typed changes nothing.
    await width.fill('');
    await width.press('Enter');
    await expect(width).toHaveValue('0');
  });

  test('takes Another colour as # and six hex digits in small letters, which is all a colour control gives', async ({ page }) => {
    // Chrome's colour window cannot be driven from a test. Its field is handed a colour in capitals, as nothing
    // but a script can hand it one, and tells the app it changed, as the window does when a colour is chosen.
    const another = async (group: string): Promise<void> => {
      await page.getByRole('group', { name: group, exact: true }).getByLabel('Another color').evaluate((field: HTMLInputElement) => {
        field.value = '#AB12CD';
        field.dispatchEvent(new Event('change', { bubbles: true }));
      });
    };
    for (const group of ['Fill', 'Outline']) await another(group);
    // And the colour of text, which the same rule is for: a box is typed, and is left selected.
    await page.keyboard.press('t');
    await clickPage(page, 300, 500);
    await page.keyboard.type('Joules');
    await page.keyboard.press('Escape');
    await another('Color');
    await saveToDisk(page);
    const [shape, text] = readLessonFile((await readDiskFile(page, 'Untitled Lesson.op'))!).lesson.pages[0]!.objects as [ShapeObject, TextObject];
    expect([shape.fill, shape.stroke, text.color]).toEqual(['#ab12cd', '#ab12cd', '#ab12cd']);
    expect([shape.fill, shape.stroke, text.color].every(isPickedColour)).toBe(true);
  });

  test('can be deleted, and brought back', async ({ page }) => {
    await page.keyboard.press('Delete');
    await expect(shapes(page)).toHaveCount(0);
    await expect(shapeControls(page)).toHaveCount(0);

    await page.keyboard.press('Meta+z');
    await expect(shapes(page)).toHaveCount(1);
  });

  test('can be given a label, which sits in its middle', async ({ page }) => {
    await page.getByLabel('Label').fill('Reveal');
    await page.getByLabel('Label').press('Enter');

    const label = shapes(page).locator('.op-shape-label');
    await expect(label).toHaveText('Reveal');
    const shapeBox = (await shapes(page).boundingBox())!;
    const words = await label.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const box = range.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    });
    // Within three pixels: letters do not sit exactly in the middle of their
    // line, and by how much depends on the font.
    expect(Math.abs(words.x - (shapeBox.x + shapeBox.width / 2))).toBeLessThan(3);
    expect(Math.abs(words.y - (shapeBox.y + shapeBox.height / 2))).toBeLessThan(3);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Change Label/);

    await page.getByLabel('Label').fill('');
    await page.getByLabel('Label').press('Enter');
    await expect(label).toHaveText('');
  });

  test('has a label on one line, whatever is put in the label field', async ({ page }) => {
    // Typing cannot put a line break in the field. A script hands it one, as a paste of two lines would.
    await page.getByLabel('Label').evaluate((field: HTMLInputElement) => {
      field.value = 'Tap\nme\r\nnow';
      field.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await saveToDisk(page);
    const [shape] = readLessonFile((await readDiskFile(page, 'Untitled Lesson.op'))!).lesson.pages[0]!.objects as ShapeObject[];
    expect(shape!.label).toBe('Tapmenow');
    expect(labelRefused(shape!.label!)).toBeNull();
  });

  test('has a label that can be read on a dark fill', async ({ page }) => {
    await page.getByLabel('Label').fill('Reveal');
    await page.getByLabel('Label').press('Enter');
    const label = shapes(page).locator('.op-shape-label');
    await expect(label).toHaveCSS('color', 'rgb(28, 37, 48)');

    await fill(page, 'Ink').click();
    await expect(label).toHaveCSS('color', 'rgb(255, 255, 255)');
  });

  test('is picked up by a click inside it even with no fill, but not by its empty corners as an ellipse', async ({ page }) => {
    await fill(page, 'None').click();
    await kindButton(page, 'Ellipse').click();
    await clickPage(page, 400, 400);
    await expect(shapes(page)).not.toContainClass('is-selected');

    // Just inside the corner of its bounding box, which the ellipse does not reach.
    // Tried while it is not selected: once it is, its corner handle is there.
    await clickPage(page, 104, 123);
    await expect(shapes(page)).not.toContainClass('is-selected');

    // The middle of the ellipse.
    await clickPage(page, 180, 170);
    await expect(shapes(page)).toContainClass('is-selected');
  });

  test('with no fill, no outline and no label, shows a faint guide so it can still be found', async ({ page }) => {
    await fill(page, 'None').click();
    await outline(page, 'None').click();
    await clickPage(page, 400, 400);

    await expect(shapes(page)).toContainClass('is-invisible');
    await expect(shapes(page)).toHaveCSS('outline-style', 'dashed');

    await clickPage(page, 180, 170);
    await expect(shapes(page)).toContainClass('is-selected');
  });

  test('with nothing to see, shows its faint guide only while preparing, never to the class', async ({ page }) => {
    await fill(page, 'None').click();
    await outline(page, 'None').click();
    await clickPage(page, 400, 400);
    await expect(shapes(page)).toHaveCSS('outline-style', 'dashed');

    // A tap target laid over part of the page must not show the class where it is.
    await teach(page);
    await expect(shapes(page)).toHaveCSS('outline-style', 'none');

    await prep(page);
    await expect(shapes(page)).toHaveCSS('outline-style', 'dashed');
  });

  test('sits under a shape drawn later', async ({ page }) => {
    await fill(page, 'Ink').click();
    await draw(page, [180, 160], [340, 280]);
    await fill(page, 'Pale yellow').click();
    await expect(shapes(page)).toHaveCount(2);

    // Where the two overlap, a click picks the later one.
    await clickPage(page, 400, 400);
    await clickPage(page, 220, 190);
    const selected = page.locator('.op-shape.is-selected');
    await expect(selected).toHaveCount(1);
    expect((await drawnAs(selected)).fill).toBe('#fdf0c4');
  });

  test('is left alone when the Shape tool is picked again and its controls are changed', async ({ page }) => {
    await page.keyboard.press('u');
    await expect(page.locator('.is-selected')).toHaveCount(0);
    await kindButton(page, 'Line').click();
    await outline(page, 'Red').click();

    expect(await drawnAs(shapes(page))).toEqual({ kind: 'rect', fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: '1.5' });
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Add Shape/);
  });

  test('keeps its look for the next shape drawn', async ({ page }) => {
    await outline(page, 'Purple').click();

    await draw(page, [300, 300], [380, 360]);
    await expect(shapes(page)).toHaveCount(2);
    expect(await drawnAs(page.locator('.op-shape.is-selected'))).toMatchObject({ stroke: '#6b3fa0' });
  });
});

test.describe('a field of the controls that is being typed in', () => {
  const width = (page: Page) => page.getByLabel('Width', { exact: true });

  test('is applied to the shape it was typed for by a press on the page, which then draws the next as ever', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [100, 120], [260, 220]);
    await page.getByLabel('Label').click();
    await page.keyboard.type('First');
    await drag(page, [100, 300], [260, 400]);
    await expect(shapes(page)).toHaveCount(2);
    await expect(element(page, 'o1').locator('.op-shape-label')).toHaveText('First');
    await expect(element(page, 'o2').locator('.op-shape-label')).toHaveText('');

    // A width is for the shape it was typed for and for those drawn after, as it is when entered.
    await width(page).fill('9');
    await drag(page, [300, 300], [400, 400]);
    await expect(shapes(page)).toHaveCount(3);
    expect((await Promise.all(['o1', 'o2', 'o3'].map((id) => drawnAs(element(page, id))))).map(({ strokeWidth }) => strokeWidth)).toEqual(['1.5', '9', '9']);
    await expect(width(page)).toHaveValue('9');

    // The keyboard is the page's again.
    await page.keyboard.press('v');
    await expectTool(page, 'Select');
    for (const left of [2, 2, 1, 1, 0]) {
      await page.keyboard.press('Meta+z');
      await expect(shapes(page)).toHaveCount(left);
    }
    await expect(undoButton(page)).toBeDisabled();
  });

  test('is applied before a press with the Select tool drags the shape, or lets go of it', async ({ page }) => {
    await draw(page, [100, 120], [260, 220]);
    await page.getByLabel('Label').fill('Moved');
    await drag(page, [180, 170], [280, 300], { command: true });
    await expect(shapes(page).locator('.op-shape-label')).toHaveText('Moved');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Move/);

    await width(page).fill('7');
    await clickPage(page, 450, 450);
    await expect(page.locator('.is-selected')).toHaveCount(0);
    expect((await drawnAs(shapes(page))).strokeWidth).toBe('7');
    await page.keyboard.press('u');
    await expectTool(page, 'Shape');
  });
});

test.describe('a line', () => {
  test('can be picked up a few pixels off its stroke, and has no fill or label controls', async ({ page }) => {
    await page.keyboard.press('u');
    await kindButton(page, 'Line').click();
    await drag(page, [100, 200], [300, 200]);
    await page.keyboard.press('v');
    await expect(shapeControls(page).getByRole('group', { name: 'Fill' })).toHaveCount(0);
    await expect(page.getByLabel('Label')).toHaveCount(0);

    await clickPage(page, 400, 400);
    await expect(shapes(page)).not.toContainClass('is-selected');

    await clickPage(page, 200, 205);
    await expect(shapes(page)).toContainClass('is-selected');

    await clickPage(page, 200, 230);
    await expect(shapes(page)).not.toContainClass('is-selected');
  });

  test('leaves Fill there for the next shape if that has one, and a fill chosen then changes nothing of the line', async ({ page }) => {
    const fills = page.getByRole('group', { name: 'Fill' });
    await page.keyboard.press('u');
    await kindButton(page, 'Line').click();
    await expect(fills).toHaveCount(0);
    await drag(page, [100, 200], [300, 260]);
    await expect(fills).toHaveCount(0);

    await kindButton(page, 'Rectangle').click();
    await expect(page.getByLabel('Label')).toHaveCount(0);
    await fill(page, 'Pale yellow').click();
    await expect(fill(page, 'Pale yellow')).toHaveAttribute('aria-pressed', 'true');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Add Shape/);
    await drag(page, [100, 300], [200, 380]);
    expect((await drawnAs(element(page, 'o2'))).fill).toBe('#fdf0c4');

    // The other way about, Fill is the rectangle's, though the next is a line.
    await kindButton(page, 'Line').click();
    await fill(page, 'None').click();
    expect((await drawnAs(element(page, 'o2'))).fill).toBe('none');

    // With Select it is only for what is selected, and a line has none.
    await drag(page, [300, 300], [400, 380]);
    await kindButton(page, 'Rectangle').click();
    await expect(fills).toHaveCount(1);
    await page.keyboard.press('v');
    await expect(fills).toHaveCount(0);

    // Beside a rectangle it is the rectangle's, though the line comes first.
    await page.keyboard.press('Meta+a');
    await fill(page, 'Pale yellow').click();
    expect((await drawnAs(element(page, 'o2'))).fill).toBe('#fdf0c4');
  });

  test('can be dragged like any other shape', async ({ page }) => {
    await page.keyboard.press('u');
    await kindButton(page, 'Line').click();
    await drag(page, [100, 200], [300, 260]);
    await page.keyboard.press('v');
    const before = await placeOf(page, shapes(page));

    await drag(page, [200, 230], [260, 330], { command: true });

    const after = await placeOf(page, shapes(page));
    expect(after.x - before.x).toBeCloseTo(60, 0);
    expect(after.y - before.y).toBeCloseTo(100, 0);
  });
});

test.describe('shapes and files', () => {
  test('a saved lesson holds its shapes, and they come back when it is opened', async ({ page }) => {
    await draw(page, [100, 120], [260, 220]);
    await page.getByLabel('Label').fill('Reveal');
    await page.getByLabel('Label').press('Enter');
    await page.keyboard.press('u');
    await kindButton(page, 'Line').click();
    await drag(page, [300, 400], [120, 340]);
    const before = await Promise.all([placeOf(page, shapes(page).nth(0)), placeOf(page, shapes(page).nth(1))]);

    await setDisk(page, { saveAs: 'Shapes.op' });
    await page.keyboard.press('Meta+s');
    await expect(page.locator('header .state')).toHaveCount(0);

    const saved = readLessonFile((await readDiskFile(page, 'Shapes.op'))!);
    expect(saved.lesson.pages[0]!.objects).toMatchObject([
      { type: 'shape', shape: 'rect', layer: 'middle', z: 0, fill: '#d6ecf3', stroke: '#0b6e8f', label: 'Reveal' },
      { type: 'shape', shape: 'line', layer: 'middle', z: 1 },
    ]);
    const line = saved.lesson.pages[0]!.objects[1] as { width: number; height: number };
    expect(line.width).toBeLessThan(0);
    expect(line.height).toBeLessThan(0);

    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: 'New Lesson' }).click();
    await expect(shapes(page)).toHaveCount(0);
    await setDisk(page, { open: 'Shapes.op' });
    await page.keyboard.press('Meta+o');

    await expect(shapes(page)).toHaveCount(2);
    await expect(shapes(page).locator('.op-shape-label').first()).toHaveText('Reveal');
    const after = await Promise.all([placeOf(page, shapes(page).nth(0)), placeOf(page, shapes(page).nth(1))]);
    for (const [index, place] of after.entries()) {
      expect(place.x).toBeCloseTo(before[index]!.x, 0);
      expect(place.y).toBeCloseTo(before[index]!.y, 0);
      expect(place.width).toBeCloseTo(before[index]!.width, 0);
      expect(place.height).toBeCloseTo(before[index]!.height, 0);
    }
  });

  test('the version 1 fixture shows its Reveal button', async ({ page }) => {
    const fixture = fileURLToPath(new URL('../fixtures/v1/energy-transfer.op', import.meta.url));
    await writeDiskFile(page, 'energy-transfer.op', new Uint8Array(readFileSync(fixture)));
    await setDisk(page, { open: 'energy-transfer.op' });
    await page.keyboard.press('Meta+o');

    await expect(shapes(page)).toHaveCount(1);
    await expect(shapes(page).locator('.op-shape-label')).toHaveText('Reveal');
    expect(await drawnAs(shapes(page))).toEqual({ kind: 'rect', fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: '1' });
    // The fixture's button is 90 by 28 points, at (72, 100).
    const scale = (await sheet(page).boundingBox())!.width / 612;
    const place = await placeOf(page, shapes(page));
    expect(place.x).toBeCloseTo(72 * scale, 0);
    expect(place.y).toBeCloseTo(100 * scale, 0);
    expect(place.width).toBeCloseTo(90 * scale, 0);
    expect(place.height).toBeCloseTo(28 * scale, 0);
  });
});
