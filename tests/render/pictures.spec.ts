import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { addAsset, pictureTypeOf, readLessonFile, writeLessonFile } from '../../src/format';
import type { AssetMap, ImageObject, Lesson, LessonObject } from '../../src/format';
import { flatPng, quartersPng, ringSvg } from '../helpers/picture-files';
import { fakeDisk, readDiskFile, saveToDisk, storedCopies } from './helpers/disk';
import { addPictureFile, openLessonFile, picturesDrawn, placeOf, pointOnScreen, redoButton, selectedIds, teach, undoButton } from './helpers/page';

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

/** The four flat colours of the test picture, as its file has them: red and green above, blue and yellow below. */
const QUARTERS = { red: [192, 57, 43], green: [30, 123, 52], blue: [11, 110, 143], yellow: [242, 194, 48] } as const;

/** Which of the test picture's colours is drawn at a place on the page in view, in points, or the colour itself if it is none of them. */
async function colourAt(page: Page, x: number, y: number): Promise<string> {
  const [left, top] = await pointOnScreen(page, x, y);
  const shot = await page.screenshot({ clip: { x: Math.round(left), y: Math.round(top), width: 1, height: 1 } });
  const [red, green, blue] = await page.evaluate(async (png) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const canvas = new OffscreenCanvas(1, 1).getContext('2d')!;
    canvas.drawImage(bitmap, 0, 0);
    return [...canvas.getImageData(0, 0, 1, 1).data];
  }, shot.toString('base64'));
  const near = Object.entries(QUARTERS).find(([, colour]) => Math.abs(colour[0] - red!) + Math.abs(colour[1] - green!) + Math.abs(colour[2] - blue!) < 12);
  return near ? near[0] : `rgb(${red}, ${green}, ${blue})`;
}

/**
 * The colours drawn in the four quarters of a rectangle of the page in view, given in points as its
 * left, top, width and height: top-left, top-right, bottom-left, bottom-right. Each is read a quarter
 * of the way in from its corner, clear of the middle and of any handle on a corner or a side.
 */
async function quartersDrawn(page: Page, [left, top, width, height]: readonly [number, number, number, number]): Promise<string[]> {
  const colours: string[] = [];
  for (const down of [0.25, 0.75]) for (const across of [0.25, 0.75]) colours.push(await colourAt(page, left + width * across, top + height * down));
  return colours;
}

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

  test('whose file was missing is drawn as soon as the lesson has the file, when the same picture is added again', async ({ page }) => {
    // The path its file would have, which is made from what is in it.
    const path = await addAsset(new Map(), quartersPng(), 'png');
    await openLessonFile(page, 'Pictures', writeLessonFile({ lesson: lessonWith([picture('o1', path)]), assets: new Map() }));
    await expect(drawn(page, 'o1')).toHaveClass(/is-empty/);

    await addPictureFile(page, 'quarters.png', quartersPng());
    await picturesDrawn(page, 2);
    await expect(drawn(page, 'o1')).not.toHaveClass(/is-empty/);
    await expect(page.locator('.op-image.is-empty')).toHaveCount(0);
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

/** Saves the lesson in the window, which has not been saved before, and gives back what is in the file. */
async function saved(page: Page): Promise<{ objects: LessonObject[]; files: Record<string, Uint8Array> }> {
  await saveToDisk(page);
  const bytes = (await readDiskFile(page, 'Untitled Lesson.op'))!;
  const files = Object.fromEntries(Object.entries(unzipSync(bytes)).filter(([name]) => name.startsWith('assets/')));
  return { objects: readLessonFile(bytes).lesson.pages[0]!.objects, files };
}

test.describe('the Add Picture button', () => {
  test('adds the chosen picture in the middle of the page, at its own size, selected, as one step to undo', async ({ page }) => {
    await page.getByRole('button', { name: 'Add picture' }).click({ trial: true });
    await addPictureFile(page, 'quarters.png', quartersPng());
    await picturesDrawn(page, 1);
    expect(await selectedIds(page)).toEqual(['o1']);
    await expect(page.locator('.op-viewport')).toHaveAttribute('data-tool', 'select');
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Add Picture/);

    const { objects, files } = await saved(page);
    const [asset] = Object.keys(files);
    // 40 pixels by 30, a pixel to a point, in the middle of a Letter page.
    expect(objects).toEqual([{ id: 'o1', type: 'image', layer: 'middle', z: 0, x: 286, y: 381, width: 40, height: 30, asset }]);
    // The file is kept as it came, under a name made from what is in it.
    expect(asset).toMatch(/^assets\/[0-9a-f]{64}\.png$/);
    expect(Buffer.from(files[asset!]!).equals(Buffer.from(quartersPng()))).toBe(true);

    await undoButton(page).click();
    await expect(page.locator('.op-image')).toHaveCount(0);
    await redoButton(page).click();
    await picturesDrawn(page, 1);
  });

  test('brings a big picture down to fit the page, with half an inch clear all round', async ({ page }) => {
    await addPictureFile(page, 'wide.png', flatPng(1080, 720));
    await picturesDrawn(page, 1);
    expect((await saved(page)).objects[0]).toMatchObject({ x: 36, y: 216, width: 540, height: 360 });
  });

  test('stores a picture once, however many times it is placed', async ({ page }) => {
    await addPictureFile(page, 'quarters.png', quartersPng());
    await picturesDrawn(page, 1);
    // The same picture under another name is still the same picture.
    await addPictureFile(page, 'again.png', quartersPng());
    await picturesDrawn(page, 2);

    const { objects, files } = await saved(page);
    expect(Object.keys(files)).toHaveLength(1);
    const [first, second] = objects as [ImageObject, ImageObject];
    expect(second.asset).toBe(first.asset);
    // The second steps aside from the first, as a paste does, so that both can be seen.
    expect([second.x - first.x, second.y - first.y]).toEqual([10, 10]);
  });

  test('makes a picture over 3,840 pixels on its longer side that size, and keeps it as WebP', async ({ page }) => {
    await addPictureFile(page, 'banner.png', flatPng(4000, 20));
    await picturesDrawn(page, 1);
    expect(await drawn(page, 'o1').locator('img').evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([3840, 19]);

    const { objects, files } = await saved(page);
    const [asset] = Object.keys(files);
    expect(asset).toMatch(/\.webp$/);
    expect(pictureTypeOf(files[asset!]!)).toBe('webp');
    expect(objects[0]).toMatchObject({ width: 540, height: 2.67, asset });
  });

  test('keeps a picture of exactly 3,840 pixels as it came', async ({ page }) => {
    const banner = flatPng(3840, 4);
    await addPictureFile(page, 'banner.png', banner);
    await picturesDrawn(page, 1);
    const { files } = await saved(page);
    expect(Object.keys(files)[0]).toMatch(/\.png$/);
    expect(Buffer.from(Object.values(files)[0]!).equals(Buffer.from(banner))).toBe(true);
  });

  test('never makes an SVG smaller, however big it says it is', async ({ page }) => {
    const poster = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="6000" height="3000"><rect width="6000" height="3000" fill="#0b6e8f"/></svg>');
    await addPictureFile(page, 'poster.svg', poster);
    await picturesDrawn(page, 1);
    const { objects, files } = await saved(page);
    const [asset] = Object.keys(files);
    expect(asset).toMatch(/\.svg$/);
    expect(Buffer.from(files[asset!]!).equals(Buffer.from(poster))).toBe(true);
    expect(objects[0]).toMatchObject({ width: 540, height: 270 });
  });

  test('goes by what is in a file and not by what it is called', async ({ page }) => {
    // A picture with the wrong name is taken for what it is.
    await addPictureFile(page, 'ring.png', ringSvg());
    await picturesDrawn(page, 1);
    await expect(drawn(page, 'o1')).toHaveAttribute('data-asset', /\.svg$/);

    // And a file that is not a picture is refused, whatever it is called.
    await addPictureFile(page, 'notes.png', new TextEncoder().encode('These are my notes.'));
    await expect(page.getByRole('alert')).toContainText('notes.png: This file is not a picture OpenPresent can use. It takes PNG, JPEG, WebP, GIF and SVG pictures.');
    await expect(page.locator('.op-image')).toHaveCount(1);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Add Picture/);
  });

  test('refuses a file that starts like a picture and cannot be drawn', async ({ page }) => {
    await addPictureFile(page, 'torn.png', quartersPng().slice(0, 40));
    await expect(page.getByRole('alert')).toContainText('torn.png: This picture could not be read. The file may be damaged.');
    await expect(page.locator('.op-image')).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('is not there while teaching, and a picture cannot be added then', async ({ page }) => {
    await teach(page);
    await expect(page.getByRole('button', { name: 'Add picture' })).toHaveCount(0);
    // Even if a file reached the chooser, nothing would come of it.
    await addPictureFile(page, 'quarters.png', quartersPng());
    await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Prep' }).click();
    await expect(page.locator('.op-image')).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
  });
});

/**
 * Drops a file on the app at a point on screen, as dragging it in from Finder
 * and letting go there does: the file is carried over the point, then dropped.
 *
 * A made-up drag cannot show the pointer the app asks for on the way over, so
 * that is not checked here.
 *
 * @returns whether the app dealt with the drop itself. If it did not, Chrome would open the file in place of the app.
 */
async function dropFile(page: Page, at: [x: number, y: number], name: string, type: string, bytes: Uint8Array): Promise<boolean> {
  return page.evaluate(
    ([[x, y], fileName, fileType, data]) => {
      const carried = new DataTransfer();
      carried.items.add(new File([new Uint8Array(data)], fileName, { type: fileType }));
      const under = document.elementFromPoint(x, y)!;
      const event = (kind: string): DragEvent => new DragEvent(kind, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: carried });
      const over = event('dragover');
      under.dispatchEvent(over);
      const drop = event('drop');
      under.dispatchEvent(drop);
      return over.defaultPrevented && drop.defaultPrevented;
    },
    [at, name, type, Array.from(bytes)] as const,
  );
}

test.describe('dropping a picture file on the page', () => {
  test('puts the picture with its middle where it was dropped, selected, as one step to undo', async ({ page }) => {
    expect(await dropFile(page, await pointOnScreen(page, 200, 150), 'quarters.png', 'image/png', quartersPng())).toBe(true);
    await picturesDrawn(page, 1);
    expect(await selectedIds(page)).toEqual(['o1']);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Add Picture/);

    const [picture] = (await saved(page)).objects as [ImageObject];
    // The point it was dropped at is where the mouse was, to within what a screen pixel is in points.
    expect(Math.abs(picture.x + 20 - 200)).toBeLessThan(1);
    expect(Math.abs(picture.y + 15 - 150)).toBeLessThan(1);
    expect(picture).toMatchObject({ width: 40, height: 30 });

    await undoButton(page).click();
    await expect(page.locator('.op-image')).toHaveCount(0);
  });

  test('keeps the whole picture on the page when it is dropped near the edge, or on the grey beside the page', async ({ page }) => {
    await dropFile(page, await pointOnScreen(page, 4, 3), 'quarters.png', 'image/png', quartersPng());
    await picturesDrawn(page, 1);
    const beside = await pointOnScreen(page, -8, 300);
    await dropFile(page, beside, 'again.png', 'image/png', quartersPng());
    await picturesDrawn(page, 2);

    const [corner, edge] = (await saved(page)).objects as [ImageObject, ImageObject];
    expect([corner.x, corner.y]).toEqual([0, 0]);
    expect(edge.x).toBe(0);
    expect(Math.abs(edge.y + 15 - 300)).toBeLessThan(1);
  });

  test('refuses a file that is not a picture, with a plain message', async ({ page }) => {
    await dropFile(page, await pointOnScreen(page, 200, 150), 'worksheet.pdf', 'application/pdf', new TextEncoder().encode('%PDF-1.7'));
    await expect(page.getByRole('alert')).toContainText('worksheet.pdf: This file is not a picture OpenPresent can use.');
    await expect(page.locator('.op-image')).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('does nothing while teaching', async ({ page }) => {
    await teach(page);
    expect(await dropFile(page, await pointOnScreen(page, 200, 150), 'quarters.png', 'image/png', quartersPng())).toBe(true);
    await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Prep' }).click();
    await expect(page.locator('.op-image')).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
    // The same drop while preparing is taken.
    await dropFile(page, await pointOnScreen(page, 200, 150), 'quarters.png', 'image/png', quartersPng());
    await picturesDrawn(page, 1);
  });

  test('is not taken anywhere but on the page area, and does not open in place of the app', async ({ page }) => {
    const bar = (await page.locator('header').boundingBox())!;
    expect(await dropFile(page, [bar.x + bar.width / 2, bar.y + bar.height / 2], 'quarters.png', 'image/png', quartersPng())).toBe(true);
    const layers = (await page.getByRole('complementary', { name: 'Layers' }).boundingBox())!;
    expect(await dropFile(page, [layers.x + layers.width / 2, layers.y + layers.height / 2], 'quarters.png', 'image/png', quartersPng())).toBe(true);
    await expect(page.locator('header .state')).toHaveCount(0);
    await expect(page.locator('.op-image')).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
  });
});

/**
 * Puts a picture on the clipboard, as copying one in another app does. The
 * browser a test runs in keeps a clipboard of its own, so this does not touch
 * what the person at the keyboard has copied.
 */
async function copyPicture(context: BrowserContext, png: Uint8Array): Promise<void> {
  await context.grantPermissions(['clipboard-write']);
  const other = await context.newPage();
  await other.goto('./');
  await other.bringToFront();
  await other.evaluate(async (data) => {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(data)], { type: 'image/png' }) })]);
  }, Array.from(png));
  await other.close();
}

test.describe('pasting a picture from the clipboard', () => {
  test('adds it in the middle of the page, selected, as one step to undo', async ({ page, context }) => {
    await copyPicture(context, quartersPng());
    await page.bringToFront();
    await page.keyboard.press('ControlOrMeta+v');
    await picturesDrawn(page, 1);
    expect(await selectedIds(page)).toEqual(['o1']);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Add Picture/);

    // Pasted again, it steps aside, and its file is still stored once.
    await page.keyboard.press('ControlOrMeta+v');
    await picturesDrawn(page, 2);
    const { objects, files } = await saved(page);
    expect(Object.keys(files)).toHaveLength(1);
    expect(objects).toMatchObject([
      { id: 'o1', type: 'image', x: 286, y: 381, width: 40, height: 30 },
      { id: 'o2', type: 'image', x: 296, y: 391, width: 40, height: 30 },
    ]);

    await undoButton(page).click();
    await expect(page.locator('.op-image')).toHaveCount(1);
  });

  test('does nothing while teaching', async ({ page, context }) => {
    await copyPicture(context, quartersPng());
    await page.bringToFront();
    await teach(page);
    await page.keyboard.press('ControlOrMeta+v');
    await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Prep' }).click();
    await expect(page.locator('.op-image')).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
    // The same paste while preparing adds it.
    await page.keyboard.press('ControlOrMeta+v');
    await picturesDrawn(page, 1);
  });

  test('goes into a text box that is being typed in as the browser sees fit, and adds no picture', async ({ page, context }) => {
    await copyPicture(context, quartersPng());
    await page.bringToFront();
    await page.keyboard.press('t');
    await page.locator('.op-page').click({ position: { x: 100, y: 100 } });
    await page.keyboard.type('Words');
    await page.keyboard.press('ControlOrMeta+v');
    await page.keyboard.press('Escape');
    await expect(page.locator('.op-text')).toHaveText('Words');
    await expect(page.locator('.op-image')).toHaveCount(0);
  });
});

test.describe('a picture copied to another lesson', () => {
  test('arrives with its file: it is drawn there, and saved in that lesson’s file', async ({ page, context }) => {
    const assets: AssetMap = new Map();
    const png = await addAsset(assets, quartersPng(), 'png');
    const svg = await addAsset(assets, ringSvg(), 'svg');
    const lesson = lessonWith([picture('o1', png, { rotation: 15 }), picture('o2', svg, { y: 300, width: 120, height: 80 })]);
    await openLessonFile(page, 'Pictures', writeLessonFile({ lesson, assets }));
    await picturesDrawn(page, 2);

    // Both are selected and copied in the first window.
    await page.keyboard.press('Meta+a');
    expect(await selectedIds(page)).toEqual(['o1', 'o2']);
    await page.keyboard.press('ControlOrMeta+c');

    // And pasted in a second window, which has another lesson open, with no files in it.
    const second = await context.newPage();
    await fakeDisk(second);
    await second.goto('./');
    await expect(second.locator('header .name')).toHaveText('Untitled Lesson');
    await second.keyboard.press('ControlOrMeta+v');
    await picturesDrawn(second, 2);
    await expect(second.locator('.op-image.is-empty')).toHaveCount(0);
    expect(await second.locator('[data-object-id="o1"] img').evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([40, 30]);

    const { objects, files } = await saved(second);
    expect(objects).toEqual(lesson.pages[0]!.objects.map((object, z) => ({ ...object, z })));
    expect(Object.keys(files).sort()).toEqual([png, svg].sort());
    expect(Buffer.from(files[png]!).equals(Buffer.from(quartersPng()))).toBe(true);
    expect(Buffer.from(files[svg]!).equals(Buffer.from(ringSvg()))).toBe(true);

    // The first window's lesson is as it was.
    await expect(page.locator('.op-image')).toHaveCount(2);
  });

  test('pasted on another page of its own lesson, stores its file no second time', async ({ page }) => {
    await addPictureFile(page, 'quarters.png', quartersPng());
    await picturesDrawn(page, 1);
    await page.keyboard.press('ControlOrMeta+c');
    await page.getByRole('button', { name: 'New portrait page' }).click();
    await page.keyboard.press('ControlOrMeta+v');
    await picturesDrawn(page, 1);
    await page.keyboard.press('Meta+d');
    await picturesDrawn(page, 2);
    await saveToDisk(page);
    const bytes = (await readDiskFile(page, 'Untitled Lesson.op'))!;
    expect(Object.keys(unzipSync(bytes)).filter((name) => name.startsWith('assets/'))).toHaveLength(1);
    expect(readLessonFile(bytes).lesson.pages.map((each) => each.objects.length)).toEqual([1, 2]);
  });
});

test.describe('a picture, worked on as a rectangle is', () => {
  /** Opens a lesson with one picture on it, 200 points by 150 with its corner at 60, 80, and selects it. */
  async function openWithOne(page: Page, fields: Partial<ImageObject> = {}): Promise<void> {
    const assets: AssetMap = new Map();
    const png = await addAsset(assets, quartersPng(), 'png');
    await openLessonFile(page, 'Pictures', writeLessonFile({ lesson: lessonWith([picture('o1', png, fields)]), assets }));
    await picturesDrawn(page, 1);
  }

  /** The picture as the lesson in the window has it, read from a saved copy. */
  async function pictureNow(page: Page): Promise<ImageObject> {
    await saveToDisk(page);
    return readLessonFile((await readDiskFile(page, 'Pictures.op'))!).lesson.pages[0]!.objects[0] as ImageObject;
  }

  /** Drags one of the selected object's handles to a point on the page, in points. */
  async function dragHandleTo(page: Page, name: string, to: [number, number], shift = false): Promise<void> {
    const box = (await page.locator(`.op-handle[data-handle="${name}"]`).boundingBox())!;
    const [x, y] = await pointOnScreen(page, ...to);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.move((box.x + box.width / 2 + x) / 2, (box.y + box.height / 2 + y) / 2, { steps: 3 });
    await page.mouse.move(x, y, { steps: 3 });
    await page.mouse.up();
    if (shift) await page.keyboard.up('Shift');
  }

  test('is selected by a click, dragged, nudged, and deleted', async ({ page }) => {
    await openWithOne(page);
    await drawn(page, 'o1').click();
    expect(await selectedIds(page)).toEqual(['o1']);
    const from = await pointOnScreen(page, 160, 155);
    const to = await pointOnScreen(page, 260, 255);
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 3 });
    await page.mouse.move(...to, { steps: 3 });
    await page.mouse.up();
    await page.keyboard.press('Shift+ArrowRight');
    const moved = await pictureNow(page);
    expect(Math.abs(moved.x - 170)).toBeLessThan(1);
    expect(Math.abs(moved.y - 180)).toBeLessThan(1);

    await drawn(page, 'o1').click();
    await page.keyboard.press('Backspace');
    await expect(page.locator('.op-image')).toHaveCount(0);
  });

  test('has a handle at each corner and none on its sides, and its turning handle', async ({ page }) => {
    await openWithOne(page);
    await drawn(page, 'o1').click();
    const names = await page.locator('.op-handle').evaluateAll((handles) => handles.map((handle) => (handle as HTMLElement).dataset.handle));
    expect(names.sort()).toEqual(['bottom-left', 'bottom-right', 'top-left', 'top-right']);
    await expect(page.locator('.op-turn-handle')).toHaveCount(1);
  });

  test('keeps its proportions when a corner is dragged, and is shown that way while it is', async ({ page }) => {
    await openWithOne(page);
    await drawn(page, 'o1').click();
    // Dragged well across and a little down: the further way decides, and the height follows.
    const corner = (await page.locator('.op-handle[data-handle="bottom-right"]').boundingBox())!;
    const [x, y] = await pointOnScreen(page, 360, 240);
    await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 5 });
    const shown = await drawn(page, 'o1').evaluate((element: HTMLElement) => parseFloat(element.style.width) / parseFloat(element.style.height));
    expect(shown).toBeCloseTo(200 / 150, 2);
    await page.mouse.up();
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Resize/);

    const resized = await pictureNow(page);
    expect(resized.width / resized.height).toBeCloseTo(200 / 150, 2);
    expect(Math.abs(resized.width - 300)).toBeLessThan(2);
    expect([resized.x, resized.y]).toEqual([60, 80]);
  });

  test('is squashed or stretched when Shift is held while a corner is dragged', async ({ page }) => {
    await openWithOne(page);
    await drawn(page, 'o1').click();
    await dragHandleTo(page, 'bottom-right', [360, 240], true);
    const resized = await pictureNow(page);
    expect(Math.abs(resized.width - 300)).toBeLessThan(2);
    expect(Math.abs(resized.height - 160)).toBeLessThan(2);
  });

  test('takes its height with it when its width is typed, and turns to a typed angle', async ({ page }) => {
    await openWithOne(page);
    await drawn(page, 'o1').click();
    const arrange = page.getByRole('region', { name: 'Arrange' });
    await arrange.getByLabel('W', { exact: true }).fill('100');
    await arrange.getByLabel('W', { exact: true }).press('Enter');
    await expect(arrange.getByLabel('H', { exact: true })).toHaveValue('75');
    await arrange.getByLabel('Angle').fill('90');
    await arrange.getByLabel('Angle').press('Enter');
    expect(await pictureNow(page)).toMatchObject({ width: 100, height: 75, rotation: 90 });
  });

  test('is flipped left to right and top to bottom by the Flip buttons, in its own box, and the file says which', async ({ page }) => {
    await openWithOne(page);
    // The file's quarters as they come: red and green above, blue and yellow below. The picture covers 60 to 260 across and 80 to 230 down.
    expect(await quartersDrawn(page, [60, 80, 200, 150])).toEqual(['red', 'green', 'blue', 'yellow']);
    await drawn(page, 'o1').click();
    const arrange = page.getByRole('region', { name: 'Arrange' });

    await arrange.getByRole('button', { name: 'Flip left to right' }).click();
    expect(await quartersDrawn(page, [60, 80, 200, 150])).toEqual(['green', 'red', 'yellow', 'blue']);
    expect(await pictureNow(page)).toEqual(picture('o1', (await pictureNow(page)).asset, { flipHorizontal: true }));
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Flip/);

    await arrange.getByRole('button', { name: 'Flip top to bottom' }).click();
    expect(await quartersDrawn(page, [60, 80, 200, 150])).toEqual(['yellow', 'blue', 'green', 'red']);
    expect(await pictureNow(page)).toMatchObject({ x: 60, y: 80, width: 200, height: 150, flipHorizontal: true, flipVertical: true });

    // Flipped back left to right, only the other way is left, and the file carries no word of the first.
    await arrange.getByRole('button', { name: 'Flip left to right' }).click();
    expect(await quartersDrawn(page, [60, 80, 200, 150])).toEqual(['blue', 'yellow', 'red', 'green']);
    const now = await pictureNow(page);
    expect(now.flipVertical).toBe(true);
    expect('flipHorizontal' in now).toBe(false);

    await undoButton(page).click();
    await undoButton(page).click();
    await undoButton(page).click();
    expect(await quartersDrawn(page, [60, 80, 200, 150])).toEqual(['red', 'green', 'blue', 'yellow']);
  });

  test('that the file says is mirrored is drawn so on opening, in Prep and in Teach, and a copy of it is too', async ({ page }) => {
    await openWithOne(page, { flipHorizontal: true, flipVertical: true });
    expect(await quartersDrawn(page, [60, 80, 200, 150])).toEqual(['yellow', 'blue', 'green', 'red']);

    // A copy, ten points down and to the right, is mirrored as its original is: seen where it stands clear of it.
    await drawn(page, 'o1').click();
    await page.keyboard.press('Meta+d');
    await picturesDrawn(page, 2);
    await page.keyboard.press('Escape');
    expect(await colourAt(page, 265, 235)).toBe('red');
    expect(await colourAt(page, 265, 120)).toBe('blue');
    await undoButton(page).click();

    await teach(page);
    expect(await quartersDrawn(page, [60, 80, 200, 150])).toEqual(['yellow', 'blue', 'green', 'red']);
  });

  test('is mirrored in its own box before the box is turned, so a turned picture is flipped as it is seen on the page', async ({ page }) => {
    // On its side, a quarter turn about its corner at 420, 300: it covers 300 to 420 across and 300 to 380 down,
    // with the file's top edge down its right side.
    await openWithOne(page, { x: 420, y: 300, width: 80, height: 120, rotation: 90 });
    const covered = [300, 300, 120, 80] as const;
    expect(await quartersDrawn(page, covered)).toEqual(['blue', 'red', 'yellow', 'green']);

    await drawn(page, 'o1').click();
    await page.getByRole('region', { name: 'Arrange' }).getByRole('button', { name: 'Flip left to right' }).click();
    // What was on the left of the page is on the right, in the same place on the page.
    expect(await quartersDrawn(page, covered)).toEqual(['red', 'blue', 'green', 'yellow']);
    // It is saved as mirrored in its own box and turned the other way by as much, about the same middle.
    expect(await pictureNow(page)).toMatchObject({ x: 300, y: 380, rotation: 270, flipHorizontal: true });

    await page.getByRole('region', { name: 'Arrange' }).getByRole('button', { name: 'Flip top to bottom' }).click();
    expect(await quartersDrawn(page, covered)).toEqual(['green', 'yellow', 'red', 'blue']);
    expect(await pictureNow(page)).toMatchObject({ x: 420, y: 300, rotation: 90, flipHorizontal: true, flipVertical: true });
  });

  test('is not flipped while it is locked, and is with Ignore Locks on', async ({ page }) => {
    await openWithOne(page, { locked: true });
    await page.getByRole('complementary', { name: 'Layers' }).locator('.row .pick').click();
    const flip = page.getByRole('region', { name: 'Arrange' }).getByRole('button', { name: 'Flip left to right' });
    await expect(flip).toBeDisabled();
    await page.getByRole('button', { name: 'Ignore Locks', exact: true }).click();
    await flip.click();
    expect(await pictureNow(page)).toMatchObject({ locked: true, flipHorizontal: true });
  });

  test('is dragged while teaching, which keeps where it was prepared, unless it is locked', async ({ page }) => {
    await openWithOne(page);
    await teach(page);
    const from = await pointOnScreen(page, 160, 155);
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(from[0] + 30, from[1] + 20, { steps: 4 });
    await page.mouse.move(from[0] + 60, from[1] + 40, { steps: 4 });
    await page.mouse.up();
    const moved = await pictureNow(page);
    expect(moved).toMatchObject({ x: 60, y: 80 });
    expect(moved.movedInClass![0]).toBeGreaterThan(20);

    // Locked, it stays where it is.
    await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Prep' }).click();
    await page.getByRole('complementary', { name: 'Layers' }).getByRole('button', { name: 'Locked', exact: true }).click();
    await teach(page);
    const again = await pointOnScreen(page, 160 + moved.movedInClass![0], 155 + moved.movedInClass![1]);
    await page.mouse.move(...again);
    await page.mouse.down();
    await page.mouse.move(again[0] + 60, again[1] + 40, { steps: 6 });
    await page.mouse.up();
    expect((await pictureNow(page)).movedInClass).toEqual(moved.movedInClass);
  });

  test('can be a button: tapped while teaching, it shows what it is set to show', async ({ page }) => {
    const assets: AssetMap = new Map();
    const png = await addAsset(assets, quartersPng(), 'png');
    const lesson = lessonWith([picture('o1', png, { onTap: { toggle: ['o2'] }, locked: true }), picture('o2', png, { y: 300, hidden: true })]);
    await openLessonFile(page, 'Pictures', writeLessonFile({ lesson, assets }));
    await picturesDrawn(page, 2);
    await teach(page);
    await expect(drawn(page, 'o2')).toBeHidden();
    await drawn(page, 'o1').click();
    await expect(drawn(page, 'o2')).toBeVisible();
  });
});

test.describe('a lesson with a picture, kept in the browser between visits', () => {
  test('comes back after a reload with the picture and its file, and saves both', async ({ page }) => {
    await addPictureFile(page, 'quarters.png', quartersPng());
    await picturesDrawn(page, 1);
    // The copy kept in the browser is written about a second after a change.
    const kept = async (): Promise<number> => (await storedCopies(page)).filter((copy) => copy.lessonJson.includes('"image"') && copy.assetPaths.length === 1).length;
    await expect.poll(kept, 'the copy in the browser holds the picture and its file').toBe(1);

    await page.reload();
    await picturesDrawn(page, 1);
    await expect(page.locator('.op-image.is-empty')).toHaveCount(0);
    const { objects, files } = await saved(page);
    expect(objects).toMatchObject([{ type: 'image', x: 286, y: 381, width: 40, height: 30 }]);
    expect(Buffer.from(Object.values(files)[0]!).equals(Buffer.from(quartersPng()))).toBe(true);
  });
});
