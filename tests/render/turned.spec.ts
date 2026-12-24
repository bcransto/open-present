import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { InkObject, Lesson, LessonObject, ShapeObject, TextObject } from '../../src/format';
import { fakeDisk, readDiskFile, saveToDisk } from './helpers/disk';
import { dragOnPage, layerRow, openLessonFile, pointOnScreen, selectRows, selectedIds, setField, teach, toolButton, undoButton } from './helpers/page';

/**
 * Turning and flipping, in the app. The one selected object shows a round
 * handle off the middle of its top edge, and a drag of it turns the object
 * about its middle: freely, or with Shift to steps of 15 degrees. An angle
 * can be typed in the Arrange controls, where a line or a stroke of ink is
 * also offered a flip. A stroke of ink saves its angle and keeps its points.
 * A line saves nothing: its ends are moved. A turned object is picked up, boxed, resized, dragged
 * and copied where it is drawn.
 */

/**
 * One page, everything in the top half of it, which is all of a portrait
 * page that shows without scrolling.
 *
 *   o1  a box, upright: 160 by 80 from (100, 100), so its middle is (180, 140)
 *   o2  a button turned 45 degrees about (400, 100), which shows o3
 *   o3  words turned a quarter turn about (560, 100), hidden at the start
 *   o4  a level line from (100, 300) to (260, 300)
 *   o5  a stroke of ink in a V
 *   o6  words, upright
 */
function lesson(): Lesson {
  const look = { fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
  const words = { fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Turning',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 100, y: 100, width: 160, height: 80, ...look, label: 'Box' },
          { id: 'o2', type: 'shape', layer: 'middle', z: 1, shape: 'rect', x: 400, y: 100, width: 160, height: 80, ...look, label: 'Slant', rotation: 45, onTap: { toggle: ['o3'] } },
          { id: 'o3', type: 'text', layer: 'middle', z: 2, x: 590, y: 100, width: 100, autoWidth: true, text: 'Answer', ...words, hidden: true, rotation: 90 },
          { id: 'o4', type: 'shape', layer: 'middle', z: 3, shape: 'line', x: 100, y: 300, width: 160, height: 0, fill: null, stroke: '#c0392b', strokeWidth: 3 },
          { id: 'o5', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 4, points: [[320, 300, 0.5], [380, 340, 0.5], [440, 300, 0.5]] },
          { id: 'o6', type: 'text', layer: 'middle', z: 4, x: 100, y: 360, width: 100, autoWidth: true, text: 'Upright words', ...words },
        ],
      },
    ],
  };
}

const element = (page: Page, id: string): Locator => page.locator(`.op-object[data-object-id="${id}"]`);
const objects = (page: Page): Locator => page.locator('.op-object[data-object-id]');
const handle = (page: Page, name: string): Locator => page.locator(`.op-overlay .op-handle[data-handle="${name}"]`);
const turnHandle = (page: Page): Locator => page.locator('.op-overlay .op-turn-handle');
const arrange = (page: Page): Locator => page.getByRole('region', { name: 'Arrange' });
const angleField = (page: Page): Locator => arrange(page).getByLabel('Angle');
const flipButton = (page: Page, name: 'Flip left to right' | 'Flip top to bottom'): Locator => arrange(page).getByRole('button', { name });

/** Clicks the page at a point, in points. */
async function clickAt(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.click(...(await pointOnScreen(page, x, y)));
}

/** Where the middle of something drawn is on the page, in points. */
async function middleOf(page: Page, drawn: Locator): Promise<[number, number]> {
  const [originX, originY] = await pointOnScreen(page, 0, 0);
  const scale = (await pointOnScreen(page, 1, 0))[0] - originX;
  const box = (await drawn.boundingBox())!;
  return [(box.x + box.width / 2 - originX) / scale, (box.y + box.height / 2 - originY) / scale];
}

/** How far an object's element is drawn turned, in degrees clockwise. */
const drawnTurned = (page: Page, id: string): Promise<number> =>
  element(page, id).evaluate((drawn) => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(drawn).transform);
    return Math.round((((Math.atan2(matrix.b, matrix.a) * 180) / Math.PI + 360) % 360) * 100) / 100;
  });

/** Saves the lesson in the window, to the file it was opened from, and reads back what was written. */
async function saved(page: Page): Promise<Lesson> {
  await saveToDisk(page);
  return readLessonFile((await readDiskFile(page, 'Turning.op'))!).lesson;
}

const object = async <T extends LessonObject>(page: Page, id: string): Promise<T> =>
  (await saved(page)).pages[0]!.objects.find((each) => each.id === id) as T;

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Turning', writeLessonFile({ lesson: lesson(), assets: new Map() }));
  await expect(objects(page)).toHaveCount(6);
});

test.describe('a turned object on the page', () => {
  test('is picked up by a press where it is drawn, and not where it would be upright', async ({ page }) => {
    // Its middle, as turned.
    await clickAt(page, 428, 185);
    expect(await selectedIds(page)).toEqual(['o2']);
    // Inside the upright rectangle round it, but in an empty corner of that.
    await clickAt(page, 500, 108);
    expect(await selectedIds(page)).toEqual([]);
    // Where its right-hand end would be if it were upright.
    await clickAt(page, 545, 160);
    expect(await selectedIds(page)).toEqual([]);
    // Turned words, which read down the page from their corner.
    await clickAt(page, 579, 120);
    expect(await selectedIds(page)).toEqual(['o3']);
  });

  test('is selected by a box that reaches it as drawn, and not by one in an empty corner beside it', async ({ page }) => {
    await dragOnPage(page, [[488, 102], [512, 126]]);
    expect(await selectedIds(page)).toEqual([]);
    await dragOnPage(page, [[470, 250], [440, 215]]);
    expect(await selectedIds(page)).toEqual(['o2']);
  });

  test('has its outline and its handles turned with it, and a turning handle off its top edge', async ({ page }) => {
    await clickAt(page, 428, 185);
    const near = (a: [number, number], b: [number, number]): void => {
      expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `${a} is near ${b}`).toBeLessThan(0.6);
    };
    near(await middleOf(page, handle(page, 'top-left')), [400, 100]);
    near(await middleOf(page, handle(page, 'top-right')), [513.14, 213.14]);
    near(await middleOf(page, handle(page, 'bottom-right')), [456.57, 269.71]);
    near(await middleOf(page, handle(page, 'left')), [371.72, 128.28]);

    // Straight out from the middle of its top edge, which runs down and to the right: 28 screen pixels off.
    const [x, y] = await middleOf(page, turnHandle(page));
    const scale = (await pointOnScreen(page, 1, 0))[0] - (await pointOnScreen(page, 0, 0))[0];
    const [fromEdgeX, fromEdgeY] = [x - 456.57, y - 156.57];
    expect(fromEdgeX).toBeGreaterThan(0);
    expect(fromEdgeX + fromEdgeY).toBeCloseTo(0, 0);
    expect(Math.hypot(fromEdgeX, fromEdgeY) * scale).toBeCloseTo(28, 0);
  });

  test('is resized by a handle along its own direction, with the far corner staying put', async ({ page }) => {
    await clickAt(page, 428, 185);
    // The middle of its right side, 40 points further along its length: down and to the right.
    await dragOnPage(page, [[484.85, 241.42], [513.14, 269.71]]);
    const resized = await object<ShapeObject>(page, 'o2');
    expect(resized).toMatchObject({ x: 400, y: 100, height: 80, rotation: 45 });
    expect(resized.width).toBeCloseTo(200, 0);
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Resize (⌘Z)');
  });

  test('is dragged while preparing, and keeps its angle', async ({ page }) => {
    await dragOnPage(page, [[428, 185], [398, 235]], { command: true });
    expect(await object<ShapeObject>(page, 'o2')).toMatchObject({ x: 370, y: 150, rotation: 45, width: 160 });
    expect(await drawnTurned(page, 'o2')).toBe(45);
  });

  test('goes off the left of the page, and stops a page clear of it by the rectangle it covers, not by its own corner', async ({ page }) => {
    // It covers as far as 513.14 across, 113.14 past its own corner, so that much and the page's 612 is as far left as its corner goes.
    await dragOnPage(page, [[428, 185], [-5000, 185]]);
    expect((await object<ShapeObject>(page, 'o2')).x).toBeCloseTo(-725.14, 1);
  });

  test('is copied turned: by ⌘D, and by Option and drag', async ({ page }) => {
    await clickAt(page, 428, 185);
    await page.keyboard.press('Meta+d');
    await expect(objects(page)).toHaveCount(7);
    expect(await drawnTurned(page, 'o7')).toBe(45);

    // The copy is on top and selected, so it is the copy that is dragged off with Option.
    await page.keyboard.down('Alt');
    await dragOnPage(page, [[438, 195], [338, 255]], { command: true });
    await page.keyboard.up('Alt');
    await expect(objects(page)).toHaveCount(8);

    const lessonNow = (await saved(page)).pages[0]!.objects as ShapeObject[];
    expect(lessonNow.find((each) => each.id === 'o7')).toMatchObject({ x: 410, y: 110, rotation: 45, label: 'Slant' });
    expect(lessonNow.find((each) => each.id === 'o8')).toMatchObject({ x: 310, y: 170, rotation: 45, label: 'Slant' });
  });

  test('is typed in turned, where it is drawn', async ({ page }) => {
    await selectRows(page, 'Answer');
    await page.mouse.dblclick(...(await pointOnScreen(page, 579, 120)));
    const editor = page.locator('.op-text-editor');
    await expect(editor).toBeVisible();
    // The box typed in stands where the saved one does: tall and narrow, reading down the page.
    const box = (await editor.boundingBox())!;
    expect(box.height).toBeGreaterThan(box.width);
    // To the end of all the words, whichever line the click landed on. The keys for that differ: the Mac's, and Linux's.
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
    await page.keyboard.type(' here');
    await page.keyboard.press('Escape');
    expect(await object<TextObject>(page, 'o3')).toMatchObject({ text: 'Answer here', x: 590, y: 100, rotation: 90 });
  });
});

test.describe('a turned stroke of ink on the page', () => {
  // The V, a quarter turn about its middle, (380, 320): it lies on its side, from (400, 260) to its point at (360, 320) and on to (400, 380).
  test.beforeEach(async ({ page }) => {
    await selectRows(page, 'Ink');
    await setField(angleField(page), '90');
    await clickAt(page, 300, 450);
    expect(await selectedIds(page)).toEqual([]);
  });

  test('is picked up by a press where it is drawn, and not where it was drawn before it was turned', async ({ page }) => {
    // Half-way along what was its right-hand arm, where there is nothing now.
    await clickAt(page, 425, 310);
    expect(await selectedIds(page)).toEqual([]);
    // Half-way along its upper arm as it is drawn.
    await clickAt(page, 380, 290);
    expect(await selectedIds(page)).toEqual(['o5']);
  });

  test('is rubbed out by the eraser where it is drawn, and not where it was', async ({ page }) => {
    await toolButton(page, 'Eraser').click();
    // Across where its right-hand arm was.
    await dragOnPage(page, [[415, 300], [435, 322]]);
    await expect(objects(page)).toHaveCount(6);
    // Across its upper arm as it is drawn.
    await dragOnPage(page, [[368, 282], [392, 298]]);
    // It is rubbed through, and what is left beyond the cut is a stroke of its own.
    await expect(objects(page)).toHaveCount(7);
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Erase (⌘Z)');
  });

  test('is dragged, duplicated and flipped turned', async ({ page }) => {
    await dragOnPage(page, [[380, 290], [390, 310]], { command: true });
    const moved = await object<InkObject>(page, 'o5');
    expect(moved.rotation).toBe(90);
    expect(moved.points).toEqual([[330, 320, 0.5], [390, 360, 0.5], [450, 320, 0.5]]);

    await clickAt(page, 390, 310);
    await page.keyboard.press('Meta+d');
    await expect(objects(page)).toHaveCount(7);
    expect((await object<InkObject>(page, 'o7')).rotation).toBe(90);

    // Flipped left to right as it is seen: its point, which was on the left, is on the right.
    await flipButton(page, 'Flip left to right').click();
    const flipped = await object<InkObject>(page, 'o7');
    expect(flipped.rotation).toBe(270);
    const drawn = await middleOf(page, element(page, 'o7'));
    const before = await middleOf(page, element(page, 'o5'));
    // Its middle has not moved from where the duplicate was put, ten points down and across from the original.
    expect(drawn[0] - before[0]).toBeCloseTo(10, 0);
    expect(drawn[1] - before[1]).toBeCloseTo(10, 0);
  });
});

test.describe('the turning handle', () => {
  test('turns the object about its middle as it is dragged, and saves it as one step when let go', async ({ page }) => {
    await clickAt(page, 180, 140);
    const from = await middleOf(page, turnHandle(page));
    // From straight above its middle to straight right of it, with the button still down.
    await dragOnPage(page, [from, [260, 140]], { release: false });
    expect(Math.abs((await drawnTurned(page, 'o1')) - 90)).toBeLessThan(2);
    await expect(undoButton(page)).toBeDisabled();
    await page.mouse.up();

    const turned = await object<ShapeObject>(page, 'o1');
    expect(Math.abs(turned.rotation! - 90)).toBeLessThan(2);
    expect(turned).toMatchObject({ width: 160, height: 80 });
    // Its corner has gone round its middle, which is where it was: (180, 140).
    expect(Math.abs(turned.x - 220)).toBeLessThan(3);
    expect(Math.abs(turned.y - 60)).toBeLessThan(3);
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Turn (⌘Z)');
    expect(await selectedIds(page)).toEqual(['o1']);

    await page.keyboard.press('Meta+z');
    expect(await object<ShapeObject>(page, 'o1')).toEqual(lesson().pages[0]!.objects[0]);
  });

  test('locks to steps of 15 degrees with Shift', async ({ page }) => {
    await clickAt(page, 180, 140);
    const from = await middleOf(page, turnHandle(page));
    // About 40 degrees round: the nearest step is 45.
    await dragOnPage(page, [from, [180 + 64, 140 - 77]], { shift: true });
    expect(await object<ShapeObject>(page, 'o1')).toMatchObject({ rotation: 45, width: 160, height: 80 });
    // And on from there, to a little way off straight below its middle: the nearest step is half a turn.
    await dragOnPage(page, [await middleOf(page, turnHandle(page)), [172, 250]], { shift: true });
    expect((await object<ShapeObject>(page, 'o1')).rotation).toBe(180);
  });

  test('saves what it shows when Shift is pressed or let go with the pointer still', async ({ page }) => {
    await clickAt(page, 180, 140);
    const from = await middleOf(page, turnHandle(page));
    // About 40 degrees round with Shift held: shown on the step, at 45.
    await page.keyboard.down('Shift');
    await dragOnPage(page, [from, [180 + 64, 140 - 77]], { release: false });
    expect(await drawnTurned(page, 'o1')).toBe(45);
    // Shift let go with the pointer where it was: it is shown as it would now be saved.
    await page.keyboard.up('Shift');
    const free = await drawnTurned(page, 'o1');
    expect(Math.abs(free - 40)).toBeLessThan(2);
    expect(free).not.toBe(45);
    await page.mouse.up();
    expect((await object<ShapeObject>(page, 'o1')).rotation).toBe(free);

    // And the other way: Shift pressed with the pointer still puts it on the step, and that is what is saved.
    await page.keyboard.press('Meta+z');
    await dragOnPage(page, [await middleOf(page, turnHandle(page)), [180 + 64, 140 - 77]], { release: false });
    expect(await drawnTurned(page, 'o1')).toBe(free);
    await page.keyboard.down('Shift');
    expect(await drawnTurned(page, 'o1')).toBe(45);
    await page.mouse.up();
    await page.keyboard.up('Shift');
    expect((await object<ShapeObject>(page, 'o1')).rotation).toBe(45);
  });

  test('is put back by Esc, with nothing changed', async ({ page }) => {
    await clickAt(page, 180, 140);
    const from = await middleOf(page, turnHandle(page));
    await dragOnPage(page, [from, [260, 140]], { release: false });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await drawnTurned(page, 'o1')).toBe(0);
    await expect(undoButton(page)).toBeDisabled();
    expect(await selectedIds(page)).toEqual(['o1']);
  });

  test('turns a line by moving its ends, and goes round with it, staying where it is left', async ({ page }) => {
    await clickAt(page, 180, 300);
    const scale = (await pointOnScreen(page, 1, 0))[0] - (await pointOnScreen(page, 0, 0))[0];
    // Off the middle of a level line, straight above it.
    const above = await middleOf(page, turnHandle(page));
    expect(above[0]).toBeCloseTo(180, 0);
    expect((300 - above[1]) * scale).toBeCloseTo(28, 0);

    // Part-way round, with the button still down, the handle is under the pointer's direction, not back at the top.
    await dragOnPage(page, [above, [240, 300]], { shift: true, release: false });
    const during = await middleOf(page, turnHandle(page));
    expect(during[1]).toBeCloseTo(300, 0);
    expect((during[0] - 180) * scale).toBeCloseTo(28, 0);
    await page.mouse.up();
    await page.keyboard.up('Shift');

    // A level line stood on end through its middle, (180, 300). Nothing but its two ends is saved.
    expect(await object<ShapeObject>(page, 'o4')).toMatchObject({ x: 180, y: 220, width: 0, height: 160 });
    expect(await object<ShapeObject>(page, 'o4')).not.toHaveProperty('rotation');
    // Let go, the handle stays out to the right of the line, where it was left.
    await clickAt(page, 180, 300);
    const after = await middleOf(page, turnHandle(page));
    expect(after[1]).toBeCloseTo(300, 0);
    expect((after[0] - 180) * scale).toBeCloseTo(28, 0);
  });

  test('a selected line has its two ends and a band along it, and no box round it', async ({ page }) => {
    await clickAt(page, 180, 300);
    await expect(page.locator('.op-overlay .op-handle')).toHaveCount(2);
    const line = element(page, 'o4');
    expect(await line.evaluate((drawn) => getComputedStyle(drawn).outlineStyle)).toBe('none');
    expect(await line.locator('.op-shape-hit').evaluate((band) => getComputedStyle(band).stroke)).toBe('rgba(11, 110, 143, 0.22)');
    // A rectangle keeps its box.
    await clickAt(page, 180, 140);
    expect(await element(page, 'o1').evaluate((drawn) => getComputedStyle(drawn).outlineStyle)).toBe('solid');
  });

  test('turns a stroke of ink as it turns a rectangle: its box turns with it and stays turned, and its points are not touched', async ({ page }) => {
    await selectRows(page, 'Ink');
    const scale = (await pointOnScreen(page, 1, 0))[0] - (await pointOnScreen(page, 0, 0))[0];
    const before = (await object<InkObject>(page, 'o5')).points;
    await selectRows(page, 'Ink');
    // The box round its points is 120 by 40 about (380, 320), and it is drawn 4 wide.
    const box = (await element(page, 'o5').boundingBox())!;
    expect(box.width).toBeGreaterThan(box.height);

    // From straight above its middle to straight right of it, with Shift: a quarter turn.
    await dragOnPage(page, [await middleOf(page, turnHandle(page)), [460, 320]], { shift: true });
    const turned = await object<InkObject>(page, 'o5');
    expect(turned.rotation).toBe(90);
    expect(turned.points).toEqual(before);
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Turn (⌘Z)');

    // Its box is drawn turned, about the same middle, and the handle has gone round to its right and stayed there.
    await selectRows(page, 'Ink');
    expect(await drawnTurned(page, 'o5')).toBe(90);
    const standing = (await element(page, 'o5').boundingBox())!;
    expect(standing.height).toBeGreaterThan(standing.width);
    const middle = await middleOf(page, element(page, 'o5'));
    expect(middle[0]).toBeCloseTo(380, 0);
    expect(middle[1]).toBeCloseTo(320, 0);
    const handleNow = await middleOf(page, turnHandle(page));
    expect(handleNow[1]).toBeCloseTo(320, 0);
    // Its box is 44 across now, so its edge is 22 from its middle.
    expect((handleNow[0] - 402) * scale).toBeCloseTo(28, 0);
  });

  test('shows for one selected object while preparing, and not for several, a locked one, or while teaching', async ({ page }) => {
    await expect(turnHandle(page)).toHaveCount(0);
    await clickAt(page, 180, 140);
    await expect(turnHandle(page)).toHaveCount(1);
    await selectRows(page, 'Box', 'Slant');
    await expect(turnHandle(page)).toHaveCount(0);

    await selectRows(page, 'Box');
    await expect(turnHandle(page)).toHaveCount(1);
    await layerRow(page, 'Box').getByRole('button', { name: /lock/i }).first().click();
    await expect(turnHandle(page)).toHaveCount(0);

    // One that is not locked shows its handle again, until teaching begins.
    await selectRows(page, 'Slant');
    await expect(turnHandle(page)).toHaveCount(1);
    await teach(page);
    await expect(turnHandle(page)).toHaveCount(0);
    await expect(arrange(page)).toHaveCount(0);
  });

  test('is below the object when above it would be off the page', async ({ page }) => {
    await clickAt(page, 180, 140);
    await setField(arrange(page).getByLabel('Y', { exact: true }), '5');
    const [, y] = await middleOf(page, turnHandle(page));
    expect(y).toBeGreaterThan(85);
  });
});

test.describe('an angle typed in the Arrange controls', () => {
  test('turns a shape to it about its middle, and shows the angle it has', async ({ page }) => {
    await clickAt(page, 428, 185);
    await expect(angleField(page)).toHaveValue('45');
    await clickAt(page, 180, 140);
    await expect(angleField(page)).toHaveValue('0');

    await setField(angleField(page), '90');
    expect(await object<ShapeObject>(page, 'o1')).toEqual({ ...lesson().pages[0]!.objects[0], x: 220, y: 60, rotation: 90 });
    expect(await drawnTurned(page, 'o1')).toBe(90);
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Turn (⌘Z)');

    // Any number is taken, and shown as the angle it comes to.
    await setField(angleField(page), '-30');
    await expect(angleField(page)).toHaveValue('330');
    await setField(angleField(page), '0');
    expect(await object<ShapeObject>(page, 'o1')).not.toHaveProperty('rotation');
  });

  test('turns a text box, which keeps its words and its width', async ({ page }) => {
    await clickAt(page, 150, 370);
    await setField(angleField(page), '270');
    expect(await object<TextObject>(page, 'o6')).toMatchObject({ rotation: 270, text: 'Upright words', autoWidth: true });
    expect(await drawnTurned(page, 'o6')).toBe(270);
  });

  test('turns a line to run that way', async ({ page }) => {
    await clickAt(page, 180, 300);
    await expect(angleField(page)).toHaveValue('0');
    await setField(angleField(page), '90');
    expect(await object<ShapeObject>(page, 'o4')).toMatchObject({ x: 180, y: 220, width: 0, height: 160 });
    await expect(angleField(page)).toHaveValue('90');
  });

  test('turns a stroke of ink to it, and shows the angle the stroke has', async ({ page }) => {
    await selectRows(page, 'Ink');
    await expect(angleField(page)).toHaveValue('0');
    await setField(angleField(page), '90');
    await expect(angleField(page)).toHaveValue('90');
    expect(await object<InkObject>(page, 'o5')).toEqual({ ...lesson().pages[0]!.objects[4], rotation: 90 });
    await selectRows(page, 'Ink');
    await setField(angleField(page), '0');
    expect(await object<InkObject>(page, 'o5')).toEqual(lesson().pages[0]!.objects[4]);
  });

  test('a typed width on a turned shape keeps its turned corner where it is', async ({ page }) => {
    await clickAt(page, 428, 185);
    await setField(arrange(page).getByLabel('W', { exact: true }), '200');
    expect(await object<ShapeObject>(page, 'o2')).toMatchObject({ x: 400, y: 100, width: 200, height: 80, rotation: 45 });
  });
});

test.describe('flipping', () => {
  test('is offered for a line and for ink, and not for a rectangle or a text box', async ({ page }) => {
    await clickAt(page, 180, 140);
    await expect(flipButton(page, 'Flip left to right')).toHaveCount(0);
    await clickAt(page, 150, 370);
    await expect(flipButton(page, 'Flip left to right')).toHaveCount(0);
    await clickAt(page, 180, 300);
    await expect(flipButton(page, 'Flip left to right')).toBeVisible();
    await selectRows(page, 'Ink');
    await expect(flipButton(page, 'Flip top to bottom')).toBeVisible();
  });

  test('mirrors a stroke top to bottom as one step, and twice puts it back exactly', async ({ page }) => {
    await selectRows(page, 'Ink');
    await flipButton(page, 'Flip top to bottom').click();
    expect((await object<InkObject>(page, 'o5')).points).toEqual([[320, 340, 0.5], [380, 300, 0.5], [440, 340, 0.5]]);
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Flip (⌘Z)');
    await flipButton(page, 'Flip top to bottom').click();
    expect(await object<InkObject>(page, 'o5')).toEqual(lesson().pages[0]!.objects[4]);
  });

  test('mirrors a slanting line left to right', async ({ page }) => {
    await clickAt(page, 180, 300);
    await setField(arrange(page).getByLabel('H', { exact: true }), '60');
    await flipButton(page, 'Flip left to right').click();
    expect(await object<ShapeObject>(page, 'o4')).toMatchObject({ x: 260, y: 300, width: -160, height: 60 });
  });
});

test.describe('a turned object while teaching', () => {
  test('is drawn turned, is dragged where it is drawn, and goes back when the page is reset', async ({ page }) => {
    await teach(page);
    expect(await drawnTurned(page, 'o2')).toBe(45);
    await dragOnPage(page, [[428, 185], [398, 235]]);
    expect(await drawnTurned(page, 'o2')).toBe(45);
    const before = await middleOf(page, element(page, 'o2'));
    expect(before[0]).toBeCloseTo(398.28, 0);
    expect(before[1]).toBeCloseTo(234.85, 0);
    expect(await object<ShapeObject>(page, 'o2')).toMatchObject({ x: 400, y: 100, rotation: 45, movedInClass: [-30, 50] });

    await page.locator('.strip').getByRole('button', { name: 'Reset page for the next class', exact: true }).click();
    const reset = await object<ShapeObject>(page, 'o2');
    expect(reset).toMatchObject({ x: 400, y: 100, rotation: 45 });
    expect(reset).not.toHaveProperty('movedInClass');
    const after = await middleOf(page, element(page, 'o2'));
    expect(after[0]).toBeCloseTo(428.28, 0);
    expect(after[1]).toBeCloseTo(184.85, 0);
  });

  test('a turned button still fires, and shows its turned answer', async ({ page }) => {
    await teach(page);
    await expect(element(page, 'o3')).toBeHidden();
    await clickAt(page, 428, 185);
    await expect(element(page, 'o3')).toBeVisible();
    expect(await drawnTurned(page, 'o3')).toBe(90);
  });
});
