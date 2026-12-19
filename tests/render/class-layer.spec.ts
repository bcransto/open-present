import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { InkObject, InkPoint, Lesson, LessonObject, ShapeObject } from '../../src/format';
import { fakeDisk, readDiskFile, setDisk, writeDiskFile } from './helpers/disk';
import {
  counter,
  dragRow,
  expectTool,
  layerGroup,
  layerRow,
  layers,
  openLessonFile,
  prep,
  rowsIn,
  selectRows,
  sheet,
  teach,
  toolButton,
  undoButton,
} from './helpers/page';

/**
 * The class layer: a fourth layer, above Upper, that holds what is made while
 * teaching. Class ink goes there, and so does a shape drawn in class. In Prep
 * the Layers panel lists it as a group of its own, with one row for all the
 * class ink however many strokes there are, and something is kept by
 * dragging its row down to a prepared layer. Reset Page empties it.
 */

/** One page with a box `o1` on Middle near the top, and a second page that is blank. */
function boxLesson(): Lesson {
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Circuits',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 60, y: 60, width: 120, height: 50, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5, label: 'Box' },
        ],
      },
      { id: 'p2', size: [612, 792], background: null, objects: [] },
    ],
  };
}

/** A short wavy stroke, one of a column of them down the right of the page. */
function wave(index: number): InkPoint[] {
  return Array.from({ length: 8 }, (_, step): InkPoint => [380 + step * 12, 140 + index * 4 + Math.sin(step) * 3, 0.5]);
}

/** The box lesson, with this many strokes of class ink on its first page, `k1` on. */
function inkyLesson(strokes: number): Lesson {
  const lesson = boxLesson();
  const ink = Array.from(
    { length: strokes },
    (_, index): InkObject => ({ id: `k${index + 1}`, type: 'ink', layer: 'class', z: index, color: '#c0392b', width: 2, points: wave(index) }),
  );
  lesson.pages[0]!.objects.push(...ink);
  return lesson;
}

/** A point on screen, from a place on the page in points. */
async function onScreen(page: Page, x: number, y: number): Promise<[number, number]> {
  const box = (await sheet(page).boundingBox())!;
  const scale = box.width / 612;
  return [box.x + x * scale, box.y + y * scale];
}

/** Presses at one place on the page, drags to another and lets go. Both are in points. */
async function dragOnPage(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.mouse.move(...(await onScreen(page, ...from)));
  await page.mouse.down();
  await page.mouse.move(...(await onScreen(page, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2)), { steps: 3 });
  await page.mouse.move(...(await onScreen(page, ...to)), { steps: 3 });
  await page.mouse.up();
}

const shapes = (page: Page): Locator => page.locator('.op-shape');
const permanentInk = (page: Page): Locator => page.locator('.op-ink');
const classInk = (page: Page): Locator => page.locator('.op-class-ink path:not(.op-ink-drawing)');
const inkRow = (page: Page): Locator => layerRow(page, 'Class ink');
const strip = (page: Page): Locator => page.locator('.strip');
const resetInTheStrip = (page: Page): Locator => strip(page).getByRole('button', { name: 'Reset page for the next class', exact: true });
const arrange = (page: Page): Locator => page.getByRole('region', { name: 'Arrange' });

/** The lesson as saved to its file now. */
async function saved(page: Page): Promise<Lesson> {
  await page.keyboard.press('Meta+s');
  await expect(page.locator('header .state')).toHaveCount(0);
  return readLessonFile((await readDiskFile(page, 'Circuits.op'))!).lesson;
}

const byId = <T extends LessonObject>(lesson: Lesson, id: string): T => lesson.pages[0]!.objects.find((object) => object.id === id) as T;

/** Draws a shape while teaching, from one place on the page to another, in points. */
async function drawInClass(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.keyboard.press('u');
  await dragOnPage(page, from, to);
}

/** Draws a stroke of class ink while teaching, from one place on the page to another, in points. */
async function writeInClass(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.keyboard.press('b');
  await dragOnPage(page, from, to);
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
});

test.describe('while teaching', () => {
  test.beforeEach(async ({ page }) => {
    await openLessonFile(page, 'Circuits', writeLessonFile({ lesson: boxLesson(), assets: new Map() }));
    await teach(page);
  });

  test('the Shape tool is offered, by its button and its key, with the kinds of shape in the tool strip', async ({ page }) => {
    await page.keyboard.press('u');
    await expectTool(page, 'Shape');
    await page.keyboard.press('v');
    await toolButton(page, 'Shape').click();
    await expectTool(page, 'Shape');

    const kinds = strip(page).getByRole('group', { name: 'Shape kind' });
    for (const name of ['Rectangle', 'Ellipse', 'Line']) await expect(kinds.getByRole('button', { name, exact: true })).toBeVisible();
    await kinds.getByRole('button', { name: 'Ellipse', exact: true }).click();
    await expect(kinds.getByRole('button', { name: 'Ellipse', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await dragOnPage(page, [300, 300], [380, 360]);
    expect(byId<ShapeObject>(await saved(page), 'o2')).toMatchObject({ shape: 'ellipse' });
  });

  test('a shape drawn in class goes on the class layer, and the Shape tool stays in hand', async ({ page }) => {
    await drawInClass(page, [300, 300], [380, 360]);
    await expect(shapes(page)).toHaveCount(2);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Add Shape/);
    await expectTool(page, 'Shape');

    const shape = byId<ShapeObject>(await saved(page), 'o2');
    expect(shape).toMatchObject({ type: 'shape', layer: 'class', z: 0 });
    expect(shape.x).toBeCloseTo(300, 0);
    expect(shape.width).toBeCloseTo(80, 0);
  });

  test('a shape drawn in class is dragged with the Select tool, and really moves', async ({ page }) => {
    await drawInClass(page, [300, 300], [380, 360]);
    const before = byId<ShapeObject>(await saved(page), 'o2');
    await page.keyboard.press('v');
    // Up the page. Further down would be past the bottom of the window, where the page scrolls under a drag.
    await dragOnPage(page, [340, 330], [440, 280]);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Move/);

    const after = byId<ShapeObject>(await saved(page), 'o2');
    expect(after.x - before.x).toBeCloseTo(100, 0);
    expect(after.y - before.y).toBeCloseTo(-50, 0);
    expect(after).not.toHaveProperty('movedInClass');
  });

  test('the eraser rubs out class ink, and never a shape drawn in class', async ({ page }) => {
    await drawInClass(page, [300, 300], [380, 360]);
    await writeInClass(page, [280, 330], [400, 330]);
    await expect(classInk(page)).toHaveCount(1);
    await page.keyboard.press('e');
    await dragOnPage(page, [340, 280], [340, 380]);
    // The stroke is in two parts, either side of where the eraser went through it and the shape.
    await expect(classInk(page)).toHaveCount(2);
    await expect(shapes(page)).toHaveCount(2);
    // And is gone once the eraser has been along it.
    await dragOnPage(page, [280, 330], [400, 330]);
    await expect(classInk(page)).toHaveCount(0);
    await expect(shapes(page)).toHaveCount(2);
  });

  test('Reset Page empties the class layer, ink and shapes alike, as one step', async ({ page }) => {
    await drawInClass(page, [300, 300], [380, 360]);
    await writeInClass(page, [280, 200], [400, 200]);
    await resetInTheStrip(page).click();
    await expect(shapes(page)).toHaveCount(1);
    await expect(classInk(page)).toHaveCount(0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Reset Page/);
    await expect(resetInTheStrip(page)).toBeDisabled();

    await page.keyboard.press('Meta+z');
    await expect(shapes(page)).toHaveCount(2);
    await expect(classInk(page)).toHaveCount(1);
  });
});

test.describe('in Prep, the Layers panel', () => {
  test('lists the class layer above Upper, and says so quietly when it is empty', async ({ page }) => {
    await openLessonFile(page, 'Circuits', writeLessonFile({ lesson: boxLesson(), assets: new Map() }));
    const groups = layers(page).getByRole('region');
    expect(await groups.evaluateAll((sections) => sections.map((section) => section.getAttribute('aria-label')))).toEqual([
      'Class layer',
      'Upper layer',
      'Middle layer',
      'Base layer',
    ]);
    await expect(layerGroup(page, 'Class')).toContainText('Nothing here');
    await expect(inkRow(page)).toHaveCount(0);
  });

  test('lists a shape drawn in class in the class group, as an ordinary object to select, restyle, lock, move and delete', async ({ page }) => {
    await openLessonFile(page, 'Circuits', writeLessonFile({ lesson: boxLesson(), assets: new Map() }));
    await teach(page);
    await drawInClass(page, [300, 300], [380, 360]);
    await prep(page);
    await page.keyboard.press('v');

    expect(await rowsIn(page, 'Class')).toEqual(['Rectangle']);
    expect(await rowsIn(page, 'Upper')).toEqual([]);

    // Selected by its row, it shows as selected on the page, and the controls act on it.
    await selectRows(page, 'Rectangle');
    await expect(page.locator('[data-object-id="o2"]')).toContainClass('is-selected');
    await page.getByLabel('Label').fill('Kept?');
    await page.getByLabel('Label').press('Enter');
    expect(await rowsIn(page, 'Class')).toEqual(['Kept?']);

    // The Arrange controls offer no button for the class layer, and none of theirs is pressed.
    const layerButtons = arrange(page).getByRole('group', { name: 'Layer' }).getByRole('button');
    await expect(layerButtons).toHaveText(['Base', 'Middle', 'Upper']);
    for (const button of await layerButtons.all()) await expect(button).toHaveAttribute('aria-pressed', 'false');

    // Dragged on the page, as any object is while preparing.
    await page.keyboard.press('Escape');
    await dragOnPage(page, [340, 330], [360, 350]);
    expect(byId<ShapeObject>(await saved(page), 'o2').x).toBeCloseTo(320, 0);

    await layerRow(page, 'Kept?').getByRole('button', { name: 'Locked', exact: true }).click();
    expect(byId(await saved(page), 'o2').locked).toBe(true);
    await layerRow(page, 'Kept?').getByRole('button', { name: 'Locked', exact: true }).click();

    await selectRows(page, 'Kept?');
    await page.keyboard.press('Backspace');
    await expect(layerGroup(page, 'Class')).toContainText('Nothing here');
  });

  test('shows all the class ink as one row, with how many strokes there are, however many', async ({ page }) => {
    await openLessonFile(page, 'Circuits', writeLessonFile({ lesson: inkyLesson(150), assets: new Map() }));
    await expect(classInk(page)).toHaveCount(150);
    await expect(layerGroup(page, 'Class').locator('.row')).toHaveCount(1);
    await expect(inkRow(page)).toContainText('150 strokes');

    await teach(page);
    await writeInClass(page, [200, 130], [300, 130]);
    await prep(page);
    await expect(inkRow(page)).toContainText('151 strokes');
    await expect(layerGroup(page, 'Class').locator('.row')).toHaveCount(1);
  });

  test('names one stroke as one', async ({ page }) => {
    await openLessonFile(page, 'Circuits', writeLessonFile({ lesson: inkyLesson(1), assets: new Map() }));
    await expect(inkRow(page)).toContainText('1 stroke');
    await expect(inkRow(page)).not.toContainText('strokes');
  });

  test('clears only the class ink with the ink row’s Clear button', async ({ page }) => {
    await openLessonFile(page, 'Circuits', writeLessonFile({ lesson: inkyLesson(3), assets: new Map() }));
    await teach(page);
    await drawInClass(page, [300, 300], [380, 360]);
    await prep(page);
    await inkRow(page).getByRole('button', { name: 'Clear class ink', exact: true }).click();
    await expect(classInk(page)).toHaveCount(0);
    expect(await rowsIn(page, 'Class')).toEqual(['Rectangle']);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Clear Class Ink/);
  });

  test('keeps a shape drawn in class when its row is dragged down to Middle, and Reset Page then leaves it alone', async ({ page }) => {
    await openLessonFile(page, 'Circuits', writeLessonFile({ lesson: inkyLesson(2), assets: new Map() }));
    await teach(page);
    await drawInClass(page, [300, 300], [380, 360]);
    await prep(page);

    await dragRow(page, 'Rectangle', layerGroup(page, 'Middle').locator('ul'), 'into');
    expect(await rowsIn(page, 'Middle')).toContain('Rectangle');
    expect(await rowsIn(page, 'Class')).toEqual(['Class ink']);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Reorder/);

    await page.getByRole('button', { name: 'Page', exact: true }).click();
    await page.getByRole('menu', { name: 'Page' }).getByRole('menuitem', { name: 'Reset Page for the Next Class', exact: true }).click();
    await expect(classInk(page)).toHaveCount(0);
    await expect(shapes(page)).toHaveCount(2);
    expect(byId(await saved(page), 'o2')).toMatchObject({ layer: 'middle' });
  });

  test('keeps every stroke of class ink as permanent ink when the ink row is dragged down, in one step that one undo takes back', async ({ page }) => {
    await openLessonFile(page, 'Circuits', writeLessonFile({ lesson: inkyLesson(40), assets: new Map() }));
    await dragRow(page, 'Class ink', layerGroup(page, 'Upper').locator('ul'), 'into');

    await expect(permanentInk(page)).toHaveCount(40);
    await expect(classInk(page)).toHaveCount(0);
    await expect(layerGroup(page, 'Class')).toContainText('Nothing here');
    expect(await rowsIn(page, 'Upper')).toHaveLength(40);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Reorder/);
    const kept = (await saved(page)).pages[0]!.objects;
    expect(kept.filter((object) => object.layer === 'upper').map((object) => object.id)).toEqual(Array.from({ length: 40 }, (_, index) => `k${index + 1}`));

    // Permanent ink now: Reset Page leaves it, and the eraser takes it only while preparing.
    await page.keyboard.press('Meta+z');
    await expect(classInk(page)).toHaveCount(40);
    await expect(permanentInk(page)).toHaveCount(0);
    await expect(inkRow(page)).toContainText('40 strokes');
  });

  test('takes no row dragged into the class group', async ({ page }) => {
    await openLessonFile(page, 'Circuits', writeLessonFile({ lesson: boxLesson(), assets: new Map() }));
    await dragRow(page, 'Box', layerGroup(page, 'Class').locator('ul'), 'into');
    expect(await rowsIn(page, 'Class')).toEqual([]);
    expect(byId(await saved(page), 'o1').layer).not.toBe('class');
  });
});

test.describe('a lesson saved by version 1', () => {
  test('opens with its class ink, which is listed on the class layer, and is saved as version 2', async ({ page }) => {
    const v1 = {
      format: 'openpresent',
      formatVersion: 1,
      title: 'Circuits',
      pages: [
        {
          id: 'p1',
          size: [612, 792],
          background: null,
          objects: boxLesson().pages[0]!.objects,
          classInk: [
            { id: 'k1', color: '#c0392b', width: 3, points: wave(0) },
            { id: 'k2', color: '#0b6e8f', width: 6, points: wave(10) },
          ],
        },
      ],
    };
    await writeDiskFile(page, 'Circuits.op', zipSync({ 'lesson.json': strToU8(JSON.stringify(v1)) }));
    await setDisk(page, { open: 'Circuits.op' });
    await page.keyboard.press('Meta+o');
    await expect(counter(page)).toHaveText('1 / 1');

    await expect(classInk(page)).toHaveCount(2);
    await expect(classInk(page).first()).toHaveAttribute('fill', '#c0392b');
    await expect(inkRow(page)).toContainText('2 strokes');

    // Saved as it would be in version 2. The strokes are class ink, in the order drawn.
    await page.keyboard.press('b');
    await dragOnPage(page, [100, 200], [200, 200]);
    await page.keyboard.press('Meta+s');
    await expect(page.locator('header .state')).toHaveCount(0);
    const json = JSON.parse(strFromU8(unzipSync((await readDiskFile(page, 'Circuits.op'))!)['lesson.json']!));
    expect(json.formatVersion).toBe(2);
    expect(json.pages[0]).not.toHaveProperty('classInk');
    expect(json.pages[0].objects.map((object: InkObject) => `${object.id} ${object.layer} ${object.z}`)).toEqual([
      'o1 middle 0',
      'k1 class 0',
      'k2 class 1',
      'o2 upper 0',
    ]);
  });
});
