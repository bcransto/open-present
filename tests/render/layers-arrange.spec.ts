import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { buildPdf } from '../helpers/minimal-pdf';
import { addText, arrange, clickPage, drag, dragRow, fitToText, layers, placeOf, rowsIn, selectRows, sheet, undoButton, wordsOf, whenTapped } from './helpers/page';

const group = (page: Page, name: 'Class' | 'Upper' | 'Middle' | 'Base') => layers(page).getByRole('region', { name: `${name} layer` });
/** A row in the layers panel, found by the object's name. */
const row = (page: Page, name: string) => layers(page).locator('.row').filter({ has: page.locator('.name', { hasText: name }) });
const rowButton = (page: Page, name: string) => row(page, name).locator('.pick');
const field = (page: Page, name: 'X' | 'Y' | 'W' | 'H') => arrange(page).getByLabel(name, { exact: true });
const shapeNamed = (page: Page, label: string) =>
  page.locator('.op-shape').filter({ has: page.locator('.op-shape-label', { hasText: label }) });
const boxNamed = (page: Page, text: string) => page.locator('.op-text').filter({ hasText: text });

async function sheetBox(page: Page) {
  return (await sheet(page).boundingBox())!;
}

/** Draws a filled rectangle with a label, which is also its name in the layers panel, and goes back to Select with it selected. */
async function addShape(page: Page, label: string, from: [number, number], to: [number, number]): Promise<void> {
  await page.keyboard.press('u');
  await drag(page, from, to);
  await page.keyboard.press('v');
  await page.getByLabel('Label').fill(label);
  await page.getByLabel('Label').press('Enter');
  await expect(shapeNamed(page, label)).toHaveCount(1);
}

/** The label of the shape drawn on top at a point on the page. */
async function topShapeAt(page: Page, x: number, y: number): Promise<string | null> {
  const origin = await sheetBox(page);
  return page.evaluate(
    ([clientX, clientY]) =>
      document.elementFromPoint(clientX!, clientY!)?.closest('.op-shape')?.querySelector('.op-shape-label')?.textContent ?? null,
    [origin.x + x, origin.y + y],
  );
}

/** Three overlapping rectangles, drawn in the order A, B, C, so C is on top. They all cover the point (200, 200). */
async function threeShapes(page: Page): Promise<void> {
  await addShape(page, 'A', [100, 120], [260, 260]);
  await addShape(page, 'B', [150, 150], [320, 300]);
  await addShape(page, 'C', [180, 180], [380, 240]);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
});

test('each kind of object has its own small picture beside its name, in both panels', async ({ page }) => {
  await addShape(page, 'Button', [100, 120], [220, 170]);
  await addText(page, 100, 240, 'Words');
  await page.keyboard.press('b');
  await drag(page, [100, 330], [260, 350]);
  await page.keyboard.press('v');

  /** What is drawn inside an icon: the element, and enough of it to tell one mark from another. */
  const markIn = (icon: Locator) =>
    icon.evaluate((svg) => {
      const mark = svg.firstElementChild!;
      const isSvg = mark.namespaceURI === 'http://www.w3.org/2000/svg';
      return `${isSvg ? '' : 'not svg: '}${mark.tagName} ${mark.getAttribute('d') ?? mark.getAttribute('width')}`;
    });
  const marks = { Words: 'path M5 6.5V5h10v1.5M10 5v10M8 15h4', Button: 'rect 12', Ink: 'path M3 13c2-6 4 4 6-2s3 3 4-1 2 1 4-2' };

  for (const [name, mark] of Object.entries(marks)) {
    expect(await markIn(rowButton(page, name).locator('svg').first()), `${name} in the layers panel`).toBe(mark);
  }

  // The same pictures stand beside the things a button can show or hide.
  await rowButton(page, 'Button').click();
  await whenTapped(page, 'Show or hide objects');
  const targets = page.getByRole('region', { name: 'Action' }).getByRole('list');
  for (const name of ['Words', 'Ink'] as const) {
    const icon = targets.locator('label').filter({ hasText: name }).locator('svg');
    expect(await markIn(icon), `${name} in the action list`).toBe(marks[name]);
  }
});

test.describe('the layers panel', () => {
  test('starts with four empty layers above the background, the class layer on top', async ({ page }) => {
    for (const name of ['Class', 'Upper', 'Middle', 'Base'] as const) {
      await expect(group(page, name)).toContainText('Nothing here');
    }
    await expect(layers(page).getByRole('button', { name: 'Clear' })).toHaveCount(0);
    await expect(layers(page).locator('.fixed-row')).toHaveCount(1);
    await expect(layers(page).locator('.fixed-row').last()).toContainText('Background');
    await expect(layers(page).locator('.fixed-row').last()).toContainText('Blank');
  });

  test('lists the page’s objects under their layer, the top one first', async ({ page }) => {
    await threeShapes(page);
    await addText(page, 120, 420, 'Kinetic energy\nsecond line');

    expect(await rowsIn(page, 'Middle')).toEqual(['Kinetic energy', 'C', 'B', 'A']);
    expect(await rowsIn(page, 'Upper')).toEqual([]);
    expect(await rowsIn(page, 'Base')).toEqual([]);
  });

  test('names a shape with no label by its kind', async ({ page }) => {
    await page.keyboard.press('u');
    await drag(page, [100, 100], [200, 160]);
    expect(await rowsIn(page, 'Middle')).toEqual(['Rectangle']);
  });

  test('shows the PDF page behind the page in view', async ({ page }) => {
    await page.locator('input[type="file"][aria-label="PDF to start a new lesson from"]').setInputFiles({
      name: 'Notes.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(buildPdf([{ width: 612, height: 792 }, { width: 612, height: 792 }])),
    });
    await expect(layers(page).locator('.fixed-row').last()).toContainText('PDF page 1');
    await page.keyboard.press('ArrowRight');
    await expect(layers(page).locator('.fixed-row').last()).toContainText('PDF page 2');
  });

  test('a click on a row selects the object on the page, and the other way round', async ({ page }) => {
    await threeShapes(page);

    await rowButton(page, 'A').click();
    await expect(shapeNamed(page, 'A')).toContainClass('is-selected');
    await expect(shapeNamed(page, 'C')).not.toContainClass('is-selected');
    await expect(rowButton(page, 'A')).toHaveAttribute('aria-pressed', 'true');

    await clickPage(page, 360, 200);
    await expect(rowButton(page, 'C')).toHaveAttribute('aria-pressed', 'true');
    await expect(rowButton(page, 'A')).toHaveAttribute('aria-pressed', 'false');
  });

  test('Command and a click on a row adds it to the selection, or takes it out', async ({ page }) => {
    await threeShapes(page);
    await selectRows(page, 'A', 'C');
    await expect(page.locator('.op-shape.is-selected')).toHaveCount(2);
    await expect(shapeNamed(page, 'B')).not.toContainClass('is-selected');

    await rowButton(page, 'A').click({ modifiers: ['Meta'] });
    await expect(page.locator('.op-shape.is-selected')).toHaveCount(1);
    await expect(shapeNamed(page, 'C')).toContainClass('is-selected');
  });

  test('Shift and a click on a row keeps all of a selection that was not chosen by its rows: a group clicked on the page, a box, Select All', async ({ page }) => {
    // Five in a line across the page. Top first, their rows are T, S, R, Q, P.
    for (const [index, label] of ['P', 'Q', 'R', 'S', 'T'].entries()) await addShape(page, label, [60 + index * 80, 100], [120 + index * 80, 160]);
    const selectedRows = () => layers(page).locator('.row.selected .name').allTextContents();
    await selectRows(page, 'Q', 'R', 'S');
    await page.keyboard.press('Meta+g');

    // A click on S on the page selects its whole group. The range runs from the far end of it, whichever way.
    await clickPage(page, 20, 300);
    await clickPage(page, 330, 130);
    expect(await selectedRows()).toEqual(['S', 'R', 'Q']);
    await rowButton(page, 'P').click({ modifiers: ['Shift'] });
    expect(await selectedRows()).toEqual(['S', 'R', 'Q', 'P']);
    await clickPage(page, 20, 300);
    await clickPage(page, 170, 130);
    await rowButton(page, 'T').click({ modifiers: ['Shift'] });
    expect(await selectedRows()).toEqual(['T', 'S', 'R', 'Q']);
    // And the next range runs from that same end.
    await rowButton(page, 'P').click({ modifiers: ['Shift'] });
    expect(await selectedRows()).toEqual(['Q', 'P']);

    // A box round Q and R, once they are in no group.
    await selectRows(page, 'Q', 'R', 'S');
    await page.keyboard.press('Shift+Meta+g');
    await clickPage(page, 20, 300);
    await drag(page, [130, 80], [290, 180]);
    expect(await selectedRows()).toEqual(['R', 'Q']);
    await rowButton(page, 'T').click({ modifiers: ['Shift'] });
    expect(await selectedRows()).toEqual(['T', 'S', 'R', 'Q']);

    // Select All, and a click among them: from the end that is furthest, and the lower of two as far.
    await page.keyboard.press('Meta+a');
    await rowButton(page, 'S').click({ modifiers: ['Shift'] });
    expect(await selectedRows()).toEqual(['S', 'R', 'Q', 'P']);
    await page.keyboard.press('Meta+a');
    await rowButton(page, 'R').click({ modifiers: ['Shift'] });
    expect(await selectedRows()).toEqual(['R', 'Q', 'P']);
  });

  test('Shift and a click on a row selects every row from the one the selection was chosen by to it, through the layers between', async ({ page }) => {
    await threeShapes(page);
    await addText(page, 120, 420, 'Words');
    // Ink is on Upper, above them all, and A goes down to Base: three layers, top to bottom Ink, Words, C, B, A.
    await page.keyboard.press('b');
    await drag(page, [100, 520], [260, 540]);
    await rowButton(page, 'A').click();
    await arrange(page).getByRole('button', { name: 'Base' }).click();
    const selectedRows = () => layers(page).locator('.row.selected .name').allTextContents();

    await rowButton(page, 'Ink').click();
    await rowButton(page, 'B').click({ modifiers: ['Shift'] });
    expect(await selectedRows()).toEqual(['Ink', 'Words', 'C', 'B']);

    // The range still runs from the row it began at, and the new one takes the place of the old, upwards or downwards.
    await rowButton(page, 'A').click({ modifiers: ['Shift'] });
    expect(await selectedRows()).toEqual(['Ink', 'Words', 'C', 'B', 'A']);
    await rowButton(page, 'Words').click({ modifiers: ['Shift'] });
    expect(await selectedRows()).toEqual(['Ink', 'Words']);

    // From a row lower down, up to one above it.
    await rowButton(page, 'A').click();
    await rowButton(page, 'C').click({ modifiers: ['Shift'] });
    expect(await selectedRows()).toEqual(['C', 'B', 'A']);
    await expect(page.locator('.op-object.is-selected')).toHaveCount(3);

    // Command and a click still adds one row, and the next range runs from it.
    await rowButton(page, 'Ink').click({ modifiers: ['Meta'] });
    expect(await selectedRows()).toEqual(['Ink', 'C', 'B', 'A']);
    await rowButton(page, 'Words').click({ modifiers: ['Shift'] });
    expect(await selectedRows()).toEqual(['Ink', 'Words']);

    // With nothing selected there is nowhere to run from: the row alone.
    await page.keyboard.press('Escape');
    await rowButton(page, 'B').click({ modifiers: ['Shift'] });
    expect(await selectedRows()).toEqual(['B']);
  });

  test('a click on a row works from any tool, and leaves Select active', async ({ page }) => {
    await threeShapes(page);
    await page.keyboard.press('t');
    await rowButton(page, 'B').click();

    await expect(shapeNamed(page, 'B')).toContainClass('is-selected');
    await expect(page.locator('.op-viewport')).toHaveAttribute('data-tool', 'select');
  });

  test('the eye sets whether an object is hidden when the lesson starts', async ({ page }) => {
    await threeShapes(page);
    const eye = row(page, 'B').getByRole('button', { name: 'Starts hidden' });
    await expect(eye).toHaveAttribute('aria-pressed', 'false');

    await eye.click();
    await expect(eye).toHaveAttribute('aria-pressed', 'true');
    // While preparing, a hidden object still shows, faintly, so it can be worked on.
    await expect(shapeNamed(page, 'B')).toContainClass('starts-hidden');
    await expect(shapeNamed(page, 'A')).not.toContainClass('starts-hidden');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Hide at Start/);

    await eye.click();
    await expect(shapeNamed(page, 'B')).not.toContainClass('starts-hidden');
  });
});

test.describe('dragging rows', () => {
  test.beforeEach(async ({ page }) => {
    await threeShapes(page);
    expect(await topShapeAt(page, 200, 200)).toBe('C');
  });

  test('within a layer changes which object is on top', async ({ page }) => {
    await dragRow(page, 'A', rowButton(page, 'C'), 'above');

    expect(await rowsIn(page, 'Middle')).toEqual(['A', 'C', 'B']);
    expect(await topShapeAt(page, 200, 200)).toBe('A');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Reorder/);

    await undoButton(page).click();
    expect(await rowsIn(page, 'Middle')).toEqual(['C', 'B', 'A']);
    expect(await topShapeAt(page, 200, 200)).toBe('C');
  });

  test('down a layer sends an object behind the others', async ({ page }) => {
    await dragRow(page, 'C', rowButton(page, 'A'), 'below');
    expect(await rowsIn(page, 'Middle')).toEqual(['B', 'A', 'C']);
    expect(await topShapeAt(page, 200, 200)).toBe('B');
  });

  test('to Upper puts that object above everything in Middle', async ({ page }) => {
    await dragRow(page, 'A', group(page, 'Upper').locator('ul'), 'into');

    expect(await rowsIn(page, 'Upper')).toEqual(['A']);
    expect(await rowsIn(page, 'Middle')).toEqual(['C', 'B']);
    expect(await topShapeAt(page, 200, 200)).toBe('A');

    // And it stays above them, whatever is added to Middle afterwards.
    await addShape(page, 'D', [120, 140], [300, 280]);
    expect(await rowsIn(page, 'Middle')).toEqual(['D', 'C', 'B']);
    expect(await topShapeAt(page, 200, 200)).toBe('A');
  });

  test('to Base puts that object under everything else', async ({ page }) => {
    await dragRow(page, 'C', group(page, 'Base').locator('ul'), 'into');

    expect(await rowsIn(page, 'Base')).toEqual(['C']);
    expect(await rowsIn(page, 'Middle')).toEqual(['B', 'A']);
    expect(await topShapeAt(page, 200, 200)).toBe('B');
  });

  test('takes every selected row when one of them is dragged', async ({ page }) => {
    await selectRows(page, 'A', 'C');
    await dragRow(page, 'A', group(page, 'Upper').locator('ul'), 'into');

    expect(await rowsIn(page, 'Upper')).toEqual(['C', 'A']);
    expect(await rowsIn(page, 'Middle')).toEqual(['B']);
    await undoButton(page).click();
    expect(await rowsIn(page, 'Middle')).toEqual(['C', 'B', 'A']);
  });

  test('a row dropped where it already is changes nothing', async ({ page }) => {
    await dragRow(page, 'C', rowButton(page, 'B'), 'above');
    expect(await rowsIn(page, 'Middle')).toEqual(['C', 'B', 'A']);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Change Label/);
  });

  test('a press on a row without a drag is just a click', async ({ page }) => {
    await rowButton(page, 'A').click();
    expect(await rowsIn(page, 'Middle')).toEqual(['C', 'B', 'A']);
    await expect(shapeNamed(page, 'A')).toContainClass('is-selected');
  });
});

test.describe('the Arrange controls', () => {
  test('show for a selection, and not without one', async ({ page }) => {
    await expect(arrange(page)).toHaveCount(0);
    await addShape(page, 'A', [100, 120], [260, 260]);
    await expect(arrange(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(arrange(page)).toHaveCount(0);
  });

  test('show a shape’s place and size in points, and set them', async ({ page }) => {
    await addShape(page, 'A', [100, 120], [260, 260]);
    const scale = (await sheetBox(page)).width / 612;
    expect(Number(await field(page, 'X').inputValue())).toBeCloseTo(100 / scale, 0);
    expect(Number(await field(page, 'Y').inputValue())).toBeCloseTo(120 / scale, 0);
    expect(Number(await field(page, 'W').inputValue())).toBeCloseTo(160 / scale, 0);
    expect(Number(await field(page, 'H').inputValue())).toBeCloseTo(140 / scale, 0);

    await field(page, 'X').fill('72');
    await field(page, 'X').press('Enter');
    await field(page, 'Y').fill('144');
    await field(page, 'Y').press('Enter');
    await field(page, 'W').fill('216');
    await field(page, 'W').press('Enter');
    await field(page, 'H').fill('36');
    await field(page, 'H').press('Enter');

    const place = await placeOf(page, shapeNamed(page, 'A'));
    expect(place.left).toBeCloseTo(72 * scale, 0);
    expect(place.top).toBeCloseTo(144 * scale, 0);
    expect(place.width).toBeCloseTo(216 * scale, 0);
    expect(place.height).toBeCloseTo(36 * scale, 0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Resize/);

    await undoButton(page).click();
    expect((await placeOf(page, shapeNamed(page, 'A'))).height).toBeCloseTo(140, 0);
    await expect(field(page, 'H')).not.toHaveValue('36');
  });

  test('make a shape typed thinner than a shape can be one point wide, and show that', async ({ page }) => {
    await addShape(page, 'A', [100, 120], [260, 260]);
    const scale = (await sheetBox(page)).width / 612;

    await field(page, 'W').fill('-50');
    await field(page, 'W').press('Enter');

    await expect(field(page, 'W')).toHaveValue('1');
    expect((await placeOf(page, shapeNamed(page, 'A'))).width).toBeCloseTo(scale, 0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Resize/);
  });

  test('put back the old number when what is typed is not one', async ({ page }) => {
    await addShape(page, 'A', [100, 120], [260, 260]);
    const before = await field(page, 'W').inputValue();

    await field(page, 'W').fill('');
    await field(page, 'W').press('Enter');

    await expect(field(page, 'W')).toHaveValue(before);
    expect((await placeOf(page, shapeNamed(page, 'A'))).width).toBeCloseTo(160, 0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Change Label/);
  });

  test('follow the object when it is dragged', async ({ page }) => {
    await addShape(page, 'A', [100, 120], [260, 260]);
    const before = Number(await field(page, 'X').inputValue());
    const scale = (await sheetBox(page)).width / 612;

    await drag(page, [180, 190], [300, 190]);

    expect(Number(await field(page, 'X').inputValue())).toBeCloseTo(before + 120 / scale, 0);
  });

  test('a text box that hugs its words shows the width it is drawn at, after its formatting changes', async ({ page }) => {
    await addText(page, 100, 150, 'Kinetic energy');
    await fitToText(page);
    const box = boxNamed(page, 'Kinetic energy');
    const scale = (await sheetBox(page)).width / 612;
    // It is as wide as its words now, and not the half of the page it was when new.
    expect((await placeOf(page, box)).width / scale).toBeLessThan(200);
    /** How far the number in the W field is from the box's width on the page, in points. */
    const off = async (): Promise<number> =>
      Math.abs(Number(await field(page, 'W').inputValue()) - (await placeOf(page, box)).width / scale);
    expect(await off()).toBeLessThan(0.1);

    const text = page.getByRole('region', { name: 'Text' });
    await text.getByLabel('Size').fill('30');
    await text.getByLabel('Size').press('Enter');
    await expect.poll(off).toBeLessThan(0.1);
    await text.getByRole('button', { name: 'Bold', exact: true }).click();
    await expect.poll(off).toBeLessThan(0.1);

    // Told to wrap at the width shown, it stays on one line: the width was the true one.
    const oneLine = (await placeOf(page, box)).height;
    await arrange(page).getByLabel('Fit width to text').uncheck();
    expect((await placeOf(page, box)).height).toBeCloseTo(oneLine, 0);
  });

  test('give a text box a width to wrap at, or let it fit its text again', async ({ page }) => {
    await addText(page, 100, 150, 'Kinetic energy is the energy of motion');
    const box = boxNamed(page, 'Kinetic energy');
    // A new box wraps, at half the width of its page.
    await expect(arrange(page).getByLabel('Fit width to text')).not.toBeChecked();
    await expect(field(page, 'W')).toHaveValue('306');
    await fitToText(page);
    const oneLine = (await placeOf(page, box)).height;
    await expect(arrange(page).getByLabel('Fit width to text')).toBeChecked();
    await expect(arrange(page).getByLabel('H', { exact: true })).toHaveCount(0);

    await field(page, 'W').fill('100');
    await field(page, 'W').press('Enter');

    await expect(arrange(page).getByLabel('Fit width to text')).not.toBeChecked();
    const wrapped = await placeOf(page, box);
    const scale = (await sheetBox(page)).width / 612;
    expect(wrapped.width).toBeCloseTo(100 * scale, 0);
    expect(wrapped.height).toBeGreaterThan(oneLine * 2.5);

    await arrange(page).getByLabel('Fit width to text').check();
    expect((await placeOf(page, box)).height).toBeCloseTo(oneLine, 0);
  });

  test('move the selection to another layer', async ({ page }) => {
    await threeShapes(page);
    await rowButton(page, 'A').click();
    await expect(arrange(page).getByRole('button', { name: 'Middle' })).toHaveAttribute('aria-pressed', 'true');

    await arrange(page).getByRole('button', { name: 'Upper' }).click();

    expect(await rowsIn(page, 'Upper')).toEqual(['A']);
    expect(await topShapeAt(page, 200, 200)).toBe('A');
    await expect(arrange(page).getByRole('button', { name: 'Upper' })).toHaveAttribute('aria-pressed', 'true');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Change Layer/);

    await arrange(page).getByRole('button', { name: 'Base' }).click();
    expect(await rowsIn(page, 'Base')).toEqual(['A']);
    expect(await topShapeAt(page, 200, 200)).toBe('C');
  });

  test('move the selection forward, backward, to the front and to the back', async ({ page }) => {
    await threeShapes(page);
    await rowButton(page, 'A').click();

    await arrange(page).getByRole('button', { name: 'Bring forward' }).click();
    expect(await rowsIn(page, 'Middle')).toEqual(['C', 'A', 'B']);
    await arrange(page).getByRole('button', { name: 'Bring to front' }).click();
    expect(await rowsIn(page, 'Middle')).toEqual(['A', 'C', 'B']);
    expect(await topShapeAt(page, 200, 200)).toBe('A');

    await arrange(page).getByRole('button', { name: 'Send backward' }).click();
    expect(await rowsIn(page, 'Middle')).toEqual(['C', 'A', 'B']);
    await arrange(page).getByRole('button', { name: 'Send to back' }).click();
    expect(await rowsIn(page, 'Middle')).toEqual(['C', 'B', 'A']);
  });
});

test.describe('several objects at once', () => {
  test.beforeEach(async ({ page }) => {
    // Unevenly spaced on purpose: the gaps across are 40 and 80, and down 50 and 30.
    await addShape(page, 'A', [80, 100], [160, 150]);
    await addShape(page, 'B', [200, 200], [320, 300]);
    await addShape(page, 'C', [400, 330], [460, 420]);
  });

  test('Shift and a click on the page adds to the selection, or takes away from it', async ({ page }) => {
    await clickPage(page, 120, 125);
    await clickPage(page, 280, 250, ['Shift']);
    await expect(page.locator('.op-shape.is-selected')).toHaveCount(2);
    await expect(rowButton(page, 'A')).toHaveAttribute('aria-pressed', 'true');
    await expect(rowButton(page, 'B')).toHaveAttribute('aria-pressed', 'true');

    await clickPage(page, 120, 125, ['Shift']);
    await expect(page.locator('.op-shape.is-selected')).toHaveCount(1);
    await expect(shapeNamed(page, 'B')).toContainClass('is-selected');
  });

  test('Cmd+A selects everything on the page, and Delete removes it as one step', async ({ page }) => {
    await page.keyboard.press('Meta+a');
    await expect(page.locator('.op-shape.is-selected')).toHaveCount(3);

    await page.keyboard.press('Delete');
    await expect(page.locator('.op-shape')).toHaveCount(0);

    await page.keyboard.press('Meta+z');
    await expect(page.locator('.op-shape')).toHaveCount(3);
    expect(await rowsIn(page, 'Middle')).toEqual(['C', 'B', 'A']);
  });

  test('a drag on one of them moves them all together, as one step', async ({ page }) => {
    await selectRows(page, 'A', 'B');
    const before = { a: await placeOf(page, shapeNamed(page, 'A')), b: await placeOf(page, shapeNamed(page, 'B')), c: await placeOf(page, shapeNamed(page, 'C')) };

    await drag(page, [280, 250], [330, 310]);

    const after = { a: await placeOf(page, shapeNamed(page, 'A')), b: await placeOf(page, shapeNamed(page, 'B')), c: await placeOf(page, shapeNamed(page, 'C')) };
    expect(after.a.left - before.a.left).toBeCloseTo(50, 0);
    expect(after.a.top - before.a.top).toBeCloseTo(60, 0);
    expect(after.b.left - before.b.left).toBeCloseTo(50, 0);
    expect(after.b.top - before.b.top).toBeCloseTo(60, 0);
    expect(after.c.left).toBeCloseTo(before.c.left, 0);
    await expect(page.locator('.op-shape.is-selected')).toHaveCount(2);

    await undoButton(page).click();
    expect((await placeOf(page, shapeNamed(page, 'A'))).left).toBeCloseTo(before.a.left, 0);
    expect((await placeOf(page, shapeNamed(page, 'B'))).left).toBeCloseTo(before.b.left, 0);
  });

  test('dragged past an edge, they go off the page together, keeping their places among themselves', async ({ page }) => {
    await selectRows(page, 'A', 'B');
    const before = { a: await placeOf(page, shapeNamed(page, 'A')), b: await placeOf(page, shapeNamed(page, 'B')) };
    // Two hundred pixels to the left, with Command held, so that it is pulled into line with nothing.
    await drag(page, [280, 250], [80, 250], { command: true });

    const a = await placeOf(page, shapeNamed(page, 'A'));
    const b = await placeOf(page, shapeNamed(page, 'B'));
    // Exactly as far as the pointer went, which takes the first of them past the page's left edge.
    expect(a.left - before.a.left).toBeCloseTo(-200, 0);
    expect(b.left - before.b.left).toBeCloseTo(-200, 0);
    expect(a.top).toBeCloseTo(before.a.top, 0);
    expect(a.left).toBeLessThan(0);
  });

  test('a click on one of them, without a drag, selects just that one', async ({ page }) => {
    await selectRows(page, 'A', 'B');
    await clickPage(page, 280, 250);

    await expect(page.locator('.op-shape.is-selected')).toHaveCount(1);
    await expect(shapeNamed(page, 'B')).toContainClass('is-selected');
  });

  test('align needs two or more selected, and spacing out evenly needs three', async ({ page }) => {
    const align = arrange(page).getByRole('button', { name: 'Align left edges' });
    const spread = arrange(page).getByRole('button', { name: 'Distribute horizontally' });

    await rowButton(page, 'A').click();
    await expect(align).toBeDisabled();
    await expect(spread).toBeDisabled();

    // With two there is nothing to space out: both stay where they are.
    await rowButton(page, 'B').click({ modifiers: ['Meta'] });
    await expect(align).toBeEnabled();
    await expect(spread).toBeDisabled();
    await expect(spread).toHaveAttribute('title', 'Select three or more objects to space them evenly');

    await rowButton(page, 'C').click({ modifiers: ['Meta'] });
    await expect(spread).toBeEnabled();
    await expect(spread).toHaveAttribute('title', 'Distribute horizontally');
  });

  test('align left lines their left edges up on the leftmost, as one step', async ({ page }) => {
    await page.keyboard.press('Meta+a');
    await arrange(page).getByRole('button', { name: 'Align left edges' }).click();

    for (const label of ['A', 'B', 'C']) expect((await placeOf(page, shapeNamed(page, label))).left).toBeCloseTo(80, 0);
    expect((await placeOf(page, shapeNamed(page, 'B'))).top).toBeCloseTo(200, 0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Align/);

    await undoButton(page).click();
    expect((await placeOf(page, shapeNamed(page, 'B'))).left).toBeCloseTo(200, 0);
    expect((await placeOf(page, shapeNamed(page, 'C'))).left).toBeCloseTo(400, 0);
  });

  test('align right, top, bottom and centres each line up what they say', async ({ page }) => {
    await page.keyboard.press('Meta+a');
    const places = async () => Promise.all(['A', 'B', 'C'].map((label) => placeOf(page, shapeNamed(page, label))));
    const same = (values: number[], expected: number): void => {
      for (const value of values) expect(value).toBeCloseTo(expected, 0);
    };

    await arrange(page).getByRole('button', { name: 'Align right edges' }).click();
    same((await places()).map((place) => place.right), 460);
    await undoButton(page).click();

    await arrange(page).getByRole('button', { name: 'Align top edges' }).click();
    same((await places()).map((place) => place.top), 100);
    await undoButton(page).click();

    await arrange(page).getByRole('button', { name: 'Align bottom edges' }).click();
    same((await places()).map((place) => place.bottom), 420);
    await undoButton(page).click();

    await arrange(page).getByRole('button', { name: 'Align horizontal centers' }).click();
    same((await places()).map((place) => place.left + place.width / 2), 270);
    await undoButton(page).click();

    await arrange(page).getByRole('button', { name: 'Align vertical centers' }).click();
    same((await places()).map((place) => place.top + place.height / 2), 260);
  });

  test('centre on the page moves them as one block to the middle of it, across or down, as one step', async ({ page }) => {
    const sheetSize = await sheetBox(page);
    const places = async () => Promise.all(['A', 'B', 'C'].map((label) => placeOf(page, shapeNamed(page, label))));
    const before = await places();
    await page.keyboard.press('Meta+a');

    await arrange(page).getByRole('button', { name: 'Center on the page horizontally' }).click();
    const across = await places();
    // Together they ran from 80 to 460: the middle of that is now the middle of the page.
    expect((across[0]!.left + across[2]!.right) / 2).toBeCloseTo(sheetSize.width / 2, 0);
    const moved = across[0]!.left - before[0]!.left;
    expect(Math.abs(moved)).toBeGreaterThan(1);
    for (const [index, place] of across.entries()) {
      expect(place.left - before[index]!.left).toBeCloseTo(moved, 0);
      expect(place.top).toBeCloseTo(before[index]!.top, 0);
    }
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Center on Page/);

    await arrange(page).getByRole('button', { name: 'Center on the page vertically' }).click();
    const down = await places();
    expect((Math.min(...down.map((place) => place.top)) + Math.max(...down.map((place) => place.bottom))) / 2).toBeCloseTo(sheetSize.height / 2, 0);
    for (const [index, place] of down.entries()) expect(place.left).toBeCloseTo(across[index]!.left, 0);

    await undoButton(page).click();
    await undoButton(page).click();
    expect((await places()).map((place) => Math.round(place.left))).toEqual(before.map((place) => Math.round(place.left)));
  });

  test('centre on the page takes one object or more, and leaves a locked one where it is', async ({ page }) => {
    const centre = arrange(page).getByRole('button', { name: 'Center on the page horizontally' });
    const sheetSize = await sheetBox(page);
    await rowButton(page, 'A').click();
    await expect(centre).toBeEnabled();
    await centre.click();
    const a = await placeOf(page, shapeNamed(page, 'A'));
    expect(a.left + a.width / 2).toBeCloseTo(sheetSize.width / 2, 0);

    await row(page, 'B').getByRole('button', { name: 'Lock' }).click();
    const b = await placeOf(page, shapeNamed(page, 'B'));
    await rowButton(page, 'B').click();
    await expect(centre).toBeDisabled();
    await expect(centre).toHaveAttribute('title', 'Nothing that is selected can be moved');
    await rowButton(page, 'C').click({ modifiers: ['Meta'] });
    await centre.click();
    const c = await placeOf(page, shapeNamed(page, 'C'));
    expect(c.left + c.width / 2).toBeCloseTo(sheetSize.width / 2, 0);
    expect((await placeOf(page, shapeNamed(page, 'B'))).left).toBeCloseTo(b.left, 0);
  });

  test('distribute makes the gaps between them equal, leaving the two at the ends alone', async ({ page }) => {
    await page.keyboard.press('Meta+a');
    await arrange(page).getByRole('button', { name: 'Distribute horizontally' }).click();

    const [a, b, c] = await Promise.all(['A', 'B', 'C'].map((label) => placeOf(page, shapeNamed(page, label))));
    expect(a!.left).toBeCloseTo(80, 0);
    expect(c!.left).toBeCloseTo(400, 0);
    // The middle one moved from 200 to 220, which makes both gaps 60.
    expect(b!.left).toBeCloseTo(220, 0);
    expect(b!.left - a!.right).toBeCloseTo(c!.left - b!.right, 0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Distribute/);

    await arrange(page).getByRole('button', { name: 'Distribute vertically' }).click();
    const [a2, b2, c2] = await Promise.all(['A', 'B', 'C'].map((label) => placeOf(page, shapeNamed(page, label))));
    expect(b2!.top - a2!.bottom).toBeCloseTo(c2!.top - b2!.bottom, 0);
  });
});

test.describe('text and shapes together', () => {
  test('align by the bottom uses each text box’s real height', async ({ page }) => {
    await addShape(page, 'A', [80, 100], [160, 260]);
    await addText(page, 220, 120, 'Small');
    await page.keyboard.press('t');
    await page.getByLabel('Size', { exact: true }).fill('48');
    await page.getByLabel('Size', { exact: true }).press('Enter');
    await clickPage(page, 320, 180);
    await page.keyboard.type('Large');
    await page.keyboard.press('Escape');

    await page.keyboard.press('Meta+a');
    await arrange(page).getByRole('button', { name: 'Align bottom edges' }).click();

    const bottoms = await Promise.all([
      placeOf(page, shapeNamed(page, 'A')),
      placeOf(page, boxNamed(page, 'Small')),
      placeOf(page, boxNamed(page, 'Large')),
    ]);
    expect(bottoms[1]!.bottom).toBeCloseTo(bottoms[0]!.bottom, 0);
    expect(bottoms[2]!.bottom).toBeCloseTo(bottoms[0]!.bottom, 0);
    expect(bottoms[2]!.height).toBeGreaterThan(bottoms[1]!.height * 2);
  });

  test('a shape moved to Upper sits above text in Middle, and one moved to Base sits under it', async ({ page }) => {
    await addShape(page, 'Cover', [100, 100], [300, 180]);
    await addText(page, 120, 140, 'Answer');
    const answer = boxNamed(page, 'Answer');
    const origin = await sheetBox(page);
    // Its words, which are what it is pressed by: the rest of its box is passed through.
    const textBox = (await wordsOf(answer).boundingBox())!;
    const onTop = () =>
      page.evaluate(
        ([x, y]) => document.elementFromPoint(x!, y!)?.closest('.op-text, .op-shape')?.className ?? '',
        [textBox.x + textBox.width / 2, textBox.y + textBox.height / 2],
      );
    expect(origin.width).toBeGreaterThan(0);
    expect(await onTop()).toContain('op-text');

    await rowButton(page, 'Cover').click();
    await arrange(page).getByRole('button', { name: 'Upper' }).click();
    expect(await onTop()).toContain('op-shape');

    await arrange(page).getByRole('button', { name: 'Base' }).click();
    expect(await onTop()).toContain('op-text');
  });
});
