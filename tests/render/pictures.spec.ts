import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { addAsset, writeLessonFile } from '../../src/format';
import type { AssetMap, ImageObject, Lesson } from '../../src/format';
import { quartersPng, ringSvg } from '../helpers/picture-files';
import { fakeDisk } from './helpers/disk';
import { openLessonFile, picturesDrawn, placeOf } from './helpers/page';

/**
 * Pictures on a page: how one is drawn, the three ways one is added, and
 * what happens when its file is missing or cannot be drawn.
 */

/** A lesson of one blank Letter page that holds these pictures. */
function lessonWith(objects: ImageObject[]): Lesson {
  return { format: 'openpresent', formatVersion: 2, title: 'Pictures', pages: [{ id: 'p1', size: [612, 792], background: null, objects }] };
}

const picture = (id: string, asset: string, fields: Partial<ImageObject> = {}): ImageObject => ({
  id, type: 'image', layer: 'middle', z: Number(id.slice(1)), x: 60, y: 80, width: 200, height: 150, asset, ...fields,
});

/** The element drawn for an object, by its id. */
const drawn = (page: Page, id: string) => page.locator(`[data-object-id="${id}"]`);

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
});

test.describe('a picture on a page', () => {
  test('is drawn from its file in the lesson, stretched to its box, and turned with it', async ({ page }) => {
    const assets: AssetMap = new Map();
    const png = await addAsset(assets, quartersPng(), 'png');
    const lesson = lessonWith([picture('o1', png), picture('o2', png, { x: 420, y: 300, width: 80, height: 120, rotation: 90 })]);
    await openLessonFile(page, 'Pictures', writeLessonFile({ lesson, assets }));
    await picturesDrawn(page, 2);
    await expect(page.getByRole('alert')).toHaveCount(0);

    const scale = (await placeOf(page, page.locator('.op-surface'))).width / 612;
    const first = await placeOf(page, drawn(page, 'o1'));
    expect([first.x / scale, first.y / scale, first.width / scale, first.height / scale].map(Math.round)).toEqual([60, 80, 200, 150]);
    // The file is 40 pixels by 30, whatever size it is drawn at.
    expect(await drawn(page, 'o1').locator('img').evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([40, 30]);
    await expect(drawn(page, 'o1')).toHaveAttribute('data-asset', png);

    // Turned a quarter turn about its corner, it covers a box as wide as it is tall, to the left of that corner.
    const second = await placeOf(page, drawn(page, 'o2'));
    expect([second.x / scale, second.y / scale, second.width / scale, second.height / scale].map(Math.round)).toEqual([300, 300, 120, 80]);
  });

  test('is drawn as a picture when it is an SVG, never as part of the page, so nothing in it can run', async ({ page }) => {
    const assets: AssetMap = new Map();
    // An SVG that would mark the window if anything in it ran.
    const hostile = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" onload="top.__ran = 1">' +
        '<script>top.__ran = 1</script><rect width="120" height="80" fill="#c0392b"/></svg>',
    );
    const ring = await addAsset(assets, ringSvg(), 'svg');
    const bad = await addAsset(assets, hostile, 'svg');
    const lesson = lessonWith([picture('o1', ring, { width: 120, height: 80 }), picture('o2', bad, { y: 300, width: 120, height: 80 })]);
    await openLessonFile(page, 'Pictures', writeLessonFile({ lesson, assets }));
    await picturesDrawn(page, 2);

    await expect(page.locator('.op-image svg')).toHaveCount(0);
    expect(await drawn(page, 'o1').locator('img').evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([120, 80]);
    expect(await page.evaluate(() => (window as unknown as { __ran?: number }).__ran)).toBeUndefined();
  });

  test('whose file is missing opens with a warning, and is drawn as an empty box of its size', async ({ page }) => {
    const lesson = lessonWith([picture('o1', 'assets/0a1b2c.png')]);
    await openLessonFile(page, 'Pictures', writeLessonFile({ lesson, assets: new Map() }));
    await expect(page.getByRole('alert')).toContainText('A picture (assets/0a1b2c.png) is missing from this lesson file.');

    await expect(drawn(page, 'o1')).toHaveClass(/is-empty/);
    await expect(drawn(page, 'o1').locator('img')).toHaveCount(0);
    const scale = (await placeOf(page, page.locator('.op-surface'))).width / 612;
    const box = await placeOf(page, drawn(page, 'o1'));
    expect([box.x / scale, box.y / scale, box.width / scale, box.height / scale].map(Math.round)).toEqual([60, 80, 200, 150]);
    // It can still be picked up, to be moved or deleted.
    await drawn(page, 'o1').click();
    await expect(drawn(page, 'o1')).toHaveClass(/is-selected/);
  });

  test('whose file cannot be drawn is an empty box too', async ({ page }) => {
    const assets: AssetMap = new Map();
    const broken = await addAsset(assets, new TextEncoder().encode('This is not a picture.'), 'png');
    const unknown = await addAsset(assets, quartersPng(), 'tiff');
    const lesson = lessonWith([picture('o1', broken), picture('o2', unknown, { y: 300 })]);
    await openLessonFile(page, 'Pictures', writeLessonFile({ lesson, assets }));

    await expect(drawn(page, 'o1')).toHaveClass(/is-empty/);
    await expect(drawn(page, 'o2')).toHaveClass(/is-empty/);
    await expect(page.locator('.op-image img')).toHaveCount(0);
  });
});
