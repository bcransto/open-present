import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { addAsset, readLessonFile, writeLessonFile } from '../../src/format';
import type { AssetMap, ImageObject, LessonObject, ShapeObject } from '../../src/format';
import { wholePictureOf } from '../../src/model';
import { turnedAbout } from '../../src/model/geometry';
import { flatPng, quartersPng, ringSvg } from '../helpers/picture-files';
import { fakeDisk, readDiskFile, saveToDisk, setDisk, writeDiskFile } from './helpers/disk';
import {
  counter,
  dropFile,
  expectTool,
  layerRow,
  lessonName,
  modeButton,
  openLessonFile,
  picturesDrawn,
  placeOf,
  pointOnScreen,
  redoButton,
  scrolledTo,
  selectedIds,
  selectRows,
  teach,
  undoButton,
  viewport,
} from './helpers/page';
import { colourAt, drawn, lessonWith, picture, quartersDrawn } from './helpers/quarters';

/**
 * Cropping a picture: how a cropped one is drawn, and the handles that crop
 * one. What a crop does to a picture's numbers is the model's, and is held to
 * its rules by `tests/unit/model/crop.test.ts`.
 */

/** Opens a lesson of these pictures of the four quarters, `o1` and on. */
async function openWith(page: Page, ...pictures: Array<Partial<ImageObject>>): Promise<void> {
  const assets: AssetMap = new Map();
  const png = await addAsset(assets, quartersPng(), 'png');
  await openLessonFile(page, 'Pictures', writeLessonFile({ lesson: lessonWith(pictures.map((fields, index) => picture(`o${index + 1}`, png, fields))), assets }));
  await picturesDrawn(page, pictures.length);
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
});

test.describe('a cropped picture', () => {
  // The part from a quarter to three quarters of the way across, and from the top to half-way down: half red, half green.
  const crop = { x: 0.25, y: 0, width: 0.5, height: 0.5 };
  const box = [200, 100, 120, 80] as const;
  const at = { x: 200, y: 100, width: 120, height: 80, crop };

  test('shows its part of the file in its box, and nothing outside it, in Prep and in Teach', async ({ page }) => {
    await openWith(page, at);
    const shown = async (): Promise<void> => {
      expect(await quartersDrawn(page, box)).toEqual(['red', 'green', 'red', 'green']);
      // Red and green meet in the middle of the box, as they do in the middle of the file, seen a pixel of the file to each side of it.
      expect([await colourAt(page, 253, 140), await colourAt(page, 267, 140)]).toEqual(['red', 'green']);
      // Right to the edge of the box, and no further.
      expect([await colourAt(page, 203, 103), await colourAt(page, 317, 177)]).toEqual(['red', 'green']);
      for (const [x, y] of [[196, 140], [324, 140], [260, 96], [260, 184]] as const) expect(await colourAt(page, x, y), `${x}, ${y}`).toBe('rgb(255, 255, 255)');
    };
    await shown();
    await teach(page);
    await shown();
  });

  test('is cropped first, then mirrored in its box, then turned', async ({ page }) => {
    // The right half of the file: green over yellow.
    const right = { x: 0.5, y: 0, width: 0.5, height: 1 };
    await openWith(
      page,
      { x: 60, y: 100, width: 120, height: 80, crop, flipHorizontal: true },
      { x: 300, y: 100, width: 80, height: 120, crop: right, flipVertical: true },
      // On its side, a quarter turn about its corner at 420, 300: the box's top is down its right side on the page.
      { x: 420, y: 300, width: 80, height: 120, crop: right, rotation: 90 },
    );
    expect(await quartersDrawn(page, [60, 100, 120, 80])).toEqual(['green', 'red', 'green', 'red']);
    expect(await quartersDrawn(page, [300, 100, 80, 120])).toEqual(['yellow', 'yellow', 'green', 'green']);
    expect(await quartersDrawn(page, [300, 300, 120, 80])).toEqual(['yellow', 'green', 'yellow', 'green']);
  });

  test('is pressed where it shows and not where it was cropped away', async ({ page }) => {
    await openWith(page, at);
    const whole = await placeOf(page, drawn(page, 'o1').locator('img'));
    const shows = await placeOf(page, drawn(page, 'o1'));
    expect(whole.width / shows.width).toBeCloseTo(2, 2);
    const under = (x: number, y: number): Promise<boolean> =>
      page.locator('.op-page').evaluate((sheet, [dx, dy]) => {
        const origin = sheet.getBoundingClientRect();
        return document.elementFromPoint(origin.left + dx!, origin.top + dy!)?.closest('[data-object-id="o1"]') !== null;
      }, [x, y]);
    expect(await under(shows.left + 5, shows.top + 5)).toBe(true);
    expect(await under(shows.left - 5, shows.top + 5)).toBe(false);
    expect(await under(shows.left + 5, shows.bottom + 5)).toBe(false);
  });

  test('that is an SVG is the part of the box the whole of it is drawn in, with its own proportions kept there', async ({ page }) => {
    const assets: AssetMap = new Map();
    const ring = await addAsset(assets, ringSvg(), 'svg');
    // The whole would be 360 by 80, with the card 120 across in the middle of it. The middle third is the card alone.
    const lesson = lessonWith([picture('o1', ring, { x: 200, y: 100, width: 120, height: 80, crop: { x: 1 / 3, y: 0, width: 1 / 3, height: 1 } })]);
    await openLessonFile(page, 'Pictures', writeLessonFile({ lesson, assets }));
    await picturesDrawn(page, 1);
    // The bar runs from 14 to 106 of its 120 points, and the card is pale beside it.
    expect(await colourAt(page, 218, 140)).toBe('red');
    expect(await colourAt(page, 302, 140)).toBe('red');
    expect(await colourAt(page, 206, 140)).toBe('rgb(253, 240, 196)');
    expect(await colourAt(page, 314, 140)).toBe('rgb(253, 240, 196)');
  });
});

/** The picture as it is being cropped, while it is. */
const cropping = (page: Page) => page.getByRole('group', { name: 'Crop picture' });
const cropHandle = (page: Page, name: string) => cropping(page).locator(`[data-handle="${name}"]`);

/** The file's red, dimmed: less than half as bright. */
const DIM_RED = /^rgb\(8\d, 2\d, (1|2)\d\)$/;

/** Double-clicks a place on the page, in points. */
async function doubleClick(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.dblclick(...(await pointOnScreen(page, x, y)));
}

/** Where a crop handle is on the page, in points. */
async function handlePlace(page: Page, name: string): Promise<[number, number]> {
  const origin = await pointOnScreen(page, 0, 0);
  const scale = (await pointOnScreen(page, 1, 0))[0] - origin[0];
  const box = (await cropHandle(page, name).boundingBox())!;
  return [(box.x + box.width / 2 - origin[0]) / scale, (box.y + box.height / 2 - origin[1]) / scale];
}

/**
 * Drags a crop handle by an amount across and down the page, in points.
 *
 * @param release `false` leaves it held
 */
async function pull(page: Page, name: string, [dx, dy]: readonly [number, number], release = true): Promise<void> {
  const [x, y] = await handlePlace(page, name);
  await page.mouse.move(...(await pointOnScreen(page, x, y)));
  await page.mouse.down();
  await page.mouse.move(...(await pointOnScreen(page, x + dx / 2, y + dy / 2)), { steps: 3 });
  await page.mouse.move(...(await pointOnScreen(page, x + dx, y + dy)), { steps: 3 });
  if (release) await page.mouse.up();
}

/** The objects of the first page as they would be saved now. Saving finishes whatever is being done, so it is asked only once that is over. */
async function objectsNow(page: Page, name = 'Pictures'): Promise<LessonObject[]> {
  await expect(cropping(page)).toHaveCount(0);
  await saveToDisk(page);
  return readLessonFile((await readDiskFile(page, `${name}.op`))!).lesson.pages[0]!.objects;
}
const pictureNow = async (page: Page): Promise<ImageObject> => (await objectsNow(page))[0] as ImageObject;

/** Holds a crop to being a left side dragged in by 50 points, of a picture 200 points wide at 60 across. A screen pixel is most of a point. */
function expectLeftCroppedBy50(now: ImageObject): void {
  expect(Math.abs(now.x - 110)).toBeLessThan(1);
  expect(now.x + now.width).toBeCloseTo(260, 6);
  expect(now).toMatchObject({ y: 80, height: 150 });
  expect(now.crop).toEqual({ x: expect.closeTo((now.x - 60) / 200, 9), y: 0, width: expect.closeTo(now.width / 200, 9), height: 1 });
}

const rectangle = (fields: Partial<ShapeObject> = {}): ShapeObject => ({
  id: 'o9', type: 'shape', shape: 'rect', layer: 'middle', z: 9, x: 350, y: 80, width: 100, height: 60, fill: '#dff2e1', stroke: '#1c2530', strokeWidth: 1, ...fields,
});

/** Opens a lesson of one picture of the four quarters, at 60, 80 and 200 by 150 points, with whatever else is given. */
async function openOne(page: Page, fields: Partial<ImageObject> = {}, ...others: LessonObject[]): Promise<void> {
  const assets: AssetMap = new Map();
  const png = await addAsset(assets, quartersPng(), 'png');
  const lesson = lessonWith([picture('o1', png, fields)]);
  lesson.pages[0]!.objects.push(...others);
  lesson.pages.push({ id: 'p2', size: [612, 792], background: null, objects: [] });
  await openLessonFile(page, 'Pictures', writeLessonFile({ lesson, assets }));
  await picturesDrawn(page, 1);
}

test.describe('double-clicking a picture', () => {
  test('shows black crop handles in place of the resize handles, and the whole picture with what is cropped away dimmed', async ({ page }) => {
    // The middle of the file across, so the whole runs from 100 to 300.
    await openOne(page, { x: 150, width: 100, crop: { x: 0.25, y: 0, width: 0.5, height: 1 } });
    await doubleClick(page, 200, 150);
    const names = await cropping(page).locator('[data-handle]').evaluateAll((handles) => handles.map((handle) => (handle as HTMLElement).dataset.handle));
    expect(names).toEqual(['top-left', 'top', 'top-right', 'right', 'bottom-right', 'bottom', 'bottom-left', 'left']);
    await expect(page.locator('.op-handle, .op-turn-handle')).toHaveCount(0);

    // What shows is as it was, and the rest of the file is beside it, darker.
    expect(await quartersDrawn(page, [150, 80, 100, 150])).toEqual(['red', 'green', 'blue', 'yellow']);
    expect(await colourAt(page, 120, 110)).toMatch(DIM_RED);
    expect(await colourAt(page, 280, 200)).toMatch(/^rgb\(1[01]\d, 8\d, 2\d\)$/);
    expect(await colourAt(page, 95, 110)).toBe('rgb(255, 255, 255)');

    // The handles are black, and seen so on the picture: the bar in the middle of one, on the side it crops.
    const [x, y] = await handlePlace(page, 'left');
    expect(await colourAt(page, x, y)).toBe('rgb(0, 0, 0)');
  });

  test('crops it by its handles, and Return keeps the crop as one step, which Undo takes back whole', async ({ page }) => {
    await openOne(page);
    await doubleClick(page, 160, 155);
    await pull(page, 'left', [50, 0]);
    await pull(page, 'bottom-right', [-40, -30]);
    // Nothing is in the lesson until it is kept.
    await expect(undoButton(page)).toBeDisabled();
    await page.keyboard.press('Enter');
    await expect(cropping(page)).toHaveCount(0);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Crop/);
    expect(await selectedIds(page)).toEqual(['o1']);
    await expect(page.locator('.op-handle')).toHaveCount(4);

    const now = await pictureNow(page);
    for (const [number, about] of [[now.x, 110], [now.y, 80], [now.x + now.width, 220], [now.y + now.height, 200]] as const) expect(Math.abs(number - about)).toBeLessThan(1);
    // What shows is where it was on the page: the file's middle is still at 160, 155.
    for (const [[x, y], colour] of [[[150, 140], 'red'], [[170, 140], 'green'], [[150, 170], 'blue'], [[170, 170], 'yellow']] as const) expect(await colourAt(page, x, y)).toBe(colour);
    expect(await colourAt(page, 100, 140)).toBe('rgb(255, 255, 255)');

    await undoButton(page).click();
    await expect(undoButton(page)).toBeDisabled();
    expect('crop' in (await pictureNow(page))).toBe(false);
    await redoButton(page).click();
    expect(await pictureNow(page)).toEqual(now);
  });

  test('shows exactly what keeping it leaves, for one that is turned, mirrored and cropped already, with what shows staying put', async ({ page }) => {
    await openOne(page, { x: 250, y: 200, width: 160, height: 120, rotation: 30, flipHorizontal: true, crop: { x: 0.2, y: 0.1, width: 0.8, height: 0.9 } });
    const before = await pictureNow(page);
    const inside = turnedAbout([before.x + 50, before.y + 60], [before.x, before.y], 30);
    /** The colours along the picture's top and bottom as it is seen, clear of the sides that are dragged. */
    const seen = async (): Promise<string[]> => {
      const colours: string[] = [];
      for (const down of [35, 100]) for (const across of [60, 130]) colours.push(await colourAt(page, ...turnedAbout([before.x + across, before.y + down], [before.x, before.y], 30)));
      return colours;
    };
    const was = await seen();
    expect(new Set(was).size).toBe(4);

    await doubleClick(page, ...inside);
    expect(await seen()).toEqual(was);
    // Dragged along the picture's own top edge, which runs down to the right at 30 degrees.
    const along = (by: number): [number, number] => turnedAbout([by, 0], [0, 0], 30);
    await pull(page, 'left', along(30));
    expect(await seen()).toEqual(was);
    const shown = (await cropping(page).locator('.op-crop-shows').boundingBox())!;
    await page.keyboard.press('Enter');
    expect(await seen()).toEqual(was);
    const left = (await drawn(page, 'o1').boundingBox())!;
    for (const side of ['x', 'y', 'width', 'height'] as const) expect(left[side]).toBeCloseTo(shown[side], 1);

    const now = await pictureNow(page);
    expect(Math.abs(now.width - 130)).toBeLessThan(1.5);
    expect(now).toMatchObject({ height: 120, rotation: 30, flipHorizontal: true });
    // Mirrored, what is cropped off the left as it is seen is the right of the file.
    expect(now.crop).toMatchObject({ x: 0.2, y: 0.1, height: 0.9 });
    expect(now.crop!.width).toBeCloseTo((0.8 * now.width) / 160, 6);
    // The whole of it is where it was.
    const [whole, wholeWas] = [wholePictureOf(now)!, wholePictureOf(before)!];
    expect([...whole.corner, whole.width, whole.height]).toEqual([...wholeWas.corner, wholeWas.width, wholeWas.height]);
  });

  test('again lets the crop be changed, and cropped back to the whole it is saved as it was before it was ever cropped', async ({ page }) => {
    await openOne(page);
    const before = JSON.stringify(await objectsNow(page));
    await doubleClick(page, 160, 155);
    await pull(page, 'top-left', [60, 50]);
    await page.keyboard.press('Enter');
    expect((await pictureNow(page)).crop).toBeDefined();
    await doubleClick(page, 200, 180);
    // Well past the picture's edge, where it stops.
    await pull(page, 'top-left', [-100, -70]);
    await page.keyboard.press('Enter');
    expect(JSON.stringify(await objectsNow(page))).toBe(before);
  });

  test('and keeping it with nothing changed is no step to undo', async ({ page }) => {
    await openOne(page);
    await doubleClick(page, 160, 155);
    // A press on a handle that does not move it is no drag.
    const [x, y] = await pointOnScreen(page, ...(await handlePlace(page, 'right')));
    await page.mouse.click(x, y);
    await page.keyboard.press('Enter');
    await expect(cropping(page)).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('does nothing to one whose file is missing or cannot be drawn: there is nothing to see to crop', async ({ page }) => {
    const assets: AssetMap = new Map();
    const broken = await addAsset(assets, new TextEncoder().encode('This is not a picture.'), 'png');
    await openLessonFile(page, 'Pictures', writeLessonFile({ lesson: lessonWith([picture('o1', 'assets/0a1b2c.png', { crop: { x: 0, y: 0, width: 0.5, height: 1 } }), picture('o2', broken, { y: 300 })]), assets }));
    await expect(page.locator('.op-image.is-empty')).toHaveCount(2);
    for (const [id, y] of [['o1', 155], ['o2', 375]] as const) {
      await doubleClick(page, 160, y);
      await expect(cropping(page)).toHaveCount(0);
      expect(await selectedIds(page)).toEqual([id]);
    }
    expect((await pictureNow(page)).crop).toEqual({ x: 0, y: 0, width: 0.5, height: 1 });
  });

  test('crops one that starts hidden, shown plainly meanwhile, and does nothing while teaching', async ({ page }) => {
    await openOne(page, { hidden: true });
    expect(await colourAt(page, 100, 100)).not.toBe('red');
    await doubleClick(page, 160, 155);
    expect(await colourAt(page, 100, 100)).toBe('red');
    await page.keyboard.press('Escape');
    expect(await colourAt(page, 100, 100)).not.toBe('red');

    await openOne(page);
    await teach(page);
    await doubleClick(page, 160, 155);
    await expect(cropping(page)).toHaveCount(0);
  });

  test('crops a locked one only with Ignore Locks on, and it stays locked', async ({ page }) => {
    await openOne(page, { locked: true });
    await selectRows(page, 'Picture');
    await doubleClick(page, 160, 155);
    await expect(cropping(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Ignore Locks', exact: true }).click();
    await doubleClick(page, 160, 155);
    await pull(page, 'left', [50, 0]);
    // Holding locks again keeps the crop first, as it keeps what was typed.
    await page.getByRole('button', { name: 'Ignore Locks', exact: true }).click();
    const now = await pictureNow(page);
    expectLeftCroppedBy50(now);
    expect(now.locked).toBe(true);
  });

  test('crops it alone out of a group, or out of several that are selected, and leaves selected what a click on it would', async ({ page }) => {
    await openOne(page, { group: 'g1' }, rectangle({ group: 'g1' }), rectangle({ id: 'o8', y: 300 }));
    await page.keyboard.press('Meta+a');
    await doubleClick(page, 160, 155);
    await expect(cropping(page)).toHaveCount(1);
    await pull(page, 'left', [50, 0]);
    await page.keyboard.press('Enter');
    expect(await selectedIds(page)).toEqual(['o1', 'o9']);
    const [now, inGroup, other] = (await objectsNow(page)) as [ImageObject, ShapeObject, ShapeObject];
    expectLeftCroppedBy50(now);
    expect(now.group).toBe('g1');
    expect([inGroup, other]).toEqual([rectangle({ group: 'g1' }), rectangle({ id: 'o8', y: 300 })]);
  });

  test('applies a number that was typed for the picture and not yet entered, and then crops it as that left it', async ({ page }) => {
    await openOne(page);
    await page.mouse.click(...(await pointOnScreen(page, 160, 155)));
    await page.getByRole('region', { name: 'Arrange' }).getByLabel('W', { exact: true }).fill('100');
    await doubleClick(page, 100, 110);
    await expect(cropping(page)).toHaveCount(1);
    await pull(page, 'bottom', [0, -30]);
    await page.keyboard.press('Enter');
    const now = await pictureNow(page);
    expect(now.width).toBe(100);
    expect(Math.abs(now.height - 45)).toBeLessThan(1);
    expect(now.crop!.height).toBeCloseTo(now.height / 75, 9);
  });
});

test.describe('a crop handle', () => {
  test('stays as far from the pointer as it was when it was pressed', async ({ page }) => {
    await openOne(page);
    await doubleClick(page, 160, 155);
    const [x, y] = await handlePlace(page, 'left');
    // Pressed off its middle, and dragged 50 points from there.
    await page.mouse.move(...(await pointOnScreen(page, x + 6, y + 4)));
    await page.mouse.down();
    await page.mouse.move(...(await pointOnScreen(page, x + 56, y + 4)), { steps: 4 });
    await page.mouse.up();
    expect((await handlePlace(page, 'left'))[0]).toBeCloseTo(x + 50, 1);
  });

  test('stops at the picture\'s edge and short of the one opposite', async ({ page }) => {
    await openOne(page);
    await doubleClick(page, 160, 155);
    await pull(page, 'left', [400, 0]);
    await pull(page, 'top', [0, -300]);
    await page.keyboard.press('Enter');
    expect(await pictureNow(page)).toMatchObject({ x: 259, y: 80, width: 1, height: 150, crop: { x: 0.995, y: 0, height: 1 } });
  });

  test('can be taken hold of beyond the edge of the page, where part of the picture was cropped away and left', async ({ page }) => {
    // The left half is cropped away, and what shows was moved to the page's edge: the whole begins 100 points off it.
    await openOne(page, { x: 0, width: 100, crop: { x: 0.5, y: 0, width: 0.5, height: 1 } });
    await doubleClick(page, 50, 150);
    // The whole of it is seen, over the grey beside the page.
    expect(await colourAt(page, -10, 120)).toMatch(DIM_RED);
    await pull(page, 'left', [-12, 0]);
    await pull(page, 'left', [-150, 0]);
    await page.keyboard.press('Enter');
    const now = await pictureNow(page);
    expect(now).toMatchObject({ x: -100, width: 200 });
    expect('crop' in now).toBe(false);
    // And what hangs over the edge is cut off there again.
    expect(await colourAt(page, -10, 120)).not.toMatch(DIM_RED);
  });

  test('held when Esc is pressed goes back to where it was, and the crop goes on', async ({ page }) => {
    await openOne(page);
    await doubleClick(page, 160, 155);
    await pull(page, 'left', [50, 0]);
    const before = await handlePlace(page, 'right');
    await pull(page, 'right', [-60, 0], false);
    expect((await handlePlace(page, 'right'))[0]).toBeLessThan(before[0] - 50);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await handlePlace(page, 'right')).toEqual(before);
    await page.keyboard.press('Enter');
    expectLeftCroppedBy50(await pictureNow(page));
  });

  test('stays on its side, the same size on screen, when the page is scrolled or drawn another size, and crops as before', async ({ page }) => {
    await openOne(page);
    await doubleClick(page, 160, 155);
    await pull(page, 'left', [20, 0]);
    const place = await handlePlace(page, 'left');
    const size = (await cropHandle(page, 'left').boundingBox())!.width;
    expect(size).toBeCloseTo(20, 1);
    await page.mouse.wheel(0, 40);
    await expect.poll(() => scrolledTo(page)).toBe(40);
    await page.setViewportSize({ width: 1060, height: 720 });
    await expect.poll(async () => (await handlePlace(page, 'left'))[0]).toBeCloseTo(place[0], 1);
    expect((await handlePlace(page, 'left'))[1]).toBeCloseTo(place[1], 1);
    expect((await cropHandle(page, 'left').boundingBox())!.width).toBeCloseTo(size, 1);
    await pull(page, 'left', [30, 0]);
    await page.keyboard.press('Enter');
    const now = await pictureNow(page);
    // The page is drawn smaller, so a screen pixel is more of a point.
    expect(Math.abs(now.x - 110)).toBeLessThan(2.5);
    expect(now.x + now.width).toBeCloseTo(260, 6);
  });

  test('on a small picture is made smaller, so that none covers another', async ({ page }) => {
    await openOne(page, { width: 24, height: 18 });
    await doubleClick(page, 72, 89);
    await expect(cropping(page)).toHaveCount(1);
    const boxes = await Promise.all(['top-left', 'top', 'left'].map(async (name) => (await cropHandle(page, name).boundingBox())!));
    const [corner, top, left] = boxes as [(typeof boxes)[0], (typeof boxes)[0], (typeof boxes)[0]];
    expect(corner.width).toBeLessThan(12);
    expect(corner.x + corner.width).toBeLessThanOrEqual(top.x + 0.1);
    expect(corner.y + corner.height).toBeLessThanOrEqual(left.y + 0.1);
  });
});

test.describe('a crop that is under way', () => {
  /** Opens one picture and crops 50 points off its left, without keeping it yet. */
  async function cropUnderWay(page: Page, ...others: LessonObject[]): Promise<void> {
    await openOne(page, {}, ...others);
    await doubleClick(page, 160, 155);
    await pull(page, 'left', [50, 0]);
  }

  test('is dropped by Esc, which leaves the picture as it was and does nothing else', async ({ page }) => {
    await cropUnderWay(page);
    await page.keyboard.press('Escape');
    await expect(cropping(page)).toHaveCount(0);
    expect(await selectedIds(page)).toEqual(['o1']);
    await expect(undoButton(page)).toBeDisabled();
    expect('crop' in (await pictureNow(page))).toBe(false);
  });

  test('leaves the whole of a group selected when it is dropped by Esc or kept by a click on the page', async ({ page }) => {
    const ends: Array<[string, () => Promise<void>]> = [
      ['Esc', () => page.keyboard.press('Escape')],
      ['a click on the page', async () => page.mouse.click(...(await pointOnScreen(page, 400, 500)))],
    ];
    for (const [what, end] of ends) {
      await openOne(page, { group: 'g1' }, rectangle({ group: 'g1' }));
      await doubleClick(page, 160, 155);
      await pull(page, 'left', [50, 0]);
      expect(await selectedIds(page), what).toEqual(['o1']);
      await end();
      await expect(cropping(page), what).toHaveCount(0);
      expect(await selectedIds(page), what).toEqual(['o1', 'o9']);
    }
  });

  test('is drawn above whatever else is on the page, and its handles are pressed before that', async ({ page }) => {
    // Over the left side of the picture, and on the layer above.
    await openOne(page, {}, rectangle({ layer: 'upper', x: 30, y: 120, width: 60, height: 70 }));
    expect(await colourAt(page, 75, 130)).toBe('rgb(223, 242, 225)');
    await doubleClick(page, 160, 155);
    expect(await colourAt(page, 75, 130)).toBe('red');
    await pull(page, 'left', [50, 0]);
    expect(await colourAt(page, 75, 130)).toMatch(DIM_RED);
    await page.keyboard.press('Enter');
    expectLeftCroppedBy50(await pictureNow(page));
  });

  test('is one step to undo, with a double-click on the picture part-way and more cropped after it', async ({ page }) => {
    await cropUnderWay(page);
    await doubleClick(page, 180, 180);
    await pull(page, 'bottom', [0, -30]);
    await page.keyboard.press('Enter');
    expect((await pictureNow(page)).crop).toMatchObject({ width: expect.closeTo(0.75, 2), height: expect.closeTo(0.8, 2) });
    await undoButton(page).click();
    await expect(undoButton(page)).toBeDisabled();
    expect('crop' in (await pictureNow(page))).toBe(false);
  });

  test('is kept by a click elsewhere on the page or beside it, which does nothing else', async ({ page }) => {
    for (const [x, y] of [[400, 110], [400, 500], [-8, 300]] as const) {
      await cropUnderWay(page, rectangle());
      await page.mouse.click(...(await pointOnScreen(page, x, y)));
      await expect(cropping(page), `${x}, ${y}`).toHaveCount(0);
      expect(await selectedIds(page)).toEqual(['o1']);
      expectLeftCroppedBy50(await pictureNow(page));
    }
  });

  test('is not ended by a press on the picture that misses the handles, on what shows or on what is cropped away', async ({ page }) => {
    await cropUnderWay(page);
    for (const [x, y] of [[180, 180], [80, 180]] as const) {
      await page.mouse.click(...(await pointOnScreen(page, x, y)));
      await doubleClick(page, x, y);
      await expect(cropping(page)).toHaveCount(1);
    }
    await page.keyboard.press('Enter');
    expectLeftCroppedBy50(await pictureNow(page));
  });

  test('is kept by a press on a button, which then does its work on the picture as cropped', async ({ page }) => {
    await cropUnderWay(page);
    await page.getByRole('region', { name: 'Arrange' }).getByRole('button', { name: 'Flip left to right' }).click();
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Flip/);
    const now = await pictureNow(page);
    expect(now.flipHorizontal).toBe(true);
    expectLeftCroppedBy50(now);
    await undoButton(page).click();
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Crop/);
  });

  test('is kept by a press on something that does not take the keyboard', async ({ page }) => {
    await cropUnderWay(page);
    await page.getByRole('complementary', { name: 'Layers' }).getByRole('heading').first().click();
    expectLeftCroppedBy50(await pictureNow(page));
  });

  test('is kept when a picture file is dropped on the page, with no press and no key', async ({ page }) => {
    await cropUnderWay(page);
    await dropFile(page, await pointOnScreen(page, 400, 500), 'flat.png', 'image/png', flatPng(40, 30));
    await picturesDrawn(page, 2);
    expectLeftCroppedBy50(await pictureNow(page));
  });

  /** Presses a button and lets it go a moment later, as a hand does, so that whatever the press changes has been drawn by then. */
  async function pressSlowly(page: Page, button: Locator): Promise<void> {
    const { x, y, width, height } = (await button.boundingBox())!;
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
    await page.mouse.up();
  }

  test('is kept and then undone by one click on Undo, in a lesson with no unsaved changes', async ({ page }) => {
    // Just opened, with nothing to undo until the crop is kept.
    await cropUnderWay(page);
    await expect(undoButton(page)).toBeDisabled();
    await pressSlowly(page, undoButton(page));
    await expect(undoButton(page)).toBeDisabled();
    await expect(redoButton(page)).toHaveAttribute('title', /^Redo Crop/);
    expect('crop' in (await pictureNow(page))).toBe(false);
    await redoButton(page).click();
    expectLeftCroppedBy50(await pictureNow(page));

    // Changed, saved, and then cropped.
    await openOne(page);
    await page.mouse.click(...(await pointOnScreen(page, 160, 155)));
    await page.keyboard.press('ArrowDown');
    await saveToDisk(page);
    await doubleClick(page, 160, 155);
    await pull(page, 'left', [50, 0]);
    await pressSlowly(page, undoButton(page));
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Move/);
    expect('crop' in (await pictureNow(page))).toBe(false);
  });

  test('is kept by one click on Redo, which has nothing to bring back after a crop that changed something', async ({ page }) => {
    const openWithRedo = async (): Promise<void> => {
      await openOne(page);
      await page.mouse.click(...(await pointOnScreen(page, 160, 155)));
      await page.keyboard.press('ArrowDown');
      await undoButton(page).click();
      await doubleClick(page, 160, 155);
    };
    await openWithRedo();
    await pull(page, 'left', [50, 0]);
    await pressSlowly(page, redoButton(page));
    await expect(redoButton(page)).toBeDisabled();
    expectLeftCroppedBy50(await pictureNow(page));

    // Just opened, with Redo grey all along.
    await cropUnderWay(page);
    await pressSlowly(page, redoButton(page));
    expectLeftCroppedBy50(await pictureNow(page));

    // With nothing changed by the crop, Redo still has what it had.
    await openWithRedo();
    await pressSlowly(page, redoButton(page));
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Move/);
    expect((await pictureNow(page)).y).toBe(81);
  });

  test('is kept when the keyboard is moved to a button or a field with Tab', async ({ page }) => {
    await cropUnderWay(page);
    await page.keyboard.press('Tab');
    expectLeftCroppedBy50(await pictureNow(page));
  });

  test('has Return to itself, whatever button was pressed before it', async ({ page }) => {
    await openOne(page);
    // The button is left with the keyboard. Return must not press it again.
    await page.getByRole('button', { name: 'New portrait page' }).click();
    await expect(counter(page)).toHaveText('2 / 3');
    await page.getByRole('button', { name: 'Previous page' }).click();
    await doubleClick(page, 160, 155);
    await pull(page, 'left', [50, 0]);
    await page.keyboard.press('Enter');
    await expect(counter(page)).toHaveText('1 / 3');
    expectLeftCroppedBy50(await pictureNow(page));
  });

  test('is kept by going to another page, another tool or Teach, and by saving', async ({ page }) => {
    const leaving: Array<[string, () => Promise<void>]> = [
      ['another page', async () => {
        await page.keyboard.press('PageDown');
        await expect(counter(page)).toHaveText('2 / 2');
      }],
      ['another tool', async () => {
        await page.keyboard.press('b');
        await expectTool(page, 'Pen');
        await page.keyboard.press('v');
      }],
      ['Teach', async () => {
        await teach(page);
        // Teach draws it cropped.
        expect(await colourAt(page, 100, 100)).toBe('rgb(255, 255, 255)');
        expect(await colourAt(page, 130, 100)).toBe('red');
        await modeButton(page, 'Prep').click();
      }],
      ['saving', async () => {
        await page.keyboard.press('Meta+s');
        await expect(page.locator('header .state')).toHaveCount(0);
      }],
    ];
    for (const [what, leave] of leaving) {
      await cropUnderWay(page);
      await leave();
      await expect(cropping(page), what).toHaveCount(0);
      expectLeftCroppedBy50(await pictureNow(page));
    }
  });

  test('is over when another lesson is opened, and nothing of it is in that one', async ({ page }) => {
    await cropUnderWay(page);
    const assets: AssetMap = new Map();
    const flat = await addAsset(assets, flatPng(40, 30), 'png');
    await writeDiskFile(page, 'Other.op', writeLessonFile({ lesson: lessonWith([picture('o1', flat)]), assets }));
    await setDisk(page, { open: 'Other.op' });
    page.on('dialog', (dialog) => void dialog.accept());
    await page.keyboard.press('Meta+o');
    await expect(lessonName(page)).toHaveText('Other');
    await expect(cropping(page)).toHaveCount(0);
    expect('crop' in (await objectsNow(page, 'Other'))[0]!).toBe(false);
  });

  test('is kept by any other shortcut, which then does what it does to the picture as cropped', async ({ page }) => {
    // Undo takes back the crop, as the last thing done, and Redo brings it again.
    await cropUnderWay(page);
    await page.keyboard.press('Meta+z');
    await expect(cropping(page)).toHaveCount(0);
    expect('crop' in (await pictureNow(page))).toBe(false);
    await page.keyboard.press('Shift+Meta+z');
    expectLeftCroppedBy50(await pictureNow(page));

    // An arrow nudges it.
    await cropUnderWay(page);
    await page.keyboard.press('ArrowDown');
    const nudged = await pictureNow(page);
    expect(nudged.y).toBe(81);
    expectLeftCroppedBy50({ ...nudged, y: 80 });

    // Duplicate, and copy and paste, make copies that are cropped as it is.
    await cropUnderWay(page);
    await page.keyboard.press('Meta+d');
    await picturesDrawn(page, 2);
    const [original, copy] = (await objectsNow(page)) as [ImageObject, ImageObject];
    expectLeftCroppedBy50(original);
    expect(copy.crop).toEqual(original.crop);
    await cropUnderWay(page);
    await page.keyboard.press('ControlOrMeta+c');
    await expect(cropping(page)).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+v');
    await picturesDrawn(page, 2);
    const [, pasted] = (await objectsNow(page)) as [ImageObject, ImageObject];
    expect(pasted.crop).toEqual((await pictureNow(page)).crop);

    // Delete deletes it: two steps, so Undo gives back a cropped picture.
    await cropUnderWay(page);
    await page.keyboard.press('Backspace');
    await expect(page.locator('.op-image')).toHaveCount(0);
    await undoButton(page).click();
    expectLeftCroppedBy50(await pictureNow(page));
  });

  test('has its resize handles go with the picture from the first step of an arrow key that keeps it', async ({ page }) => {
    await cropUnderWay(page);
    await page.keyboard.down('Shift');
    await page.keyboard.down('ArrowDown');
    await expect(page.locator('.op-handle')).toHaveCount(4);
    const [shown, handle] = [(await drawn(page, 'o1').boundingBox())!, (await page.locator('.op-handle[data-handle="top-left"]').boundingBox())!];
    expect(handle.x + handle.width / 2).toBeCloseTo(shown.x, 1);
    expect(handle.y + handle.height / 2).toBeCloseTo(shown.y, 1);
    await page.keyboard.up('ArrowDown');
    await page.keyboard.up('Shift');
    expect((await pictureNow(page)).y).toBe(90);
  });

  test('deletes the picture alone out of its group, which is what was selected while it was cropped', async ({ page }) => {
    await openOne(page, { group: 'g1' }, rectangle({ group: 'g1' }));
    await doubleClick(page, 160, 155);
    await page.keyboard.press('Backspace');
    const left = await objectsNow(page);
    expect(left.map((object) => object.id)).toEqual(['o9']);
  });

  test('is kept as it was before a handle that is still held was dragged, when a shortcut is pressed', async ({ page }) => {
    await cropUnderWay(page);
    await pull(page, 'right', [-80, 0], false);
    await page.keyboard.press('Meta+s');
    await expect(cropping(page)).toHaveCount(0);
    await page.mouse.move(...(await pointOnScreen(page, 300, 300)));
    await page.mouse.up();
    expectLeftCroppedBy50(await pictureNow(page));
  });

  test('is kept by a click on a row in the Layers panel, which then selects it', async ({ page }) => {
    await cropUnderWay(page, rectangle());
    await layerRow(page, 'Rectangle').locator('.pick').click();
    expect(await selectedIds(page)).toEqual(['o9']);
    expectLeftCroppedBy50(await pictureNow(page));
  });
});

test.describe('cropping with a pen or a finger', () => {
  test('a pen double-clicks a picture and drags a handle as a mouse does', async ({ page }) => {
    await openOne(page);
    const chrome = await page.context().newCDPSession(page);
    const send = async (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', [x, y]: [number, number], clickCount = 1): Promise<void> => {
      await chrome.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount, pointerType: 'pen', force: 0.4 });
    };
    const middle = await pointOnScreen(page, 160, 155);
    for (const count of [1, 2]) {
      await send('mousePressed', middle, count);
      await send('mouseReleased', middle, count);
    }
    await expect(cropping(page)).toHaveCount(1);
    const [x, y] = await handlePlace(page, 'left');
    await send('mousePressed', await pointOnScreen(page, x, y));
    for (const by of [20, 50]) await send('mouseMoved', await pointOnScreen(page, x + by, y));
    await send('mouseReleased', await pointOnScreen(page, x + 50, y));
    await page.keyboard.press('Enter');
    expectLeftCroppedBy50(await pictureNow(page));
  });

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true });

    test('a finger drags a handle without scrolling the page, and a second finger meanwhile does nothing', async ({ page }) => {
      await openOne(page);
      const middle = await pointOnScreen(page, 160, 155);
      await page.touchscreen.tap(...middle);
      await page.touchscreen.tap(...middle);
      await expect(cropping(page)).toHaveCount(1);

      const chrome = await page.context().newCDPSession(page);
      const [x, y] = await handlePlace(page, 'left');
      const finger = async (by: number) => {
        const [left, top] = await pointOnScreen(page, x + by, y + by);
        return { x: left, y: top, id: 1 };
      };
      const [otherX, otherY] = await pointOnScreen(page, 400, 400);
      const other = { x: otherX, y: otherY, id: 2 };
      await chrome.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [await finger(0)] });
      await chrome.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [await finger(20)] });
      await chrome.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [await finger(20), other] });
      await expect(cropping(page)).toHaveCount(1);
      await chrome.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [await finger(50), other] });
      await chrome.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      expect(await scrolledTo(page)).toBe(0);
      await expect(cropping(page)).toHaveCount(1);

      // A tap elsewhere keeps it.
      await page.touchscreen.tap(otherX, otherY);
      await expect(cropping(page)).toHaveCount(0);
      await expect(viewport(page)).toHaveAttribute('data-tool', 'select');
      expectLeftCroppedBy50(await pictureNow(page));
    });
  });
});
