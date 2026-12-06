import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { Lesson, LessonObject, PolygonObject } from '../../src/format';
import { regularPolygon } from '../../src/model';
import { fakeDisk, readDiskFile, saveToDisk } from './helpers/disk';
import { dragOnPage, expectTool, layerGroup, openLessonFile, placeOf, pointOnScreen, prep, rowsIn, selectRows, selectedIds, setField, swatch, teach, undoButton } from './helpers/page';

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
const polygonNow = async (page: Page, name = 'Polygons'): Promise<PolygonObject> => (await objectsNow(page, name)).find((object) => object.id === 'o1') as PolygonObject;

/** The name of a lesson that was started in the window and not opened from a file. */
const NEW = 'Untitled Lesson';

/** Corners with each number to the nearest point, for a drag made with the mouse, which lands between points. */
const rounded = (points: ReadonlyArray<readonly [number, number]>): number[][] => points.map(([x, y]) => [Math.round(x), Math.round(y)]);

/** The corners a polygon's element is drawn through, in page points, to the nearest point. */
async function cornersOf(element: Locator): Promise<number[][]> {
  return element.evaluate((drawn: HTMLElement) => {
    const [left, top] = [parseFloat(drawn.style.left), parseFloat(drawn.style.top)];
    const points = drawn.querySelector('polygon')!.getAttribute('points')!;
    return points.split(' ').map((pair) => pair.split(',').map(Number)).map(([x, y]) => [Math.round(left + x!), Math.round(top + y!)]);
  });
}

/** The corners a polygon is drawn through, by its id. */
const drawnCorners = (page: Page, id: string): Promise<number[][]> => cornersOf(drawn(page, id));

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

/** Polygons saved on the page, not counting one that is being drawn. */
const polygonsOnPage = (page: Page) => page.locator('.op-polygon:not(.op-shape-preview)');
/** The polygon being drawn, before it is part of the lesson. */
const preview = (page: Page) => page.locator('.op-polygon.op-shape-preview');
/** A kind of thing the Shape tool draws, among its buttons. */
const kindButton = (page: Page, name: string) => page.getByRole('group', { name: 'Shape kind' }).getByRole('button', { name, exact: true });
/** The control for how many sides a polygon is drawn with. */
const sides = (page: Page) => page.getByRole('group', { name: 'Polygon sides' });

/** How long each side of a polygon is, in order. */
const sideLengths = (points: ReadonlyArray<readonly [number, number]>): number[] =>
  points.map(([x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % points.length]!;
    return Math.hypot(nextX - x, nextY - y);
  });

/** The box around some corners, with its edges as they are and its size to a hundredth of a point. */
function boxAround(points: ReadonlyArray<readonly [number, number]>) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return { left, top, width: Math.round((Math.max(...xs) - left) * 100) / 100, height: Math.round((Math.max(...ys) - top) * 100) / 100 };
}

test.describe('the Shape tool draws a polygon with equal sides', () => {
  test('offers Polygon among its kinds, with five sides to begin with, from 3 to 12', async ({ page }) => {
    await page.keyboard.press('u');
    await expect(sides(page)).toHaveCount(0);
    await kindButton(page, 'Polygon').click();
    await expect(kindButton(page, 'Polygon')).toHaveAttribute('aria-pressed', 'true');
    await expect(kindButton(page, 'Rectangle')).toHaveAttribute('aria-pressed', 'false');
    await expect(sides(page).getByRole('status')).toHaveText('5');

    for (let count = 4; count >= 3; count--) await sides(page).getByRole('button', { name: 'Fewer sides' }).click();
    await expect(sides(page).getByRole('status')).toHaveText('3');
    await expect(sides(page).getByRole('button', { name: 'Fewer sides' })).toBeDisabled();
    for (let count = 4; count <= 12; count++) await sides(page).getByRole('button', { name: 'More sides' }).click();
    await expect(sides(page).getByRole('status')).toHaveText('12');
    await expect(sides(page).getByRole('button', { name: 'More sides' })).toBeDisabled();

    // Another kind has no sides to choose.
    await kindButton(page, 'Ellipse').click();
    await expect(sides(page)).toHaveCount(0);
  });

  test('a drag draws one fitted to the box dragged, standing on a side, and leaves it selected with Select active', async ({ page }) => {
    await page.keyboard.press('u');
    await kindButton(page, 'Polygon').click();
    await dragOnPage(page, [[100, 100], [300, 250]]);
    await expectTool(page, 'Select');
    await expect(polygonsOnPage(page)).toHaveCount(1);
    await expect(preview(page)).toHaveCount(0);
    expect(await selectedIds(page)).toEqual(['o1']);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Add Polygon/);

    const saved = await polygonNow(page, NEW);
    expect(saved).toMatchObject({ type: 'polygon', layer: 'middle', fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 });
    expect(saved.points).toHaveLength(5);
    const box = boxAround(saved.points);
    for (const [side, wanted] of [['left', 100], ['top', 100], ['width', 200], ['height', 150]] as const) expect(Math.abs(box[side] - wanted), side).toBeLessThan(1);
    // Exactly the five corners of a pentagon in that box, each on the hundredths.
    expect(saved.points).toEqual(regularPolygon(5, box));
    expect(saved.points[0]![1]).toBe(box.top);
  });

  test('draws as many sides as are chosen, in the look chosen, and keeps both for the next one', async ({ page }) => {
    await page.keyboard.press('u');
    await kindButton(page, 'Polygon').click();
    await sides(page).getByRole('button', { name: 'More sides' }).click();
    await swatch(page, 'Fill', 'Pale yellow').click();
    await dragOnPage(page, [[100, 100], [300, 250]]);
    await page.keyboard.press('u');
    await expect(kindButton(page, 'Polygon')).toHaveAttribute('aria-pressed', 'true');
    await expect(sides(page).getByRole('status')).toHaveText('6');
    await dragOnPage(page, [[350, 300], [450, 400]]);
    const [first, second] = (await objectsNow(page, NEW)) as PolygonObject[];
    expect([first!.points.length, second!.points.length]).toEqual([6, 6]);
    expect([first!.fill, second!.fill]).toEqual(['#fdf0c4', '#fdf0c4']);
  });

  test('shows it while it is being drawn, and what is saved is what was shown', async ({ page }) => {
    await page.keyboard.press('u');
    await kindButton(page, 'Polygon').click();
    await sides(page).getByRole('button', { name: 'Fewer sides' }).click();
    await dragOnPage(page, [[100, 100], [300, 250]], { release: false });
    await expect(preview(page)).toHaveCount(1);
    expect(await cornersOf(preview(page))).toEqual([[100, 100], [300, 100], [300, 250], [100, 250]]);
    await page.mouse.up();
    await expect(preview(page)).toHaveCount(0);
    expect(await drawnCorners(page, 'o1')).toEqual([[100, 100], [300, 100], [300, 250], [100, 250]]);
  });

  test('holding Shift draws one whose sides are all the same length, and Shift can be pressed or let go with the pointer still', async ({ page }) => {
    await page.keyboard.press('u');
    await kindButton(page, 'Polygon').click();
    await sides(page).getByRole('button', { name: 'Fewer sides' }).click();
    // Four sides: free, it is the box dragged. With Shift it is a square as big as the further way.
    await dragOnPage(page, [[100, 100], [300, 250]], { release: false });
    expect(await cornersOf(preview(page))).toEqual([[100, 100], [300, 100], [300, 250], [100, 250]]);
    await page.keyboard.down('Shift');
    await expect.poll(() => cornersOf(preview(page))).toEqual([[100, 100], [300, 100], [300, 300], [100, 300]]);
    await page.keyboard.up('Shift');
    await expect.poll(() => cornersOf(preview(page))).toEqual([[100, 100], [300, 100], [300, 250], [100, 250]]);
    await page.keyboard.down('Shift');
    await expect.poll(() => cornersOf(preview(page))).toEqual([[100, 100], [300, 100], [300, 300], [100, 300]]);
    await page.mouse.up();
    await page.keyboard.up('Shift');
    expect(await drawnCorners(page, 'o1')).toEqual([[100, 100], [300, 100], [300, 300], [100, 300]]);

    // Seven sides with Shift held throughout: every side the same length.
    await page.keyboard.press('u');
    for (let count = 5; count <= 7; count++) await sides(page).getByRole('button', { name: 'More sides' }).click();
    await dragOnPage(page, [[350, 100], [500, 130]], { shift: true });
    const heptagon = (await objectsNow(page, NEW))[1] as PolygonObject;
    const lengths = sideLengths(heptagon.points);
    expect(lengths).toHaveLength(7);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThan(0.03);
  });

  test('cannot be drawn past the edge of the page, with Shift or without', async ({ page }) => {
    await page.keyboard.press('u');
    await kindButton(page, 'Polygon').click();
    await dragOnPage(page, [[500, 100], [700, 250]]);
    const free = await polygonNow(page, NEW);
    expect(Math.max(...free.points.map(([x]) => x))).toBe(612);

    await page.keyboard.press('u');
    await sides(page).getByRole('button', { name: 'Fewer sides' }).click();
    await dragOnPage(page, [[500, 300], [700, 600]], { shift: true });
    const square = (await objectsNow(page, NEW))[1] as PolygonObject;
    // 112 points of room to the right of 500: a square can be no bigger.
    expect(square.points).toEqual([[500, 300], [612, 300], [612, 412], [500, 412]]);
  });

  test('a click without a drag draws nothing', async ({ page }) => {
    await page.keyboard.press('u');
    await kindButton(page, 'Polygon').click();
    await page.mouse.click(...(await pointOnScreen(page, 200, 200)));
    await expect(polygonsOnPage(page)).toHaveCount(0);
    await expect(preview(page)).toHaveCount(0);
    await expectTool(page, 'Shape');
    await expect(undoButton(page)).toBeDisabled();
  });

  test('Esc part-way draws nothing, and so does another tool chosen part-way', async ({ page }) => {
    await page.keyboard.press('u');
    await kindButton(page, 'Polygon').click();
    await dragOnPage(page, [[100, 100], [300, 250]], { release: false });
    await expect(preview(page)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(preview(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(polygonsOnPage(page)).toHaveCount(0);
    // Esc was for the drawing alone: the Shape tool is still in hand.
    await expectTool(page, 'Shape');

    await dragOnPage(page, [[100, 100], [300, 250]], { release: false });
    await page.keyboard.press('b');
    await expect(preview(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(polygonsOnPage(page)).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('a key that changes the page while one is being drawn drops it, and then does what it does', async ({ page }) => {
    await page.keyboard.press('u');
    await kindButton(page, 'Polygon').click();
    await dragOnPage(page, [[100, 100], [200, 200]]);
    await expect(polygonsOnPage(page)).toHaveCount(1);
    await page.keyboard.press('u');
    await dragOnPage(page, [[300, 300], [400, 400]], { release: false });
    await expect(preview(page)).toHaveCount(1);
    await page.keyboard.press('Meta+z');
    // The first polygon is undone, and the one being drawn is dropped.
    await expect(preview(page)).toHaveCount(0);
    await expect(polygonsOnPage(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(polygonsOnPage(page)).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('is not offered as a kind for a selected rectangle to become', async ({ page }) => {
    await page.keyboard.press('u');
    await dragOnPage(page, [[100, 100], [300, 250]]);
    await expectTool(page, 'Select');
    await expect(kindButton(page, 'Rectangle')).toHaveAttribute('aria-pressed', 'true');
    await expect(kindButton(page, 'Polygon')).toHaveCount(0);
    await expect(sides(page)).toHaveCount(0);
  });
});

test.describe('while teaching, the Shape tool draws a polygon with equal sides', () => {
  test('from the tool strip, onto the class layer, with the tool left in hand, and Reset Page takes it away', async ({ page }) => {
    await teach(page);
    await page.keyboard.press('u');
    await kindButton(page, 'Polygon').click();
    await expect(sides(page).getByRole('status')).toHaveText('5');
    await sides(page).getByRole('button', { name: 'Fewer sides' }).click();
    await sides(page).getByRole('button', { name: 'Fewer sides' }).click();
    await dragOnPage(page, [[100, 100], [300, 250]]);
    await expectTool(page, 'Shape');
    await expect(polygonsOnPage(page)).toHaveCount(1);
    expect(await drawnCorners(page, 'o1')).toEqual([[200, 100], [300, 250], [100, 250]]);
    expect(await objectsNow(page, NEW)).toMatchObject([{ type: 'polygon', layer: 'class' }]);

    // Dragged with the Select tool, it really moves: it was never prepared anywhere.
    await page.keyboard.press('v');
    await dragOnPage(page, [[200, 200], [250, 240]]);
    expect(await drawnCorners(page, 'o1')).toEqual([[250, 140], [350, 290], [150, 290]]);

    await prep(page);
    expect(await rowsIn(page, 'Class')).toEqual(['Polygon']);
    await expect(layerGroup(page, 'Class')).toBeVisible();
    await teach(page);
    await page.getByRole('button', { name: 'Reset page for the next class' }).click();
    await expect(polygonsOnPage(page)).toHaveCount(0);
  });
});
