import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { Lesson, LessonObject, PolygonObject } from '../../src/format';
import { fakeDisk, readDiskFile, saveToDisk } from './helpers/disk';
import { dragOnPage, openLessonFile, placeOf, pointOnScreen, prep, selectRows, selectedIds, setField, swatch, teach, undoButton } from './helpers/page';

/**
 * Polygons on a page: how one is drawn and picked up, how it is worked on as
 * a rectangle is, and the two ways one is drawn with the Shape tool.
 */

/** A lesson of one blank Letter page that holds these objects. */
function lessonWith(objects: LessonObject[]): Lesson {
  return { format: 'openpresent', formatVersion: 2, title: 'Polygons', pages: [{ id: 'p1', size: [612, 792], background: null, objects }] };
}

const polygon = (id: string, points: Array<[number, number]>, fields: Partial<PolygonObject> = {}): PolygonObject => ({
  id, type: 'polygon', layer: 'middle', z: Number(id.slice(1)), points, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 2, ...fields,
});

/** A triangle with a right angle at its bottom-left, in a box 200 points by 150 with its corner at 60, 80. */
const TRIANGLE: Array<[number, number]> = [[60, 80], [260, 230], [60, 230]];

/** The element drawn for an object, by its id. */
const drawn = (page: Page, id: string) => page.locator(`[data-object-id="${id}"]`);

/** Where an element is on the page, in points to the nearest one: its left, top, width and height. */
async function boxInPoints(page: Page, id: string): Promise<number[]> {
  const scale = (await placeOf(page, page.locator('.op-surface'))).width / 612;
  const place = await placeOf(page, drawn(page, id));
  return [place.x / scale, place.y / scale, place.width / scale, place.height / scale].map(Math.round);
}

async function open(page: Page, objects: LessonObject[]): Promise<void> {
  await openLessonFile(page, 'Polygons', writeLessonFile({ lesson: lessonWith(objects), assets: new Map() }));
}

/** The objects on the first page of the lesson in the window, read from a saved copy. */
async function objectsNow(page: Page, name = 'Polygons'): Promise<LessonObject[]> {
  await saveToDisk(page);
  return readLessonFile((await readDiskFile(page, `${name}.op`))!).lesson.pages[0]!.objects;
}

/** The polygon `o1` as the lesson in the window has it. */
const polygonNow = async (page: Page): Promise<PolygonObject> => (await objectsNow(page)).find((object) => object.id === 'o1') as PolygonObject;

/** Corners with each number to the nearest point, for a drag made with the mouse, which lands between points. */
const rounded = (points: ReadonlyArray<readonly [number, number]>): number[][] => points.map(([x, y]) => [Math.round(x), Math.round(y)]);

/** The corners a polygon is drawn through, in page points, as its element has them, to the nearest point. */
async function drawnCorners(page: Page, id: string): Promise<number[][]> {
  return drawn(page, id).evaluate((element: HTMLElement) => {
    const [left, top] = [parseFloat(element.style.left), parseFloat(element.style.top)];
    const points = element.querySelector('polygon')!.getAttribute('points')!;
    return points.split(' ').map((pair) => pair.split(',').map(Number)).map(([x, y]) => [Math.round(left + x!), Math.round(top + y!)]);
  });
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
});

test.describe('a polygon on a page', () => {
  test('is drawn through its corners, in its colours, and turned about the middle of the box around them', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE), polygon('o2', [[400, 300], [520, 300], [520, 360], [400, 360]], { fill: null, stroke: '#c0392b', strokeWidth: 3, rotation: 90 })]);
    await expect(page.getByRole('alert')).toHaveCount(0);

    expect(await boxInPoints(page, 'o1')).toEqual([60, 80, 200, 150]);
    const outline = drawn(page, 'o1').locator('polygon');
    await expect(outline).toHaveAttribute('points', '0,0 200,150 0,150');
    await expect(outline).toHaveAttribute('fill', '#d6ecf3');
    await expect(outline).toHaveAttribute('stroke', '#0b6e8f');
    await expect(outline).toHaveAttribute('stroke-width', '2');

    // A box 120 by 60 about 460, 330, on its side: 60 by 120 about the same middle.
    expect(await boxInPoints(page, 'o2')).toEqual([430, 270, 60, 120]);
    await expect(drawn(page, 'o2').locator('polygon')).toHaveAttribute('fill', 'none');
  });

  test('is picked up where it is drawn, its inside included, and not by the empty part of the box around it', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE, { fill: null })]);
    // Inside the triangle, though it has no fill.
    await page.mouse.click(...(await pointOnScreen(page, 100, 200)));
    expect(await selectedIds(page)).toEqual(['o1']);
    // In its box, above its slanting side.
    await page.mouse.click(...(await pointOnScreen(page, 220, 100)));
    expect(await selectedIds(page)).toEqual([]);
    // On its outline.
    await page.mouse.click(...(await pointOnScreen(page, 160, 155)));
    expect(await selectedIds(page)).toEqual(['o1']);
  });

  test('that is turned is picked up where it is drawn', async ({ page }) => {
    // Upside down, the right angle is at the top-right of the same box.
    await open(page, [polygon('o1', TRIANGLE, { rotation: 180 })]);
    await page.mouse.click(...(await pointOnScreen(page, 100, 200)));
    expect(await selectedIds(page)).toEqual([]);
    await page.mouse.click(...(await pointOnScreen(page, 220, 100)));
    expect(await selectedIds(page)).toEqual(['o1']);
  });

  test('with no fill and no outline shows faintly where it is while preparing, and can still be picked up', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE, { fill: null, stroke: null })]);
    await expect(drawn(page, 'o1')).toHaveClass(/is-invisible/);
    await page.mouse.click(...(await pointOnScreen(page, 100, 200)));
    expect(await selectedIds(page)).toEqual(['o1']);
  });
});

test.describe('a polygon, worked on as a rectangle is', () => {
  test('is selected by a click, dragged, nudged, and deleted', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE)]);
    await dragOnPage(page, [[100, 200], [200, 300]]);
    expect(await selectedIds(page)).toEqual(['o1']);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Move/);
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('ArrowUp');
    const moved = await polygonNow(page);
    expect(rounded(moved.points)).toEqual([[170, 179], [370, 329], [170, 329]]);
    // Every corner is saved to a hundredth of a point.
    for (const number of moved.points.flat()) expect(Math.round(number * 100) / 100).toBe(number);

    await page.keyboard.press('Backspace');
    await expect(page.locator('.op-polygon')).toHaveCount(0);
    await page.keyboard.press('Meta+z');
    await expect(page.locator('.op-polygon')).toHaveCount(1);
  });

  test('has the eight handles of its box and its turning handle, and a corner dragged scales its corners, shown as it goes', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE)]);
    await page.mouse.click(...(await pointOnScreen(page, 100, 200)));
    await expect(page.locator('.op-handle')).toHaveCount(8);
    await expect(page.locator('.op-turn-handle')).toHaveCount(1);

    await dragOnPage(page, [[260, 230], [460, 380]], { release: false });
    // While the handle is held, the page shows what letting go would save.
    await expect.poll(() => drawnCorners(page, 'o1')).toEqual([[60, 80], [460, 380], [60, 380]]);
    await page.mouse.up();
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Resize/);
    expect(rounded((await polygonNow(page)).points)).toEqual([[60, 80], [460, 380], [60, 380]]);

    // Esc part-way puts it back, and nothing is saved.
    await dragOnPage(page, [[460, 380], [300, 300]], { release: false });
    await expect.poll(() => drawnCorners(page, 'o1')).toEqual([[60, 80], [300, 300], [60, 300]]);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect.poll(() => drawnCorners(page, 'o1')).toEqual([[60, 80], [460, 380], [60, 380]]);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Resize/);
  });

  test('keeps its proportions while Shift is held on a corner, and saves what it shows when Shift is pressed or let go with the pointer still', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE)]);
    await page.mouse.click(...(await pointOnScreen(page, 100, 200)));
    // Dragged free, then Shift pressed with the pointer where it is.
    await dragOnPage(page, [[260, 230], [360, 240]], { release: false });
    await expect.poll(() => drawnCorners(page, 'o1')).toEqual([[60, 80], [360, 240], [60, 240]]);
    await page.keyboard.down('Shift');
    await expect.poll(() => drawnCorners(page, 'o1')).toEqual([[60, 80], [360, 305], [60, 305]]);
    await page.mouse.up();
    await page.keyboard.up('Shift');
    expect(rounded((await polygonNow(page)).points)).toEqual([[60, 80], [360, 305], [60, 305]]);

    // And the other way: Shift let go with the pointer still, which dragOnPage does before it returns.
    await page.keyboard.press('Meta+z');
    await dragOnPage(page, [[260, 230], [360, 240]], { shift: true, release: false });
    await expect.poll(() => drawnCorners(page, 'o1')).toEqual([[60, 80], [360, 240], [60, 240]]);
    await page.mouse.up();
    expect(rounded((await polygonNow(page)).points)).toEqual([[60, 80], [360, 240], [60, 240]]);
  });

  test('is sized by typed numbers, turned to a typed angle, and flipped both ways, twice exactly back', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE)]);
    await page.mouse.click(...(await pointOnScreen(page, 100, 200)));
    const arrange = page.getByRole('region', { name: 'Arrange' });
    await expect(arrange.getByLabel('X', { exact: true })).toHaveValue('60');
    await expect(arrange.getByLabel('H', { exact: true })).toHaveValue('150');
    await setField(arrange.getByLabel('W', { exact: true }), '100');
    expect((await polygonNow(page)).points).toEqual([[60, 80], [160, 230], [60, 230]]);

    await arrange.getByRole('button', { name: 'Flip left to right' }).click();
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Flip/);
    expect((await polygonNow(page)).points).toEqual([[160, 80], [60, 230], [160, 230]]);
    await arrange.getByRole('button', { name: 'Flip left to right' }).click();
    await arrange.getByRole('button', { name: 'Flip top to bottom' }).click();
    expect((await polygonNow(page)).points).toEqual([[60, 230], [160, 80], [60, 80]]);
    await arrange.getByRole('button', { name: 'Flip top to bottom' }).click();
    expect((await polygonNow(page)).points).toEqual([[60, 80], [160, 230], [60, 230]]);

    await setField(arrange.getByLabel('Angle'), '90');
    // Its corners are as they were: only the angle is saved.
    expect(await polygonNow(page)).toMatchObject({ points: [[60, 80], [160, 230], [60, 230]], rotation: 90 });
    // On its side about 110, 155.
    expect(await boxInPoints(page, 'o1')).toEqual([35, 105, 150, 100]);
  });

  test('is turned by its handle, about its middle, with its corners left where they were', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE)]);
    await page.mouse.click(...(await pointOnScreen(page, 100, 200)));
    const handle = (await page.locator('.op-turn-handle').boundingBox())!;
    // From straight above its middle to level with it on the right: a quarter turn.
    const middle = await pointOnScreen(page, 160, 155);
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.keyboard.down('Shift');
    await page.mouse.move(middle[0] + 150, middle[1] - 150, { steps: 3 });
    await page.mouse.move(middle[0] + 200, middle[1], { steps: 3 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Turn/);
    expect(await polygonNow(page)).toEqual(polygon('o1', TRIANGLE, { rotation: 90 }));
  });

  test('is duplicated, and dragged as a copy with Option held', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE)]);
    await page.mouse.click(...(await pointOnScreen(page, 100, 200)));
    await page.keyboard.press('Meta+d');
    await expect(page.locator('.op-polygon')).toHaveCount(2);
    expect(await selectedIds(page)).toEqual(['o2']);
    await page.keyboard.down('Alt');
    await dragOnPage(page, [[110, 210], [310, 410]]);
    await page.keyboard.up('Alt');
    await expect(page.locator('.op-polygon')).toHaveCount(3);
    const objects = (await objectsNow(page)) as PolygonObject[];
    expect(objects.map((object) => rounded(object.points)[0])).toEqual([[60, 80], [70, 90], [270, 290]]);
  });

  test('is grouped with a rectangle, and then picked up with it', async ({ page }) => {
    const box: LessonObject = { id: 'o2', type: 'shape', shape: 'rect', layer: 'middle', z: 2, x: 400, y: 300, width: 100, height: 50, fill: '#fdf0c4', stroke: null, strokeWidth: 0 } as LessonObject;
    await open(page, [polygon('o1', TRIANGLE), box]);
    await page.keyboard.press('Meta+a');
    await page.keyboard.press('Meta+g');
    await page.mouse.click(...(await pointOnScreen(page, 500, 100)));
    await expect.poll(() => selectedIds(page)).toEqual([]);
    await page.mouse.click(...(await pointOnScreen(page, 100, 200)));
    await expect.poll(() => selectedIds(page)).toEqual(['o1', 'o2']);
  });

  test('is dragged while teaching, which keeps where it was prepared, unless it is locked', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE)]);
    await teach(page);
    await dragOnPage(page, [[100, 200], [160, 240]]);
    const moved = await polygonNow(page);
    expect(moved.points).toEqual(TRIANGLE);
    expect(rounded([moved.movedInClass!])).toEqual([[60, 40]]);

    // Locked, it stays where it is.
    await prep(page);
    await page.getByRole('complementary', { name: 'Layers' }).getByRole('button', { name: 'Locked', exact: true }).click();
    await teach(page);
    await dragOnPage(page, [[160, 240], [300, 400]]);
    expect((await polygonNow(page)).movedInClass).toEqual(moved.movedInClass);
  });

  test('can be a button: tapped while teaching, it shows what it is set to show', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE, { onTap: { toggle: ['o2'] }, locked: true }), polygon('o2', [[300, 400], [400, 400], [350, 480]], { hidden: true })]);
    await teach(page);
    await expect(drawn(page, 'o2')).toBeHidden();
    await page.mouse.click(...(await pointOnScreen(page, 100, 200)));
    await expect(drawn(page, 'o2')).toBeVisible();
  });
});

test.describe('a polygon copied to another lesson', () => {
  test('arrives as it was: its corners, its colours and its angle', async ({ page, context }) => {
    const objects = [polygon('o1', TRIANGLE, { rotation: 15 }), polygon('o2', [[300, 400], [400, 400], [350, 480], [320.25, 430.75]], { fill: null })];
    await open(page, objects);
    await page.keyboard.press('Meta+a');
    expect(await selectedIds(page)).toEqual(['o1', 'o2']);
    await page.keyboard.press('ControlOrMeta+c');

    const second = await context.newPage();
    await fakeDisk(second);
    await second.goto('./');
    await expect(second.locator('header .name')).toHaveText('Untitled Lesson');
    await second.keyboard.press('ControlOrMeta+v');
    await expect(second.locator('.op-polygon')).toHaveCount(2);
    expect(await objectsNow(second, 'Untitled Lesson')).toEqual(objects.map((object, z) => ({ ...object, z })));
  });
});

test.describe('the Shape controls, with a polygon selected', () => {
  const BOX: LessonObject = { id: 'o2', type: 'shape', shape: 'rect', layer: 'middle', z: 2, x: 400, y: 300, width: 100, height: 50, fill: '#fdf0c4', stroke: null, strokeWidth: 0 } as LessonObject;

  test('show its fill, its outline and how wide that is, and set them', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE)]);
    const shape = page.getByRole('region', { name: 'Shape' });
    await expect(shape).toHaveCount(0);
    await page.mouse.click(...(await pointOnScreen(page, 100, 200)));
    await expect(swatch(page, 'Fill', 'Pale blue')).toHaveAttribute('aria-pressed', 'true');
    await expect(swatch(page, 'Outline', 'Blue')).toHaveAttribute('aria-pressed', 'true');
    await expect(shape.getByLabel('Width')).toHaveValue('2');

    await swatch(page, 'Fill', 'Pale yellow').click();
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Change Shape/);
    await swatch(page, 'Outline', 'None').click();
    await setField(shape.getByLabel('Width'), '4.5');
    expect(await polygonNow(page)).toEqual(polygon('o1', TRIANGLE, { fill: '#fdf0c4', stroke: null, strokeWidth: 4.5 }));
    await expect(drawn(page, 'o1').locator('polygon')).toHaveAttribute('fill', '#fdf0c4');
  });

  test('offer no kind of shape for it to become, and no label', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE), BOX]);
    await selectRows(page, 'Polygon');
    const shape = page.getByRole('region', { name: 'Shape' });
    await expect(shape.getByText('Fill')).toBeVisible();
    await expect(shape.getByRole('group', { name: 'Shape kind' })).toHaveCount(0);
    await expect(shape.getByLabel('Label')).toHaveCount(0);
    // A rectangle has both.
    await selectRows(page, 'Rectangle');
    await expect(shape.getByRole('group', { name: 'Shape kind' })).toBeVisible();
    await expect(shape.getByLabel('Label')).toBeVisible();
  });

  test('set the fill of a polygon and a rectangle selected together, as one step to undo', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE), BOX]);
    await selectRows(page, 'Polygon', 'Rectangle');
    await swatch(page, 'Fill', 'Pale purple').click();
    expect((await objectsNow(page)).map((object) => (object as PolygonObject).fill)).toEqual(['#e9e2f5', '#e9e2f5']);
    await page.keyboard.press('Meta+z');
    expect((await objectsNow(page)).map((object) => (object as PolygonObject).fill)).toEqual(['#d6ecf3', '#fdf0c4']);
  });

  test('make a rectangle selected with a polygon into an ellipse, and leave the polygon a polygon', async ({ page }) => {
    await open(page, [polygon('o1', TRIANGLE), BOX]);
    await selectRows(page, 'Polygon', 'Rectangle');
    await page.getByRole('region', { name: 'Shape' }).getByRole('button', { name: 'Ellipse' }).click();
    const [first, second] = await objectsNow(page);
    expect(first).toEqual(polygon('o1', TRIANGLE));
    expect(second).toMatchObject({ type: 'shape', shape: 'ellipse' });
  });
});
