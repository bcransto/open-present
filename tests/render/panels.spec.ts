import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { addText, layers, prep, sheet, teach, viewport } from './helpers/page';

/**
 * Hiding and showing the two panels beside the page, while preparing: the
 * layers or the library on the left, and the controls on the right. Each has
 * a small button at its edge, and one key hides or shows both. Which of them
 * show is remembered on this Mac, and is no part of a lesson.
 */

const controls = (page: Page): Locator => page.getByRole('complementary', { name: 'Tool controls' });
const library = (page: Page): Locator => page.getByRole('complementary', { name: 'Library' });
/** The button at the edge of a side's panel, which hides it or shows it again. */
const edgeButton = (page: Page, side: 'left' | 'right'): Locator => page.getByRole('button', { name: `${side === 'left' ? 'Left' : 'Right'} panel` });
/** How wide the page area is, in screen pixels. */
const stageWidth = async (page: Page): Promise<number> => (await viewport(page).boundingBox())!.width;
/** How wide the window is, in screen pixels. */
const windowWidth = (page: Page): number => page.viewportSize()!.width;

/** What the app is given to remember which panels show. */
const kept = (page: Page): Promise<string | null> => page.evaluate(() => localStorage.getItem('openpresent.panels'));

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
});

test('both panels show to begin with, each with a button at its edge that says so', async ({ page }) => {
  await expect(layers(page)).toBeVisible();
  await expect(controls(page)).toBeVisible();
  for (const side of ['left', 'right'] as const) {
    await expect(edgeButton(page, side)).toHaveAttribute('aria-expanded', 'true');
  }
  // With both showing, the page area is what the panels and the tools leave: 240, 260 and 48 pixels.
  expect(await stageWidth(page)).toBe(windowWidth(page) - 548);
  expect(await kept(page)).toBeNull();
});

test('each button hides its own panel and gives the page the room, and shows it again', async ({ page }) => {
  const both = await stageWidth(page);
  const paper = (await sheet(page).boundingBox())!.width;

  await edgeButton(page, 'left').click();
  await expect(layers(page)).toHaveCount(0);
  await expect(controls(page)).toBeVisible();
  await expect(edgeButton(page, 'left')).toHaveAttribute('aria-expanded', 'false');
  // All but a narrow strip that keeps the button, which is where the page area now begins.
  expect(await stageWidth(page)).toBe(both + 240 - 14);
  await expect.poll(async () => (await sheet(page).boundingBox())!.width, 'the page is drawn bigger').toBeGreaterThan(paper);

  await edgeButton(page, 'right').click();
  await expect(controls(page)).toHaveCount(0);
  expect(await stageWidth(page)).toBe(windowWidth(page) - 48 - 28);

  await edgeButton(page, 'left').click();
  await expect(layers(page)).toBeVisible();
  await expect(controls(page)).toHaveCount(0);
  await edgeButton(page, 'right').click();
  await expect(controls(page)).toBeVisible();
  expect(await stageWidth(page)).toBe(both);
  await expect.poll(async () => (await sheet(page).boundingBox())!.width, 'the page is the size it was').toBe(paper);
});

test('neither button lies over the page or its scrollbar, with its panel showing or hidden', async ({ page }) => {
  const clearOfStage = async (): Promise<void> => {
    const stage = (await viewport(page).boundingBox())!;
    for (const side of ['left', 'right'] as const) {
      const button = (await edgeButton(page, side).boundingBox())!;
      const beside = side === 'left' ? button.x + button.width <= stage.x : button.x >= stage.x + stage.width;
      expect(beside, `the ${side} button is beside the page area`).toBe(true);
    }
  };
  await clearOfStage();
  await edgeButton(page, 'left').click();
  await edgeButton(page, 'right').click();
  await clearOfStage();
});

test('the backslash key hides both while either shows, and shows both once neither does', async ({ page }) => {
  await page.keyboard.press('\\');
  await expect(layers(page)).toHaveCount(0);
  await expect(controls(page)).toHaveCount(0);

  await page.keyboard.press('\\');
  await expect(layers(page)).toBeVisible();
  await expect(controls(page)).toBeVisible();

  // With one hidden already, the key hides the other.
  await edgeButton(page, 'right').click();
  await page.keyboard.press('\\');
  await expect(layers(page)).toHaveCount(0);
  await expect(controls(page)).toHaveCount(0);
});

test('the key is left to a text box that is being typed in', async ({ page }) => {
  await page.keyboard.press('t');
  await sheet(page).click({ position: { x: 100, y: 100 } });
  await page.keyboard.type('a\\b');
  await page.keyboard.press('Escape');
  await expect(page.locator('.op-text')).toHaveText('a\\b');
  await expect(layers(page)).toBeVisible();
  await expect(controls(page)).toBeVisible();
});

test('the library is hidden and shown as the layers are, and its button in the top bar brings the left panel back', async ({ page }) => {
  const libraryButton = page.getByRole('button', { name: 'Library' });
  await libraryButton.click();
  await expect(library(page)).toBeVisible();
  await edgeButton(page, 'left').click();
  await expect(library(page)).toHaveCount(0);
  // The button says whether the library is showing, which it is not while its panel is hidden.
  await expect(libraryButton).toHaveAttribute('aria-pressed', 'false');
  await libraryButton.click();
  await expect(library(page)).toBeVisible();
  await expect(libraryButton).toHaveAttribute('aria-pressed', 'true');

  // With the layers in the hidden panel, it brings the panel back with the library in it.
  await libraryButton.click();
  await expect(layers(page)).toBeVisible();
  await edgeButton(page, 'left').click();
  await libraryButton.click();
  await expect(library(page)).toBeVisible();
  await expect(layers(page)).toHaveCount(0);
});

test('what is selected stays selected, and can still be moved and typed in, with the panels hidden', async ({ page }) => {
  await addText(page, 100, 100, 'Words');
  await page.keyboard.press('\\');
  await expect(page.locator('.op-text.is-selected')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('\\');
  await expect(page.getByRole('region', { name: 'Arrange' })).toBeVisible();
  await expect(layers(page).locator('.row.selected')).toHaveCount(1);
});

test('while teaching there are no panels and no buttons for them, the key does nothing, and Prep finds them as they were left', async ({ page }) => {
  await edgeButton(page, 'left').click();
  await teach(page);
  await expect(edgeButton(page, 'left')).toHaveCount(0);
  await expect(edgeButton(page, 'right')).toHaveCount(0);
  const teaching = await stageWidth(page);
  expect(teaching).toBe(windowWidth(page) - 48);
  await page.keyboard.press('\\');
  expect(await stageWidth(page)).toBe(teaching);

  await prep(page);
  await expect(layers(page)).toHaveCount(0);
  await expect(controls(page)).toBeVisible();
});

test('which panels show is remembered on this Mac, through a reload, and nothing is kept once both show', async ({ page }) => {
  await edgeButton(page, 'right').click();
  await expect.poll(() => kept(page)).toBe('["right"]');
  await page.reload();
  await expect(sheet(page)).toBeVisible();
  await expect(layers(page)).toBeVisible();
  await expect(controls(page)).toHaveCount(0);

  await page.keyboard.press('\\');
  await expect.poll(() => kept(page)).toBe('["left","right"]');
  await page.reload();
  await expect(sheet(page)).toBeVisible();
  await expect(layers(page)).toHaveCount(0);
  await expect(controls(page)).toHaveCount(0);

  await page.keyboard.press('\\');
  await expect.poll(() => kept(page)).toBeNull();
});
