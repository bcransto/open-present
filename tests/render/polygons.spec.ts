import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { writeLessonFile } from '../../src/format';
import type { Lesson, LessonObject, PolygonObject } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { openLessonFile, placeOf, pointOnScreen, selectedIds } from './helpers/page';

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
