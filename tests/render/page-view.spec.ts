import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PAGE_GUTTER } from '../../src/view/fit';
import { counter } from './helpers/page';

interface Geometry {
  /** The space the page sits in, without any scrollbar. */
  viewport: { width: number; height: number; scrollHeight: number; scrollTop: number };
  /** The sheet of paper, relative to the top-left of that space. */
  sheet: { left: number; top: number; width: number; height: number };
}

async function measure(page: Page): Promise<Geometry> {
  return page.evaluate(() => {
    const viewport = document.querySelector('.op-viewport')!;
    const sheet = document.querySelector('.op-page')!;
    const outer = viewport.getBoundingClientRect();
    const inner = sheet.getBoundingClientRect();
    return {
      viewport: {
        width: viewport.clientWidth,
        height: viewport.clientHeight,
        scrollHeight: viewport.scrollHeight,
        scrollTop: viewport.scrollTop,
      },
      sheet: {
        left: inner.left - outer.left,
        top: inner.top - outer.top,
        width: inner.width,
        height: inner.height,
      },
    };
  });
}

const previous = (page: Page) => page.getByRole('button', { name: 'Previous page' });
const next = (page: Page) => page.getByRole('button', { name: 'Next page' });
const newPortrait = (page: Page) => page.getByRole('button', { name: 'New portrait page' });
const newLandscape = (page: Page) => page.getByRole('button', { name: 'New landscape page' });

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('.op-page')).toBeVisible();
});

test.describe('a portrait page', () => {
  test('fills the width of the centre and keeps the shape of Letter paper', async ({ page }) => {
    const { viewport, sheet } = await measure(page);

    expect(sheet.width).toBeCloseTo(viewport.width - 2 * PAGE_GUTTER, 0);
    expect(sheet.left).toBeCloseTo(PAGE_GUTTER, 0);
    expect(sheet.top).toBeCloseTo(PAGE_GUTTER, 0);
    expect(sheet.width / sheet.height).toBeCloseTo(612 / 792, 2);
  });

  test('is taller than the window and scrolls to its bottom edge', async ({ page }) => {
    const before = await measure(page);
    expect(before.sheet.height).toBeGreaterThan(before.viewport.height);
    expect(before.viewport.scrollHeight).toBeGreaterThan(before.viewport.height);

    await page.locator('.op-viewport').hover();
    await page.mouse.wheel(0, 10_000);
    await expect.poll(async () => (await measure(page)).viewport.scrollTop).toBeGreaterThan(0);

    const after = await measure(page);
    const bottomEdge = after.sheet.top + after.sheet.height;
    expect(bottomEdge).toBeCloseTo(after.viewport.height - PAGE_GUTTER, 0);
  });

  test('refits when the window changes size', async ({ page }) => {
    const before = await measure(page);

    await page.setViewportSize({ width: 1600, height: 900 });
    await expect.poll(async () => (await measure(page)).sheet.width).toBeGreaterThan(before.sheet.width + 100);

    const after = await measure(page);
    expect(after.sheet.width).toBeCloseTo(after.viewport.width - 2 * PAGE_GUTTER, 0);
    expect(after.sheet.width / after.sheet.height).toBeCloseTo(612 / 792, 2);
  });
});

test.describe('a landscape page', () => {
  test.beforeEach(async ({ page }) => {
    await newLandscape(page).click();
    await expect(counter(page)).toHaveText('2 / 2');
  });

  for (const size of [
    { width: 1280, height: 720 },
    { width: 1920, height: 700 },
    { width: 900, height: 1100 },
  ]) {
    test(`fits whole in a ${size.width} x ${size.height} window`, async ({ page }) => {
      await page.setViewportSize(size);
      await expect
        .poll(async () => {
          const { viewport, sheet } = await measure(page);
          const availableWidth = viewport.width - 2 * PAGE_GUTTER;
          const availableHeight = viewport.height - 2 * PAGE_GUTTER;
          return Math.min(availableWidth - sheet.width, availableHeight - sheet.height);
        })
        .toBeCloseTo(0, 0);

      const { viewport, sheet } = await measure(page);
      // Nothing is cut off and nothing scrolls.
      expect(sheet.left).toBeGreaterThanOrEqual(PAGE_GUTTER - 0.5);
      expect(sheet.top).toBeGreaterThanOrEqual(PAGE_GUTTER - 0.5);
      expect(sheet.left + sheet.width).toBeLessThanOrEqual(viewport.width - PAGE_GUTTER + 0.5);
      expect(sheet.top + sheet.height).toBeLessThanOrEqual(viewport.height - PAGE_GUTTER + 0.5);
      expect(viewport.scrollHeight).toBe(viewport.height);
      // It keeps its shape and sits in the middle.
      expect(sheet.width / sheet.height).toBeCloseTo(792 / 612, 2);
      expect(sheet.left + sheet.width / 2).toBeCloseTo(viewport.width / 2, 0);
      expect(sheet.top + sheet.height / 2).toBeCloseTo(viewport.height / 2, 0);
    });
  }
});

test.describe('page navigation', () => {
  test('starts on the only page, with nowhere to go', async ({ page }) => {
    await expect(counter(page)).toHaveText('1 / 1');
    await expect(previous(page)).toBeDisabled();
    await expect(next(page)).toBeDisabled();
  });

  test('a new page goes after the one in view, and comes into view', async ({ page }) => {
    await newLandscape(page).click();
    await expect(counter(page)).toHaveText('2 / 2');
    await expect(page.locator('.op-page')).toHaveAttribute('data-page-id', 'p2');

    await previous(page).click();
    await newPortrait(page).click();
    await expect(counter(page)).toHaveText('2 / 3');
    await expect(page.locator('.op-page')).toHaveAttribute('data-page-id', 'p3');

    await next(page).click();
    await expect(page.locator('.op-page')).toHaveAttribute('data-page-id', 'p2');
  });

  test('the buttons turn pages and stop at each end', async ({ page }) => {
    await newPortrait(page).click();
    await newPortrait(page).click();
    await expect(counter(page)).toHaveText('3 / 3');
    await expect(next(page)).toBeDisabled();

    await previous(page).click();
    await expect(counter(page)).toHaveText('2 / 3');
    await previous(page).click();
    await expect(counter(page)).toHaveText('1 / 3');
    await expect(previous(page)).toBeDisabled();

    await next(page).click();
    await expect(counter(page)).toHaveText('2 / 3');
  });

  test('the arrow keys and Page Up and Page Down turn pages', async ({ page }) => {
    await newPortrait(page).click();
    await newPortrait(page).click();
    await expect(counter(page)).toHaveText('3 / 3');

    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('2 / 3');
    await page.keyboard.press('PageUp');
    await expect(counter(page)).toHaveText('1 / 3');
    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 3');

    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 3');
    await page.keyboard.press('PageDown');
    await expect(counter(page)).toHaveText('3 / 3');
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('3 / 3');
  });

  test('each page keeps its own shape, and a turned page starts at its top', async ({ page }) => {
    await page.locator('.op-viewport').hover();
    await page.mouse.wheel(0, 10_000);
    await expect.poll(async () => (await measure(page)).viewport.scrollTop).toBeGreaterThan(0);

    await newLandscape(page).click();
    await expect.poll(async () => {
      const { sheet } = await measure(page);
      return sheet.width / sheet.height;
    }).toBeCloseTo(792 / 612, 2);

    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 2');
    await expect.poll(async () => {
      const { sheet } = await measure(page);
      return sheet.width / sheet.height;
    }).toBeCloseTo(612 / 792, 2);
    expect((await measure(page)).viewport.scrollTop).toBe(0);
  });
});

test.describe('the overlay', () => {
  test('lies above the objects, the class ink and a text box being typed in, is empty at rest and takes no clicks', async ({ page }) => {
    const overlay = page.locator('.op-surface > .op-overlay');
    await expect(overlay).toHaveCount(1);
    await expect(overlay.locator('*')).toHaveCount(0);

    const stacking = (selector: string): Promise<number> =>
      page.locator(selector).evaluate((element) => Number(getComputedStyle(element).zIndex));
    expect(await stacking('.op-overlay')).toBeGreaterThan(await stacking('.op-class-ink'));
    await page.keyboard.press('t');
    await page.locator('.op-page').click({ position: { x: 100, y: 100 } });
    expect(await stacking('.op-overlay')).toBeGreaterThan(await stacking('.op-text-editor'));
    await expect(overlay).toHaveCSS('pointer-events', 'none');
  });
});
