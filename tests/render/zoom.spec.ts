import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import type { Scrolling } from '../../playwright.config';
import { addAsset, readLessonFile, writeLessonFile } from '../../src/format';
import type { AssetMap, ImageObject, InkObject, Lesson, LessonObject, ShapeObject, TextObject } from '../../src/format';
import { quartersPng } from '../helpers/picture-files';
import { fakeDisk, readDiskFile, saveToDisk } from './helpers/disk';
import { counter, dragOnPage, element, expectTool, handle, layerRow, layers, openLessonFile, picturesDrawn, pointOnScreen, prep, selectedIds, sheet, teach, toolButton, viewport } from './helpers/page';

/**
 * Zoom, and what is off the page.
 *
 * While a lesson is prepared the page can be drawn bigger or smaller than
 * fitted, by the control in the corner of the page area, by keys and by a
 * pinch, and scrolled about. Objects can be moved off the page, where they
 * show on the grey, as far as a page's width or height clear of it. While
 * teaching the page is fitted, and nothing beyond its edge is seen or pressed.
 *
 * No test can pinch a trackpad. Chrome gives a pinch to the page as a wheel
 * turned with Control held, and that is what stands in for one here.
 */

const LOOK = { fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
const rect = (id: string, x: number, y: number, width: number, height: number, label: string): ShapeObject => ({ id, type: 'shape', layer: 'middle', z: Number(id.slice(1)), shape: 'rect', x, y, width, height, ...LOOK, label });

/**
 * Two pages. The first is portrait: a box `o1` near the top, a box `o2` down
 * and right of it, a picture `o3` below, and a box `o4` that hangs half off
 * the left edge. No two of them line up. The second is landscape, with one
 * box and one level stroke of ink, `o7`, from 350 to 450 across.
 */
function lesson(png: string): Lesson {
  const picture: ImageObject = { id: 'o3', type: 'image', layer: 'middle', z: 3, x: 60, y: 420, width: 200, height: 150, asset: png };
  const stroke: InkObject = { id: 'o7', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 6, points: Array.from({ length: 21 }, (_, step) => [350 + step * 5, 300, 0.5]) };
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Zoom',
    pages: [
      { id: 'p1', size: [612, 792], background: null, objects: [rect('o1', 100, 100, 120, 50, 'A'), rect('o2', 300, 300, 80, 60, 'B'), picture, rect('o4', -60, 200, 120, 50, 'Half')] },
      { id: 'p2', size: [792, 612], background: null, objects: [rect('o6', 100, 100, 120, 50, 'Wide'), stroke] },
    ],
  };
}

const zoomControl = (page: Page): Locator => page.getByRole('group', { name: 'Zoom' });
const zoomButton = (page: Page, name: 'Zoom in' | 'Zoom out' | 'Fit'): Locator => zoomControl(page).getByRole('button', { name });
const percent = (page: Page): Locator => zoomControl(page).locator('.percent');

/** Screen pixels to the point, as the page is drawn now. */
const scaleNow = (page: Page): Promise<number> =>
  page.locator('.op-surface').evaluate((surface) => surface.getBoundingClientRect().width / (surface as HTMLElement).offsetWidth);

/** The point of the page, in points, that is at a point on screen. */
async function pagePointAt(page: Page, x: number, y: number): Promise<[number, number]> {
  const box = (await sheet(page).boundingBox())!;
  const scale = await scaleNow(page);
  return [(x - box.x) / scale, (y - box.y) / scale];
}

/** The middle of the page area, on screen. */
async function middleOfArea(page: Page): Promise<[number, number]> {
  return viewport(page).evaluate((area) => {
    const box = area.getBoundingClientRect();
    return [box.left + area.clientWidth / 2, box.top + area.clientHeight / 2] as [number, number];
  });
}

/** How far the page area is scrolled, across and down, in screen pixels. */
const scrolled = (page: Page): Promise<[number, number]> => viewport(page).evaluate((area) => [area.scrollLeft, area.scrollTop] as [number, number]);

/** Scrolls the page area, as two fingers would, to leave a point of the page in the middle of it, or as near as there is ground for. */
async function bringToMiddle(page: Page, x: number, y: number): Promise<void> {
  const [atX, atY] = await pointOnScreen(page, x, y);
  const [middleX, middleY] = await middleOfArea(page);
  await viewport(page).evaluate((area, [dx, dy]) => area.scrollBy(dx!, dy!), [atX - middleX, atY - middleY]);
}

/** Zooms with the control's buttons until it says a percent. */
async function zoomTo(page: Page, wanted: number): Promise<void> {
  for (let presses = 0; presses < 12; presses++) {
    const now = Number((await percent(page).textContent())!.replace('%', ''));
    if (now === wanted) return;
    await zoomButton(page, now < wanted ? 'Zoom in' : 'Zoom out').click();
  }
  await expect(percent(page)).toHaveText(`${wanted}%`);
}

/**
 * What stands in for two fingers pinching on the trackpad with the pointer
 * at a point on screen: the wheel turned with Control held, a little at a
 * time, which is how Chrome gives a pinch to a page. Up is fingers parting.
 */
async function pinch(page: Page, at: [number, number], deltaY: number, times: number): Promise<void> {
  await page.mouse.move(...at);
  await page.keyboard.down('Control');
  for (let turn = 0; turn < times; turn++) await page.mouse.wheel(0, deltaY);
  await page.keyboard.up('Control');
}

/**
 * The whole pixel on screen nearest a point of the page, and the point of
 * the page that is under it. A wheel is heard at a whole pixel, wherever in
 * it the pointer is, so that is where a pinch is about.
 */
async function pixelAt(page: Page, x: number, y: number): Promise<{ at: [number, number]; under: [number, number] }> {
  const [atX, atY] = await pointOnScreen(page, x, y);
  const at: [number, number] = [Math.round(atX), Math.round(atY)];
  return { at, under: await pagePointAt(page, ...at) };
}

/** The objects on a page of the lesson in the window, read from a saved copy. */
async function objectsNow(page: Page, pageNumber = 1): Promise<LessonObject[]> {
  await saveToDisk(page);
  return readLessonFile((await readDiskFile(page, 'Zoom.op'))!).lesson.pages[pageNumber - 1]!.objects;
}

/** One object of the first page, with its numbers to the nearest point. */
async function placed(page: Page, id: string): Promise<{ x: number; y: number; width: number; height: number; rotation: number }> {
  const object = (await objectsNow(page)).find((each) => each.id === id) as ShapeObject;
  return { x: Math.round(object.x), y: Math.round(object.y), width: Math.round(object.width), height: Math.round(object.height), rotation: Math.round(object.rotation ?? 0) };
}

/** Which object, if any, a press at a point of the page, in points, would land on. */
async function objectUnder(page: Page, x: number, y: number): Promise<string | null> {
  const at = await pointOnScreen(page, x, y);
  return page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)?.closest<HTMLElement>('[data-object-id]')?.dataset.objectId ?? null, at);
}

/** Drags from the middle of something on screen to a point of the page, in points. */
async function pullTo(page: Page, from: Locator, x: number, y: number): Promise<void> {
  const box = (await from.boundingBox())!;
  const start: [number, number] = [box.x + box.width / 2, box.y + box.height / 2];
  const end = await pointOnScreen(page, x, y);
  await page.mouse.move(...start);
  await page.mouse.down();
  await page.mouse.move((start[0] + end[0]) / 2, (start[1] + end[1]) / 2, { steps: 3 });
  await page.mouse.move(...end, { steps: 3 });
  await page.mouse.up();
}

/** Opens the app on the lesson. */
async function openTheLesson(page: Page): Promise<void> {
  await page.goto('./');
  const assets: AssetMap = new Map();
  const png = await addAsset(assets, quartersPng(), 'png');
  await openLessonFile(page, 'Zoom', writeLessonFile({ lesson: lesson(png), assets }));
  await picturesDrawn(page, 1);
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await openTheLesson(page);
});

test.describe('the zoom control', () => {
  test('is in the corner of the page area while preparing, and starts at the page fitted', async ({ page }) => {
    await expect(percent(page)).toHaveText('100%');
    await expect(zoomButton(page, 'Fit')).toBeDisabled();
    // In the corner under the page area: at its right, and just below it.
    const area = (await viewport(page).boundingBox())!;
    const control = (await zoomControl(page).boundingBox())!;
    expect(area.x + area.width - (control.x + control.width)).toBeLessThan(40);
    expect(control.y - (area.y + area.height)).toBeGreaterThanOrEqual(0);
    expect(control.y - (area.y + area.height)).toBeLessThan(12);
    await expect(viewport(page)).not.toHaveAttribute('data-zoomed');
  });

  test('is over no part of the page, fitted, portrait or landscape, wherever the page is scrolled to', async ({ page }) => {
    /** How much of the sheet that shows is under the control, in square pixels. */
    const covered = async (): Promise<number> => {
      const [paper, area, control] = await Promise.all([sheet(page).boundingBox(), viewport(page).boundingBox(), zoomControl(page).boundingBox()]);
      const overlap = (from: number, to: number, otherFrom: number, otherTo: number): number => Math.max(0, Math.min(to, otherTo) - Math.max(from, otherFrom));
      const shows = { x: Math.max(paper!.x, area!.x), y: Math.max(paper!.y, area!.y), right: Math.min(paper!.x + paper!.width, area!.x + area!.width), bottom: Math.min(paper!.y + paper!.height, area!.y + area!.height) };
      return overlap(shows.x, shows.right, control!.x, control!.x + control!.width) * overlap(shows.y, shows.bottom, control!.y, control!.y + control!.height);
    };
    const end = await viewport(page).evaluate((area) => area.scrollHeight - area.clientHeight);
    expect(end).toBeGreaterThan(0);
    for (const top of [0, end / 2, end]) {
      await viewport(page).evaluate((area, to) => area.scrollTo(0, to), top);
      expect(await covered(), `scrolled to ${top}`).toBe(0);
    }
    // The bottom right corner of the page is there to be pressed.
    const corner = (await sheet(page).boundingBox())!;
    await page.mouse.click(corner.x + corner.width - 3, corner.y + corner.height - 3);
    await expect(percent(page)).toHaveText('100%');

    // A landscape page in a window so short that the page fills its area from top to bottom.
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    await page.setViewportSize({ width: 1280, height: 420 });
    await expect.poll(async () => (await sheet(page).boundingBox())!.height).toBeLessThan(380);
    expect(await covered()).toBe(0);
  });

  test('steps the page bigger and smaller, says how big as a percent of fitted, and fits it again', async ({ page }) => {
    const fitted = (await sheet(page).boundingBox())!;
    await zoomButton(page, 'Zoom in').click();
    await expect(percent(page)).toHaveText('125%');
    expect((await sheet(page).boundingBox())!.width).toBeCloseTo(fitted.width * 1.25, 0);
    await zoomButton(page, 'Zoom in').click();
    await expect(percent(page)).toHaveText('150%');
    expect((await sheet(page).boundingBox())!.height).toBeCloseTo(fitted.height * 1.5, 0);

    await zoomButton(page, 'Fit').click();
    await expect(percent(page)).toHaveText('100%');
    const again = (await sheet(page).boundingBox())!;
    expect([again.x, again.y, again.width, again.height]).toEqual([fitted.x, fitted.y, fitted.width, fitted.height]);
    expect(await scrolled(page)).toEqual([0, 0]);

    await zoomButton(page, 'Zoom out').click();
    await expect(percent(page)).toHaveText('75%');
    expect((await sheet(page).boundingBox())!.width).toBeCloseTo(fitted.width * 0.75, 0);
  });

  test('goes from a quarter of fitted to eight times, and no further either way', async ({ page }) => {
    const seen: string[] = [];
    while (await zoomButton(page, 'Zoom out').isEnabled()) {
      await zoomButton(page, 'Zoom out').click();
      seen.push((await percent(page).textContent())!);
    }
    expect(seen).toEqual(['75%', '67%', '50%', '33%', '25%']);
    seen.length = 0;
    while (await zoomButton(page, 'Zoom in').isEnabled()) {
      await zoomButton(page, 'Zoom in').click();
      seen.push((await percent(page).textContent())!);
    }
    expect(seen).toEqual(['33%', '50%', '67%', '75%', '100%', '125%', '150%', '200%', '300%', '400%', '600%', '800%']);
  });

  test('zooms about the middle of the page area', async ({ page }) => {
    await zoomTo(page, 150);
    await bringToMiddle(page, 400, 500);
    const before = await pagePointAt(page, ...(await middleOfArea(page)));
    await zoomButton(page, 'Zoom in').click();
    await expect(percent(page)).toHaveText('200%');
    const after = await pagePointAt(page, ...(await middleOfArea(page)));
    expect(after[0]).toBeCloseTo(before[0], 0);
    expect(after[1]).toBeCloseTo(before[1], 0);
  });
});

test.describe('the keys that zoom', () => {
  test('are Command and Option with plus, minus and nought', async ({ page }) => {
    await page.keyboard.press('Meta+Alt+Equal');
    await expect(percent(page)).toHaveText('125%');
    await page.keyboard.press('Meta+Alt+Shift+Equal');
    await expect(percent(page)).toHaveText('150%');
    await page.keyboard.press('Meta+Alt+Minus');
    await expect(percent(page)).toHaveText('125%');
    await page.keyboard.press('Meta+Alt+Digit0');
    await expect(percent(page)).toHaveText('100%');
  });

  test('are the same on the numeric keypad', async ({ page }) => {
    await page.keyboard.press('Meta+Alt+NumpadAdd');
    await expect(percent(page)).toHaveText('125%');
    await page.keyboard.press('Meta+Alt+NumpadAdd');
    await page.keyboard.press('Meta+Alt+NumpadSubtract');
    await expect(percent(page)).toHaveText('125%');
    await page.keyboard.press('Meta+Alt+Numpad0');
    await expect(percent(page)).toHaveText('100%');
  });

  test('are said on the buttons', async ({ page }) => {
    await expect(zoomButton(page, 'Zoom in')).toHaveAttribute('title', 'Zoom in (⌥⌘+)');
    await expect(zoomButton(page, 'Zoom out')).toHaveAttribute('title', 'Zoom out (⌥⌘−)');
    await expect(zoomButton(page, 'Fit')).toHaveAttribute('title', 'Fit the page to its area (⌥⌘0)');
  });
});

test.describe('a pinch on the trackpad', () => {
  /** Notes, for each wheel event that reaches the window, whether the app stopped the browser from acting on it. */
  async function noteWheels(page: Page): Promise<() => Promise<boolean[]>> {
    await page.evaluate(() => {
      const stopped: boolean[] = [];
      (window as unknown as { __wheels: boolean[] }).__wheels = stopped;
      window.addEventListener('wheel', (event) => stopped.push(event.defaultPrevented));
    });
    return () => page.evaluate(() => (window as unknown as { __wheels: boolean[] }).__wheels);
  }

  test('zooms the page about the pointer, and never the browser’s own window', async ({ page }) => {
    const wheels = await noteWheels(page);
    const { at, under: before } = await pixelAt(page, 200, 150);
    // Each hundredth of the wheel is as much again: five turns of twenty are 2.72 times.
    await pinch(page, at, -20, 5);
    await expect(percent(page)).toHaveText('272%');
    const under = await pagePointAt(page, ...at);
    expect(under[0]).toBeCloseTo(before[0], 0);
    expect(under[1]).toBeCloseTo(before[1], 0);
    expect(await wheels()).toEqual([true, true, true, true, true]);
    expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1);

    // And the same pinch back ends where it began.
    await pinch(page, at, 20, 5);
    await expect(percent(page)).toHaveText('100%');
    expect((await pagePointAt(page, ...at))[0]).toBeCloseTo(before[0], 0);
  });

  test('in many small turns, as fingers make one, does not let the page creep under the pointer', async ({ page }) => {
    const { at, under: before } = await pixelAt(page, 200, 150);
    await pinch(page, at, -2.5, 40);
    await expect(percent(page)).toHaveText('272%');
    // Within the pixel a browser may scroll by, however many turns it took.
    const scale = await scaleNow(page);
    const under = await pagePointAt(page, ...at);
    expect(Math.abs(under[0] - before[0]) * scale).toBeLessThan(1.01);
    expect(Math.abs(under[1] - before[1]) * scale).toBeLessThan(1.01);
  });

  test('after the page area has moved in the window at the size it was, is about what is under the pointer then', async ({ page }) => {
    const { at } = await pixelAt(page, 200, 150);
    await pinch(page, at, -20, 2);
    // As when something above it comes and something below it goes.
    await viewport(page).evaluate((area) => void (area.style.transform = 'translate(24px, 40px)'));
    const scrolledBefore = await scrolled(page);
    const before = await pagePointAt(page, ...at);
    await pinch(page, at, -20, 1);
    expect(await scrolled(page)).not.toEqual(scrolledBefore);
    const under = await pagePointAt(page, ...at);
    expect(under[0]).toBeCloseTo(before[0], 0);
    expect(under[1]).toBeCloseTo(before[1], 0);
  });

  test.describe('in a browser zoomed far out', () => {
    // A pixel of the screen is four of the page's. A scroll then lands on one of the screen's, which the browser made
    // out to be so here does not do: it lands on any of the page's. So that much is stood in for.
    test.use({ deviceScaleFactor: 0.25 });

    test('in many small turns, does not let the page creep under the pointer', async ({ page }) => {
      await viewport(page).evaluate((area) => {
        const onScreen = (along: number): number => Math.round(along / 4) * 4;
        area.scrollTo = ((left: number, top: number) => Element.prototype.scrollTo.call(area, onScreen(left), onScreen(top))) as typeof area.scrollTo;
      });
      const { at, under: before } = await pixelAt(page, 200, 150);
      // Within half a pixel of the screen, which is where a scroll lands. Chrome gives the page a turn as so many of the page's pixels: four times what is asked for here.
      await pinch(page, at, -2.5 / 4, 40);
      await expect(percent(page)).toHaveText('272%');
      const scale = await scaleNow(page);
      const under = await pagePointAt(page, ...at);
      expect(Math.abs(under[0] - before[0]) * scale).toBeLessThan(2.01);
      expect(Math.abs(under[1] - before[1]) * scale).toBeLessThan(2.01);
    });
  });

  test('after the window has changed size, is about what is under the pointer then', async ({ page }) => {
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    // Pinched small about the middle of the page area, a landscape page has nothing to scroll over, before or after.
    // The middle is of the area a zoomed page has, which is less where its scrollbars take up room.
    await zoomTo(page, 33);
    const [x, y] = await middleOfArea(page);
    const at: [number, number] = [Math.round(x), Math.round(y)];
    await pinch(page, at, 22.5, 2);
    await expect(percent(page)).toHaveText('25%');
    expect(await scrolled(page)).toEqual([0, 0]);
    // A narrower window fits the page afresh, and moves it under the pointer, which stays where it was.
    await page.setViewportSize({ width: 1080, height: 720 });
    await expect.poll(async () => (await middleOfArea(page))[0]).toBeLessThan(x - 50);
    // The page is told of the new size a moment later, and is laid out in it then: its ground, which was as wide as the area was, is as wide as the area is.
    await expect.poll(() => viewport(page).evaluate((area) => area.scrollWidth - area.clientWidth)).toBe(0);
    expect(await scrolled(page)).toEqual([0, 0]);
    const before = await pagePointAt(page, ...at);
    await pinch(page, at, -22.5, 8);
    const scale = await scaleNow(page);
    const under = await pagePointAt(page, ...at);
    expect(Math.abs(under[0] - before[0]) * scale).toBeLessThan(1.01);
    expect(Math.abs(under[1] - before[1]) * scale).toBeLessThan(1.01);
  });

  test('after one that ran out of ground to scroll over, is about what is under the pointer by then', async ({ page }) => {
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    // Pinched small, a landscape page has nothing to scroll over: what was under the pointer, off to one side, cannot be kept there.
    const [x, y] = await middleOfArea(page);
    const at: [number, number] = [Math.round(x) + 150, Math.round(y) + 60];
    const began = await pagePointAt(page, ...at);
    await pinch(page, at, 22.5, 8);
    await expect(percent(page)).toHaveText('25%');
    expect(await scrolled(page)).toEqual([0, 0]);
    const before = await pagePointAt(page, ...at);
    expect(Math.abs(before[0] - began[0])).toBeGreaterThan(100);
    await pinch(page, at, -22.5, 3);
    await expect(percent(page)).toHaveText('49%');
    const scale = await scaleNow(page);
    const under = await pagePointAt(page, ...at);
    expect(Math.abs(under[0] - before[0]) * scale).toBeLessThan(1.01);
    expect(Math.abs(under[1] - before[1]) * scale).toBeLessThan(1.01);
  });

  test('made before the page has been laid out in a window that has just changed size, is about what is under the pointer on screen', async ({ page }) => {
    // The page is told of its area's new size a moment after the size changes. Here that moment is held until let go.
    await page.addInitScript(() => {
      const held: Array<() => void> = [];
      const hold = {
        on: false,
        letGo: () => {
          hold.on = false;
          held.splice(0).forEach((tell) => tell());
        },
      };
      (window as unknown as { __resizes: typeof hold }).__resizes = hold;
      window.ResizeObserver = class extends ResizeObserver {
        constructor(told: ResizeObserverCallback) {
          super((entries, observer) => (hold.on ? void held.push(() => told(entries, observer)) : told(entries, observer)));
        }
      };
    });
    await openTheLesson(page);
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    await zoomTo(page, 33);
    const [x, y] = await middleOfArea(page);
    const at: [number, number] = [Math.round(x), Math.round(y)];
    await pinch(page, at, 22.5, 2);
    await expect(percent(page)).toHaveText('25%');

    await page.evaluate(() => ((window as unknown as { __resizes: { on: boolean } }).__resizes.on = true));
    // A little narrower: the middle of the area moves by less than the first turn of the pinch has ground to scroll over.
    await page.setViewportSize({ width: 1220, height: 720 });
    await expect.poll(async () => (await middleOfArea(page))[0]).toBeLessThan(x - 20);
    // Not laid out afresh yet: the ground is still as wide as the area was.
    expect(await viewport(page).evaluate((area) => area.scrollWidth - area.clientWidth)).toBeGreaterThan(50);
    const before = await pagePointAt(page, ...at);
    await pinch(page, at, -22.5, 3);
    await expect(percent(page)).toHaveText('49%');
    const scale = await scaleNow(page);
    const under = await pagePointAt(page, ...at);
    // Across, where every turn has ground to scroll over. Down the first has none, and what was there is let go by.
    expect(Math.abs(under[0] - before[0]) * scale).toBeLessThan(1.01);
    // And being told of the new size afterwards moves nothing: the page was laid out in it by the pinch.
    await page.evaluate(() => (window as unknown as { __resizes: { on: boolean; letGo(): void } }).__resizes.letGo());
    const told = await pagePointAt(page, ...at);
    expect(Math.abs(told[0] - before[0]) * scale).toBeLessThan(1.01);
  });

  test('about a pointer off the page keeps the grey under it where it is', async ({ page }) => {
    await zoomTo(page, 50);
    const { at, under: before } = await pixelAt(page, -150, 300);
    await pinch(page, at, -10, 3);
    await expect(percent(page)).toHaveText('67%');
    // To the pixel the page area is scrolled by, which at this size is more than a point.
    const under = await pagePointAt(page, ...at);
    expect(Math.abs(under[0] - before[0])).toBeLessThan(2);
    expect(Math.abs(under[1] - before[1])).toBeLessThan(2);
  });

  test('made slowly, in turns too small to read as more than 100% each, still zooms the page', async ({ page }) => {
    const at = await pointOnScreen(page, 200, 150);
    await pinch(page, at, -0.3, 1);
    await expect(percent(page)).toHaveText('100%');
    await expect(viewport(page)).not.toHaveAttribute('data-zoomed');
    await pinch(page, at, -0.3, 1);
    await expect(percent(page)).toHaveText('101%');
    await expect(viewport(page)).toHaveAttribute('data-zoomed');
    // Back to what reads 100% is the page fitted, laid out as fitted.
    await pinch(page, at, 0.8, 1);
    await expect(percent(page)).toHaveText('100%');
    await expect(viewport(page)).not.toHaveAttribute('data-zoomed');
    await expect(zoomButton(page, 'Fit')).toBeDisabled();
  });

  test('on a landscape page zooms about the pointer too', async ({ page }) => {
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    const { at, under: before } = await pixelAt(page, 600, 450);
    await pinch(page, at, -20, 4);
    await expect(percent(page)).toHaveText('223%');
    const under = await pagePointAt(page, ...at);
    expect(under[0]).toBeCloseTo(before[0], 0);
    expect(under[1]).toBeCloseTo(before[1], 0);
  });

  test('over a panel, the top bar or the zoom control zooms nothing, and is not left to the browser there either', async ({ page }) => {
    const wheels = await noteWheels(page);
    for (const over of [layers(page), page.locator('header'), zoomControl(page), toolButton(page, 'Pen')]) {
      const box = (await over.boundingBox())!;
      await pinch(page, [box.x + box.width / 2, box.y + box.height / 2], -20, 1);
    }
    expect(await wheels()).toEqual([true, true, true, true]);
    await expect(percent(page)).toHaveText('100%');
  });

  test('does nothing while teaching, and still is not left to the browser', async ({ page }) => {
    await teach(page);
    const wheels = await noteWheels(page);
    const fitted = (await sheet(page).boundingBox())!;
    await pinch(page, [fitted.x + 200, fitted.y + 200], -20, 3);
    expect(await wheels()).toEqual([true, true, true]);
    expect((await sheet(page).boundingBox())!.width).toBe(fitted.width);
    await prep(page);
    await expect(percent(page)).toHaveText('100%');
  });
});

test.describe('a zoomed page', () => {
  test('is scrolled both ways by two fingers or the wheel, and a fitted landscape page not at all', async ({ page }) => {
    await zoomTo(page, 200);
    const before = await scrolled(page);
    await page.mouse.move(...(await middleOfArea(page)));
    await page.mouse.wheel(40, 30);
    await expect.poll(() => scrolled(page)).toEqual([before[0] + 40, before[1] + 30]);

    await zoomButton(page, 'Fit').click();
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    await page.mouse.wheel(40, 30);
    // Fixed wait (nothing): for the page to scroll, had it been going to. A scroll later than this is passed over.
    await page.waitForTimeout(200);
    expect(await scrolled(page)).toEqual([0, 0]);
  });

  test('has the grey round it to scroll over, as far as an object can be from the page and half a page more', async ({ page }) => {
    await zoomTo(page, 200);
    const size = (await sheet(page).boundingBox())!;
    const room = await viewport(page).evaluate((area) => [area.scrollWidth, area.scrollHeight]);
    expect(room[0]).toBeCloseTo(size.width * 4, 0);
    expect(room[1]).toBeCloseTo(size.height * 4, 0);
  });

  test('is moved by a drag with Space held, whatever the tool, and nothing is drawn or picked up', async ({ page }) => {
    await zoomTo(page, 150);
    await bringToMiddle(page, 160, 125);
    for (const key of ['b', 'v', 'u']) {
      await page.keyboard.press(key);
      const before = await scrolled(page);
      const at = await pointOnScreen(page, 160, 125);
      await page.mouse.move(...at);
      await page.keyboard.down('Space');
      await expect(viewport(page)).toHaveClass(/is-page-held/);
      await page.mouse.down();
      await page.mouse.move(at[0] - 80, at[1] - 60, { steps: 4 });
      await page.mouse.up();
      await page.keyboard.up('Space');
      await expect(viewport(page)).not.toHaveClass(/is-page-held/);
      expect(await scrolled(page), key).toEqual([before[0] + 80, before[1] + 60]);
      await bringToMiddle(page, 160, 125);
    }
    await expect(page.locator('.op-ink')).toHaveCount(0);
    await expect(page.locator('.op-shape')).toHaveCount(3);
    expect(await placed(page, 'o1')).toMatchObject({ x: 100, y: 100 });

    // With Space let go, the tool is the tool again.
    await page.keyboard.press('b');
    await dragOnPage(page, [[150, 200], [200, 220]]);
    await expect(page.locator('.op-ink')).toHaveCount(1);
  });

  test('is moved by Space after a tool was picked with the mouse, which leaves its button with the keyboard', async ({ page }) => {
    await zoomTo(page, 150);
    await toolButton(page, 'Pen').click();
    expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent)).toContain('Pen');
    const before = await scrolled(page);
    const at = await middleOfArea(page);
    await page.mouse.move(...at);
    await page.keyboard.down('Space');
    await page.mouse.down();
    await page.mouse.move(at[0] - 50, at[1] - 40, { steps: 3 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    expect(await scrolled(page)).toEqual([before[0] + 50, before[1] + 40]);
    await expect(page.locator('.op-ink')).toHaveCount(0);
    await expectTool(page, 'Pen');
  });

  test('leaves Space to a control the keyboard was taken to, wherever the pointer rests', async ({ page }) => {
    // Tab, from the button before it: the keyboard is on Zoom in, with its ring showing, and the pointer is over the page.
    await page.mouse.move(...(await middleOfArea(page)));
    await zoomButton(page, 'Zoom out').focus();
    await page.keyboard.press('Tab');
    await expect(zoomButton(page, 'Zoom in')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(percent(page)).toHaveText('125%');
    await expect(viewport(page)).not.toHaveClass(/is-page-held/);
  });

  test('takes Space from a control the keyboard was taken to once the pointer has pressed it: it is then a button that was clicked', async ({ page }) => {
    await zoomButton(page, 'Zoom out').focus();
    await page.keyboard.press('Tab');
    await expect(zoomButton(page, 'Zoom in')).toBeFocused();
    // Pressed with the pointer, it still has the keyboard, and is no longer where the keyboard was taken.
    await zoomButton(page, 'Zoom in').click();
    await expect(percent(page)).toHaveText('125%');
    await expect(zoomButton(page, 'Zoom in')).toBeFocused();
    await page.mouse.move(...(await middleOfArea(page)));
    await page.keyboard.down('Space');
    await expect(viewport(page)).toHaveClass(/is-page-held/);
    await page.keyboard.up('Space');
    await expect(viewport(page)).not.toHaveClass(/is-page-held/);
    await expect(percent(page)).toHaveText('125%');
  });

  test('leaves Space to a control the keyboard was taken to with Option and Tab, which Chrome on a Mac takes from one control to the next as it does Tab', async ({ page }) => {
    await page.mouse.move(...(await middleOfArea(page)));
    await zoomButton(page, 'Zoom out').focus();
    await page.keyboard.press('Alt+Tab');
    // Only Chrome on a Mac moves the keyboard at that. Elsewhere it stays, and is put on the next control here, straight after
    // the key, so that the app's part is still held: a control the keyboard comes to after Tab with Option is one it was taken to.
    if (process.platform === 'darwin') await expect(zoomButton(page, 'Zoom in')).toBeFocused();
    else await zoomButton(page, 'Zoom in').focus();
    await page.keyboard.press('Space');
    await expect(percent(page)).toHaveText('125%');
    await expect(viewport(page)).not.toHaveClass(/is-page-held/);
  });

  for (const held of ['Meta', 'Control']) {
    test(`does not leave Space to a control the keyboard came to after Tab was pressed with ${held}: that is no step from one control to the next`, async ({ page }) => {
      await page.mouse.move(...(await middleOfArea(page)));
      await zoomButton(page, 'Zoom out').focus();
      await page.keyboard.press(`${held}+Tab`);
      // Wherever that left the keyboard, it is put on Zoom in by something other than a key, as when the app gives it back to a button.
      await zoomButton(page, 'Zoom in').focus();
      await page.keyboard.down('Space');
      await expect(viewport(page)).toHaveClass(/is-page-held/);
      await page.keyboard.up('Space');
      await expect(viewport(page)).not.toHaveClass(/is-page-held/);
      await expect(percent(page)).toHaveText('100%');
    });
  }

  test('held Space does nothing else, however often it repeats, and coming up does not press the button a click left the keyboard with', async ({ page }) => {
    await zoomTo(page, 150);
    // The keyboard is left with the Pen's button by a click, and the tool is then changed by a key: Space pressing that button would bring the pen back.
    await toolButton(page, 'Pen').click();
    await page.keyboard.press('v');
    await expectTool(page, 'Select');
    await expect(toolButton(page, 'Pen')).toBeFocused();
    await page.evaluate(() => {
      const heard: string[] = [];
      (window as unknown as { __space: string[] }).__space = heard;
      // Heard after the app has, so that what the app did about each is seen.
      for (const type of ['keydown', 'keyup'] as const) window.addEventListener(type, (event) => event.key === ' ' && heard.push(`${type}${event.repeat ? ' again' : ''}: ${event.defaultPrevented ? 'taken' : 'left to the browser'}`));
    });
    const before = await scrolled(page);
    await page.mouse.move(...(await middleOfArea(page)));
    // A key that is already down goes down again as it repeats.
    for (let times = 0; times < 4; times++) await page.keyboard.down('Space');
    await expect(viewport(page)).toHaveClass(/is-page-held/);
    await page.keyboard.up('Space');
    await expect(viewport(page)).not.toHaveClass(/is-page-held/);
    expect(await page.evaluate(() => (window as unknown as { __space: string[] }).__space)).toEqual(['keydown: taken', 'keydown again: taken', 'keydown again: taken', 'keydown again: taken', 'keyup: taken']);
    expect(await scrolled(page)).toEqual(before);
    await expectTool(page, 'Select');
  });

  // On a Mac, Option changes what a key types: Space with Option types a space that does not break, and that is
  // the key the browser names as Space comes up. Playwright's keyboard names it Space all the same, so the
  // key coming up is made here as a Mac's keyboard sends it.
  test('is let go when Space comes up with Option held, though the browser then names another key', async ({ page }) => {
    await page.mouse.move(...(await middleOfArea(page)));
    await page.keyboard.down('Space');
    await expect(viewport(page)).toHaveClass(/is-page-held/);
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: '\u00a0', code: 'Space', altKey: true, bubbles: true, cancelable: true })));
    await expect(viewport(page)).not.toHaveClass(/is-page-held/);
    await page.keyboard.up('Space');
  });

  /** Holds Space with the pointer in the middle of the page area and drags; says how far the page moved, in screen pixels. */
  async function spaceDrag(page: Page): Promise<[number, number]> {
    const before = await scrolled(page);
    const at = await middleOfArea(page);
    await page.mouse.move(...at);
    await page.keyboard.down('Space');
    await page.mouse.down();
    await page.mouse.move(at[0] - 50, at[1] - 40, { steps: 3 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    const after = await scrolled(page);
    return [after[0] - before[0], after[1] - before[1]];
  }
  const fileButton = (page: Page): Locator => page.getByRole('button', { name: 'File', exact: true });
  const fileMenu = (page: Page): Locator => page.getByRole('menu', { name: 'File' });
  const pageButton = (page: Page): Locator => page.getByRole('button', { name: 'Page', exact: true });
  const pageMenu = (page: Page): Locator => page.locator('#page-menu');

  test('is moved by Space after a screen opened with the mouse is closed by Esc, which gives its opener the keyboard back', async ({ page }) => {
    await zoomTo(page, 150);
    await toolButton(page, 'Pen').click();
    await fileButton(page).click();
    await fileMenu(page).getByRole('menuitem', { name: 'Settings…', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    // Tab goes about inside the screen, and Esc closes it: the File button has the keyboard again, and no key took it there.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(fileButton(page)).toBeFocused();
    expect(await spaceDrag(page)).toEqual([50, 40]);
    await expect(page.locator('.op-ink')).toHaveCount(0);
    await expect(fileMenu(page)).toBeHidden();
  });

  test('is moved by Space after a menu opened with the mouse closes on Enter, which gives its opener the keyboard back', async ({ page }) => {
    await zoomTo(page, 150);
    await toolButton(page, 'Pen').click();
    await pageButton(page).click();
    await pageMenu(page).getByRole('menuitem', { name: 'Duplicate Page', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(counter(page)).toHaveText('2 / 3');
    await expect(pageMenu(page)).toBeHidden();
    await expect(pageButton(page)).toBeFocused();
    expect(await spaceDrag(page)).toEqual([50, 40]);
    await expect(page.locator('.op-ink')).toHaveCount(0);
    await expect(pageMenu(page)).toBeHidden();
  });

  test('is moved by Space when the window comes back to a button a click left the keyboard with, after a key', async ({ page }) => {
    await zoomTo(page, 150);
    await toolButton(page, 'Pen').click();
    // An arrow is pressed, which on the first page turns to nothing, and then the window is left and come back to:
    // the button hears that it has the keyboard, again.
    await page.keyboard.press('ArrowLeft');
    await toolButton(page, 'Pen').evaluate((button) => {
      window.dispatchEvent(new Event('blur'));
      button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(await spaceDrag(page)).toEqual([50, 40]);
    await expect(page.locator('.op-ink')).toHaveCount(0);
  });

  test('leaves Space to a control the keyboard was taken to before, when a menu closing gives it the keyboard back', async ({ page }) => {
    // Tab as far as the Page button, open its menu with Enter, and choose from it with Enter.
    await page.mouse.move(...(await middleOfArea(page)));
    for (let tabs = 0; tabs < 40 && !(await pageButton(page).evaluate((button) => button === document.activeElement)); tabs++) await page.keyboard.press('Tab');
    await expect(pageButton(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(pageMenu(page)).toBeVisible();
    await pageMenu(page).getByRole('menuitem', { name: 'Duplicate Page', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(counter(page)).toHaveText('2 / 3');
    await expect(pageMenu(page)).toBeHidden();
    await expect(pageButton(page)).toBeFocused();
    await page.keyboard.press('Space');
    await expect(pageMenu(page)).toBeVisible();
    await expect(viewport(page)).not.toHaveClass(/is-page-held/);
  });

  test('is not moved by Space once teaching has begun, though Space is still held from before', async ({ page }) => {
    await page.mouse.move(...(await middleOfArea(page)));
    await page.keyboard.down('Space');
    await expect(viewport(page)).toHaveClass(/is-page-held/);
    await teach(page);
    const at = await middleOfArea(page);
    const cursor = (): Promise<string> => sheet(page).evaluate((paper) => getComputedStyle(paper).cursor);
    expect(await cursor()).not.toBe('grab');
    // A portrait page scrolls while teaching, so a drag that moved the page would show.
    await page.mouse.move(...at);
    await page.mouse.down();
    await page.mouse.move(at[0], at[1] - 120, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    expect(await scrolled(page)).toEqual([0, 0]);
  });

  test('goes on being moved to the lift when Space is let go part way, and then is not', async ({ page }) => {
    await zoomTo(page, 150);
    await page.keyboard.press('b');
    const before = await scrolled(page);
    const at = await middleOfArea(page);
    await page.mouse.move(...at);
    await page.keyboard.down('Space');
    await page.mouse.down();
    await page.mouse.move(at[0] - 30, at[1] - 20, { steps: 3 });
    await page.keyboard.up('Space');
    await expect(viewport(page)).not.toHaveClass(/is-page-held/);
    await page.mouse.move(at[0] - 70, at[1] - 50, { steps: 3 });
    await page.mouse.up();
    expect(await scrolled(page)).toEqual([before[0] + 70, before[1] + 50]);
    await expect(viewport(page)).not.toHaveClass(/is-panning/);
    await expect(page.locator('.op-ink')).toHaveCount(0);

    // The next drag is the pen's.
    await page.mouse.move(...at);
    await page.mouse.down();
    await page.mouse.move(at[0] + 40, at[1] + 10, { steps: 3 });
    await page.mouse.up();
    await expect(page.locator('.op-ink')).toHaveCount(1);
    expect(await scrolled(page)).toEqual([before[0] + 70, before[1] + 50]);
  });

  test('is not left being moved when the window loses the keyboard with Space held', async ({ page }) => {
    await zoomTo(page, 150);
    await page.keyboard.press('b');
    const before = await scrolled(page);
    const at = await middleOfArea(page);
    await page.mouse.move(...at);
    await page.keyboard.down('Space');
    await expect(viewport(page)).toHaveClass(/is-page-held/);
    // Another window comes to the front: Space let go there is never heard here.
    await page.evaluate(() => void window.dispatchEvent(new Event('blur')));
    await expect(viewport(page)).not.toHaveClass(/is-page-held/);
    await page.mouse.down();
    await page.mouse.move(at[0] + 40, at[1] + 10, { steps: 3 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    expect(await scrolled(page)).toEqual(before);
    await expect(page.locator('.op-ink')).toHaveCount(1);
  });

  test('scrolls across, as well as down, under an object dragged to the side of the page area and held there', async ({ page }) => {
    await zoomTo(page, 200);
    await bringToMiddle(page, 200, 150);
    const before = await scrolled(page);
    const area = (await viewport(page).boundingBox())!;
    await page.mouse.move(...(await pointOnScreen(page, 160, 125)));
    await page.mouse.down();
    await page.mouse.move(area.x + area.width - 60, area.y + 200, { steps: 4 });
    // Held near the right edge: the page moves under the pointer, and the object goes on across it.
    await page.mouse.move(area.x + area.width - 22, area.y + 200, { steps: 4 });
    await expect.poll(async () => (await scrolled(page))[0]).toBeGreaterThan(before[0] + 150);
    const under = await pagePointAt(page, area.x + area.width - 22, area.y + 200);
    await page.mouse.up();
    expect((await scrolled(page))[1]).toBe(before[1]);
    // Left where the pointer was on the page when it lifted, by the point it was picked up at: 60 across the box and 25 down it.
    const left = await placed(page, 'o1');
    expect(Math.abs(left.x - (under[0] - 60))).toBeLessThan(12);
  });

  test('is fitted afresh when the window changes size, and keeps its zoom and what was in the middle', async ({ page }) => {
    await zoomTo(page, 200);
    await bringToMiddle(page, 300, 400);
    await page.setViewportSize({ width: 1500, height: 900 });
    const fitted = async (): Promise<number> => ((await viewport(page).evaluate((area) => area.clientWidth)) - 32) / 612;
    await expect.poll(async () => (await scaleNow(page)) / (await fitted())).toBeCloseTo(2, 3);
    await expect(percent(page)).toHaveText('200%');
    const middle = await pagePointAt(page, ...(await middleOfArea(page)));
    expect(Math.abs(middle[0] - 300)).toBeLessThan(1.5);
    expect(Math.abs(middle[1] - 400)).toBeLessThan(1.5);
  });

  test('is as it was left after teaching, when a panel was hidden first and the window changed size meanwhile', async ({ page }) => {
    await zoomTo(page, 200);
    await bringToMiddle(page, 400, 600);
    // Both panels go, which makes the page area wider under the page.
    await page.keyboard.press('\\');
    await expect(layers(page)).toHaveCount(0);
    const settled = async (): Promise<[number, number]> => {
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      return pagePointAt(page, ...(await middleOfArea(page)));
    };
    let middle = await settled();
    expect(Math.abs(middle[0] - 400)).toBeLessThan(1.5);
    expect(Math.abs(middle[1] - 600)).toBeLessThan(1.5);

    await teach(page);
    await page.setViewportSize({ width: 1100, height: 800 });
    await prep(page);
    await expect(percent(page)).toHaveText('200%');
    middle = await settled();
    expect(Math.abs(middle[0] - 400)).toBeLessThan(1.5);
    expect(Math.abs(middle[1] - 600)).toBeLessThan(1.5);
  });

  test('is in the kind of Chrome these tests are said to be run in: with room kept for a scroll bar or none, and a far end that is short of the sum or not', async ({ page }, testInfo) => {
    const said = (testInfo.project.metadata as { scrolling: Scrolling }).scrolling;
    await zoomTo(page, 200);
    const area = await viewport(page).evaluate((area: HTMLElement) => {
      area.scrollTo(area.scrollWidth, 0);
      return { room: area.offsetWidth - area.clientWidth, short: area.scrollWidth - area.clientWidth - area.scrollLeft };
    });
    expect(area.room > 0, `room kept for a scroll bar: ${area.room}`).toBe(said.roomForBar);
    expect(area.short, 'how far the far end is short of the ground less the area').toBe(said.farEndShort ? area.room : 0);
  });

  test.describe('scrolled to the far end of its ground, at 200%', () => {
    /** What is in the middle of the page area, in points of the page, once the page has been laid out. */
    async function middleNow(page: Page): Promise<[number, number]> {
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      return pagePointAt(page, ...(await middleOfArea(page)));
    }
    const near = (got: [number, number], wanted: [number, number]): void => {
      expect(Math.abs(got[0] - wanted[0]), `across: ${got[0]} for ${wanted[0]}`).toBeLessThan(1.5);
      expect(Math.abs(got[1] - wanted[1]), `down: ${got[1]} for ${wanted[1]}`).toBeLessThan(1.5);
    };
    let far: [number, number];

    test.beforeEach(async ({ page }) => {
      await zoomTo(page, 200);
      await viewport(page).evaluate((area) => area.scrollTo(area.scrollWidth, area.scrollHeight));
      far = await middleNow(page);
      // The page is 612 by 792 and its ground reaches a page and a half past its right and bottom edges.
      expect(far[0]).toBeGreaterThan(1300);
      expect(far[1]).toBeGreaterThan(1700);
    });

    test('keeps what was in the middle when the panels are hidden, which makes its area wider, and when they are shown again', async ({ page }) => {
      // The wider area pulls the scrolling back before the page is laid out in it. The middle is where it was all the same.
      await page.keyboard.press('\\');
      await expect(layers(page)).toHaveCount(0);
      near(await middleNow(page), far);
      await page.keyboard.press('\\');
      await expect(layers(page)).toHaveCount(1);
      near(await middleNow(page), far);
    });

    test('is back with the same in the middle after teaching', async ({ page }) => {
      await teach(page);
      await prep(page);
      await expect(percent(page)).toHaveText('200%');
      near(await middleNow(page), far);
    });

    test('keeps what was in the middle when the window is made bigger', async ({ page }) => {
      await page.setViewportSize({ width: 1500, height: 900 });
      near(await middleNow(page), far);
    });
  });

  test('is held by Space with Shift too, but with no other key that changes a key; only with the pointer over the page area; and through a tool’s key, the key repeating and a press', async ({ page }) => {
    await zoomTo(page, 150);
    const at = await middleOfArea(page);
    await page.mouse.move(...at);
    const held = viewport(page);

    await page.keyboard.down('Shift');
    await page.keyboard.down('Space');
    await expect(held).toHaveClass(/is-page-held/);
    await page.keyboard.up('Space');
    await page.keyboard.up('Shift');
    await expect(held).not.toHaveClass(/is-page-held/);
    for (const with_ of ['Meta', 'Control', 'Alt']) {
      await page.keyboard.down(with_);
      await page.keyboard.down('Space');
      await expect(held, with_).not.toHaveClass(/is-page-held/);
      await page.keyboard.up('Space');
      await page.keyboard.up(with_);
    }

    // Over a panel it is not taken, and it is not taken late, as the key repeats, once the pointer is over the page.
    const panel = (await layers(page).boundingBox())!;
    await page.mouse.move(panel.x + panel.width / 2, panel.y + panel.height / 2);
    await page.keyboard.down('Space');
    await expect(held).not.toHaveClass(/is-page-held/);
    await page.mouse.move(...at);
    await page.keyboard.down('Space');
    await expect(held).not.toHaveClass(/is-page-held/);
    await page.keyboard.up('Space');

    // Held, it stays held as the key repeats, through the key of a tool, which still picks its tool, and through a press.
    const before = await scrolled(page);
    await page.keyboard.down('Space');
    await page.keyboard.down('Space');
    await page.keyboard.press('b');
    await expectTool(page, 'Pen');
    await expect(held).toHaveClass(/is-page-held/);
    await page.mouse.down();
    await expect(held).toHaveClass(/is-page-held/);
    await page.mouse.move(at[0] - 50, at[1] - 40, { steps: 3 });
    await page.mouse.up();
    await expect(held).toHaveClass(/is-page-held/);
    await page.keyboard.up('Space');
    await expect(held).not.toHaveClass(/is-page-held/);
    expect(await scrolled(page)).toEqual([before[0] + 50, before[1] + 40]);
    await expect(page.locator('.op-ink')).toHaveCount(0);
  });

  test('held by Space, leaves a picture that is being cropped still being cropped', async ({ page }) => {
    await bringToMiddle(page, 160, 495);
    await page.mouse.dblclick(...(await pointOnScreen(page, 160, 495)));
    const cropping = page.getByRole('group', { name: 'Crop picture' });
    await expect(cropping).toBeVisible();
    await page.keyboard.down('Space');
    await expect(viewport(page)).toHaveClass(/is-page-held/);
    await page.keyboard.up('Space');
    await expect(cropping).toBeVisible();
  });

  test('is not moved by Space while a text box is typed in, where it is a space', async ({ page }) => {
    await zoomTo(page, 150);
    await bringToMiddle(page, 300, 200);
    await page.keyboard.press('t');
    await page.mouse.click(...(await pointOnScreen(page, 300, 200)));
    await page.keyboard.type('a b');
    await expect(viewport(page)).not.toHaveClass(/is-page-held/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.op-text')).toHaveText('a b');
  });

  test('keeps its zoom when the page is turned, with the same part of the page in the middle', async ({ page }) => {
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    const wide = (await sheet(page).boundingBox())!;
    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 2');

    await zoomTo(page, 200);
    await bringToMiddle(page, 153, 198);
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    await expect(percent(page)).toHaveText('200%');
    expect((await sheet(page).boundingBox())!.width).toBeCloseTo(wide.width * 2, 0);
    // A quarter of the way across and down the one page, and so of the other.
    const middle = await pagePointAt(page, ...(await middleOfArea(page)));
    expect(middle[0]).toBeCloseTo(198, 0);
    expect(middle[1]).toBeCloseTo(153, 0);
  });

  test('is fitted while teaching, with no control to zoom by, and is as it was left back in Prep', async ({ page }) => {
    const fitted = (await sheet(page).boundingBox())!;
    await zoomTo(page, 200);
    await bringToMiddle(page, 400, 600);
    await teach(page);
    await expect(zoomControl(page)).toHaveCount(0);
    await expect(viewport(page)).not.toHaveAttribute('data-zoomed');
    // Teach has the room the panels had, so the page is fitted to more.
    expect((await sheet(page).boundingBox())!.width).toBeGreaterThan(fitted.width);
    expect(await viewport(page).evaluate((area) => area.scrollWidth - area.clientWidth)).toBe(0);
    await page.keyboard.press('Meta+Alt+Equal');
    await expect(viewport(page)).not.toHaveAttribute('data-zoomed');

    await prep(page);
    await expect(percent(page)).toHaveText('200%');
    expect((await sheet(page).boundingBox())!.width).toBeCloseTo(fitted.width * 2, 0);
    const middle = await pagePointAt(page, ...(await middleOfArea(page)));
    expect(middle[0]).toBeCloseTo(400, 0);
    expect(middle[1]).toBeCloseTo(600, 0);
  });

  test('is not kept with the lesson: another lesson opens fitted', async ({ page }) => {
    await zoomTo(page, 300);
    const assets: AssetMap = new Map();
    const png = await addAsset(assets, quartersPng(), 'png');
    await openLessonFile(page, 'Another', writeLessonFile({ lesson: { ...lesson(png), title: 'Another' }, assets }));
    await expect(percent(page)).toHaveText('100%');
    await expect(viewport(page)).not.toHaveAttribute('data-zoomed');
    expect(await scrolled(page)).toEqual([0, 0]);
  });
});

for (const zoom of [150, 50]) {
  test.describe(`at ${zoom}%, and scrolled`, () => {
    test.beforeEach(async ({ page }) => {
      await zoomTo(page, zoom);
      await bringToMiddle(page, 250, 250);
    });

    test('an object is dragged as far as the pointer goes', async ({ page }) => {
      await dragOnPage(page, [[160, 125], [260, 325]], { command: true });
      expect(await placed(page, 'o1')).toMatchObject({ x: 200, y: 300 });
    });

    test('a drag is pulled into line with another object, and the line shows', async ({ page }) => {
      // Two points short of level with the top of `o2`, which is within reach at either size.
      await dragOnPage(page, [[160, 125], [160, 323]], { release: false });
      await expect(page.locator('.op-alignment-lines line')).not.toHaveCount(0);
      await page.mouse.up();
      expect(await placed(page, 'o1')).toMatchObject({ x: 100, y: 300 });
    });

    test('an object is resized by a handle to where the pointer goes', async ({ page }) => {
      await page.mouse.click(...(await pointOnScreen(page, 160, 125)));
      await expect.poll(() => selectedIds(page)).toEqual(['o1']);
      await pullTo(page, handle(page, 'bottom-right'), 300, 250);
      expect(await placed(page, 'o1')).toMatchObject({ x: 100, y: 100, width: 200, height: 150 });
    });

    test('an object is turned by its handle to where the pointer goes', async ({ page }) => {
      await page.mouse.click(...(await pointOnScreen(page, 160, 125)));
      await expect.poll(() => selectedIds(page)).toEqual(['o1']);
      // To level with its middle, on the right: a quarter turn.
      await pullTo(page, page.locator('.op-overlay .op-turn-handle'), 360, 125);
      expect((await placed(page, 'o1')).rotation).toBe(90);
    });

    test('a picture is cropped by a handle to where the pointer goes', async ({ page }) => {
      await bringToMiddle(page, 160, 495);
      await page.mouse.dblclick(...(await pointOnScreen(page, 160, 495)));
      const cropping = page.getByRole('group', { name: 'Crop picture' });
      await expect(cropping).toBeVisible();
      await pullTo(page, cropping.locator('[data-handle="right"]'), 160, 495);
      await page.keyboard.press('Enter');
      await expect(cropping).toHaveCount(0);
      const picture = (await objectsNow(page)).find((each) => each.id === 'o3') as ImageObject;
      expect(Math.round(picture.width)).toBe(100);
      expect(picture.crop!.width).toBeCloseTo(0.5, 2);
    });

    test('a shape is drawn from where the pointer pressed to where it lifted', async ({ page }) => {
      await page.keyboard.press('u');
      await dragOnPage(page, [[300, 150], [400, 220]]);
      const drawn = (await objectsNow(page)).at(-1) as ShapeObject;
      expect([drawn.x, drawn.y, drawn.width, drawn.height].map(Math.round)).toEqual([300, 150, 100, 70]);
    });

    test('a new text box starts where the page was clicked', async ({ page }) => {
      await page.keyboard.press('t');
      await page.mouse.click(...(await pointOnScreen(page, 300, 200)));
      await page.keyboard.type('Here');
      await page.keyboard.press('Escape');
      const typed = (await objectsNow(page)).at(-1) as TextObject;
      expect(typed.text).toBe('Here');
      // Its left edge at the click, and its first line level with it.
      expect(Math.abs(typed.x - 300)).toBeLessThan(1);
      expect(typed.y).toBeLessThan(200);
      expect(typed.y).toBeGreaterThan(200 - typed.fontSize * 1.25);
    });

    test('the eraser rubs out the ink under the pointer and no other', async ({ page }) => {
      await page.keyboard.press('ArrowRight');
      await expect(counter(page)).toHaveText('2 / 2');
      await bringToMiddle(page, 400, 300);
      await page.keyboard.press('e');
      // Down through the stroke at 400 across, where it runs level from 350 to 450.
      await dragOnPage(page, [[400, 270], [400, 330]]);
      const left = (await objectsNow(page, 2)).filter((each) => each.type === 'ink') as InkObject[];
      expect(left).toHaveLength(2);
      const ends = left.map((piece) => [Math.min(...piece.points.map(([x]) => x)), Math.max(...piece.points.map(([x]) => x))]).sort((a, b) => a[0]! - b[0]!);
      expect(ends[0]![0]).toBe(350);
      expect(ends[1]![1]).toBe(450);
      // The gap is about the place the eraser went through, and as wide as the eraser is whatever the zoom.
      const gap = [ends[0]![1]!, ends[1]![0]!];
      expect(Math.abs((gap[0]! + gap[1]!) / 2 - 400)).toBeLessThan(2);
      expect(gap[1]! - gap[0]!).toBeGreaterThan(4);
      expect(gap[1]! - gap[0]!).toBeLessThan(60);
    });

    test('a pen stroke is drawn under the pointer', async ({ page }) => {
      await page.keyboard.press('b');
      await dragOnPage(page, [[300, 150], [400, 250]]);
      const scale = await scaleNow(page);
      const origin = (await sheet(page).boundingBox())!;
      const ink = (await page.locator('.op-ink path').boundingBox())!;
      expect((ink.x - origin.x) / scale).toBeGreaterThan(295);
      expect((ink.x - origin.x) / scale).toBeLessThan(301);
      expect((ink.y + ink.height - origin.y) / scale).toBeGreaterThan(249);
      expect((ink.y + ink.height - origin.y) / scale).toBeLessThan(255);
    });
  });
}

test.describe('a text box that hugs its words', () => {
  const WORDS = { fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  const LONG = 'A sentence with a good many more words in it than there is room for across one page of this size, and then some more of them after that.';

  /** One page, 612 wide: a short sentence `o1` and one longer than the page is wide, `o2`, both hugging their words. */
  test.beforeEach(async ({ page }) => {
    const short: TextObject = { id: 'o1', type: 'text', layer: 'middle', z: 1, x: 100, y: 100, width: 100, autoWidth: true, text: 'The quick brown fox jumps over the lazy dog', ...WORDS };
    const long: TextObject = { id: 'o2', type: 'text', layer: 'middle', z: 2, x: 20, y: 400, width: 100, autoWidth: true, text: LONG, ...WORDS };
    const hugging: Lesson = { format: 'openpresent', formatVersion: 2, title: 'Hugging', pages: [{ id: 'p1', size: [612, 792], background: null, objects: [short, long] }] };
    await openLessonFile(page, 'Hugging', writeLessonFile({ lesson: hugging, assets: new Map() }));
    await expect(element(page, 'o1')).toBeVisible();
  });

  const x = (page: Page): Locator => page.getByRole('region', { name: 'Arrange' }).getByLabel('X', { exact: true });
  /** Types a place across the page for the selected box, and says how the box is then drawn, in points. */
  async function drawnAt(page: Page, id: string, left: number): Promise<{ width: number; lines: number; wrapsAt: string }> {
    await x(page).fill(String(left));
    await x(page).press('Enter');
    await expect(element(page, id)).toHaveCSS('left', `${left}px`);
    return element(page, id).evaluate((box: HTMLElement) => ({ width: box.offsetWidth, lines: Math.round(box.offsetHeight / (18 * 1.25)), wrapsAt: box.style.maxWidth }));
  }

  test('wraps at the page’s right edge on the page, and at no less than 72 points near it, as it always has', async ({ page }) => {
    await page.mouse.click(...(await pointOnScreen(page, 110, 110)));
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
    const whole = await drawnAt(page, 'o1', 100);
    expect(whole.lines).toBe(1);
    for (const left of [0, 100, 300, 500, 539, 540, 541, 600, 611]) {
      expect((await drawnAt(page, 'o1', left)).wrapsAt, `at ${left}`).toBe(`${Math.max(72, 612 - left)}px`);
    }
    const near = await drawnAt(page, 'o1', 500);
    expect(near.width).toBeLessThanOrEqual(112);
    expect(near.lines).toBeGreaterThan(1);
    const nearer = await drawnAt(page, 'o1', 600);
    expect(nearer.width).toBeLessThanOrEqual(72);
    expect(nearer.lines).toBeGreaterThan(near.lines);
  });

  test('parked on the grey to the right of the page keeps its words on the lines they were on, and its width', async ({ page }) => {
    await page.mouse.click(...(await pointOnScreen(page, 110, 110)));
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
    const whole = await drawnAt(page, 'o1', 100);
    for (const left of [612, 700, 1200]) {
      const parked = await drawnAt(page, 'o1', left);
      expect(parked.lines, `at ${left}`).toBe(1);
      expect(parked.width, `at ${left}`).toBe(whole.width);
    }
    // And that is the width the lesson keeps for it out there.
    await drawnAt(page, 'o1', 700);
    await saveToDisk(page);
    const [kept] = readLessonFile((await readDiskFile(page, 'Hugging.op'))!).lesson.pages[0]!.objects as [TextObject];
    expect(kept.x).toBe(700);
    expect(Math.abs(kept.width - whole.width)).toBeLessThan(1);
  });

  test('with more words than go across the page, wraps out there at the page’s width', async ({ page }) => {
    await page.mouse.click(...(await pointOnScreen(page, 30, 410)));
    await expect.poll(() => selectedIds(page)).toEqual(['o2']);
    const parked = await drawnAt(page, 'o2', 700);
    expect(parked.wrapsAt).toBe('612px');
    expect(parked.width).toBeLessThanOrEqual(612);
    expect(parked.width).toBeGreaterThan(500);
    expect(parked.lines).toBeGreaterThan(1);
  });
});

test.describe('off the page, while preparing', () => {
  test('an object shows whole on the grey, with the page’s edge drawn, and is picked up there', async ({ page }) => {
    await expect(page.locator('.op-edge')).toBeVisible();
    // `o4` hangs half off the left edge. The half on the grey is there to be pressed.
    expect(await objectUnder(page, -5, 225)).toBe('o4');
    await page.mouse.click(...(await pointOnScreen(page, -5, 225)));
    await expect.poll(() => selectedIds(page)).toEqual(['o4']);
  });

  test('an object is dragged off the page, and stops a page’s width clear of it', async ({ page }) => {
    await zoomTo(page, 25);
    await dragOnPage(page, [[160, 125], [-300, 125]], { command: true });
    expect(await placed(page, 'o1')).toMatchObject({ x: -360, y: 100 });
    // Wholly on the grey, and still there to be seen and pressed.
    const edge = (await sheet(page).boundingBox())!;
    const box = (await element(page, 'o1').boundingBox())!;
    expect(box.x + box.width).toBeLessThan(edge.x);
    expect(await objectUnder(page, -300, 125)).toBe('o1');

    // As far as the pointer can take it: its right edge a page's width left of the page.
    await dragOnPage(page, [[-300, 125], [-1400, 125]], { command: true });
    expect(await placed(page, 'o1')).toMatchObject({ x: -732, y: 100 });
    expect(await objectUnder(page, -672, 125)).toBe('o1');

    // And a page's height below it.
    await dragOnPage(page, [[-672, 125], [300, 2600]], { command: true });
    expect(await placed(page, 'o1')).toMatchObject({ x: 240, y: 1584 });
    await bringToMiddle(page, 300, 1609);
    expect(await objectUnder(page, 300, 1609)).toBe('o1');
  });

  test('an object off the page keeps its handles, stays in Layers, is taken by Select All, and is dragged back', async ({ page }) => {
    await zoomTo(page, 50);
    await dragOnPage(page, [[160, 125], [-240, 125]], { command: true });
    await expect.poll(() => selectedIds(page)).toEqual(['o1']);
    await pullTo(page, handle(page, 'bottom-right'), -130, 200);
    expect(await placed(page, 'o1')).toMatchObject({ x: -300, y: 100, width: 170, height: 100 });

    await page.mouse.click(...(await pointOnScreen(page, 500, 700)));
    await expect.poll(() => selectedIds(page)).toEqual([]);
    await expect(layerRow(page, 'Wide')).toHaveCount(0);
    await expect(page.locator('[data-row-id="o1"]')).toBeVisible();
    await page.keyboard.press('Meta+a');
    await expect.poll(() => selectedIds(page)).toEqual(['o1', 'o2', 'o3', 'o4']);
    await page.keyboard.press('Escape');

    await dragOnPage(page, [[-215, 150], [185, 150]], { command: true });
    expect(await placed(page, 'o1')).toMatchObject({ x: 100, y: 100 });
  });

  test('nothing new is begun on the grey: no ink, no text box and no shape, though an object is under the pointer there', async ({ page }) => {
    await page.keyboard.press('b');
    await dragOnPage(page, [[-5, 225], [-5, 240]]);
    await expect(page.locator('.op-ink')).toHaveCount(0);
    await page.keyboard.press('u');
    await dragOnPage(page, [[-5, 225], [100, 280]]);
    await expect(page.locator('.op-shape')).toHaveCount(3);
    await page.keyboard.press('t');
    await page.mouse.click(...(await pointOnScreen(page, -5, 225)));
    await expect(page.locator('.op-text-editor')).toHaveCount(0);
    await expectTool(page, 'Text');
  });
});

test.describe('off the page, while teaching', () => {
  test('nothing is seen or pressed beyond the page’s edge', async ({ page }) => {
    await teach(page);
    await expect(page.locator('.op-edge')).toBeHidden();
    // The half of `o4` that is on the page is there, and the half that hangs off it is not.
    expect(await objectUnder(page, 5, 225)).toBe('o4');
    expect(await objectUnder(page, -5, 225)).toBeNull();
    // Where it would be is the grey of the page area, to the pixel.
    const [x, y] = await pointOnScreen(page, -8, 225);
    const shot = await page.screenshot({ clip: { x: Math.round(x) - 1, y: Math.round(y) - 1, width: 3, height: 3 } });
    const grey = await page.screenshot({ clip: { x: Math.round(x) - 1, y: Math.round(y) + 150, width: 3, height: 3 } });
    expect(shot.equals(grey)).toBe(true);
  });

  test('an object that was left off the page is not there at all, and is back in Prep', async ({ page }) => {
    await zoomTo(page, 50);
    await dragOnPage(page, [[160, 125], [-240, 125]], { command: true });
    await teach(page);
    await expect(element(page, 'o1')).toBeAttached();
    expect(await objectUnder(page, -240, 125)).toBeNull();
    await prep(page);
    expect(await objectUnder(page, -240, 125)).toBe('o1');
  });
});
