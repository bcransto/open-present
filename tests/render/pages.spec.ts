import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readLessonFile } from '../../src/format';
import type { Lesson, TextObject } from '../../src/format';
import { buildPdf } from '../helpers/minimal-pdf';
import { fakeDisk, readDiskFile } from './helpers/disk';
import { addText, counter, drag, importPdf, layerRow, prep, selectRows, stroke, teach, undoButton } from './helpers/page';

/**
 * The Page menu: deleting, duplicating and moving pages, and giving a blank
 * page a size. Most of what these check is which page is in view afterwards.
 */
const pageMenu = (page: Page): Locator => page.getByRole('button', { name: 'Page', exact: true });
const item = (page: Page, name: string): Locator => page.getByRole('menu', { name: 'Page' }).getByRole('menuitem', { name, exact: true });
const sizeNamed = (page: Page, name: string): Locator => page.getByRole('menuitemradio', { name });
/** A text box on the page in view, found by its words. */
const words = (page: Page, text: string): Locator => page.locator('.op-text').filter({ hasText: text });
const notice = (page: Page): Locator => page.getByRole('alert');

/** Opens the Page menu and chooses an item from it. */
async function choose(page: Page, name: string): Promise<void> {
  await pageMenu(page).click();
  await item(page, name).click();
}

/** The size of the page in view, in points, as the page drawer has laid it out. */
const pageSize = (page: Page): Promise<[number, number]> =>
  page.locator('.op-surface').evaluate((surface: HTMLElement) => [parseFloat(surface.style.width), parseFloat(surface.style.height)]);

/** Three portrait pages, each with its own number written on it. Ends on the third. */
async function threePages(page: Page): Promise<void> {
  await addText(page, 80, 60, 'One');
  for (const name of ['Two', 'Three']) {
    await page.getByRole('button', { name: 'New portrait page' }).click();
    await addText(page, 80, 60, name);
  }
  await page.keyboard.press('Escape');
  await expect(counter(page)).toHaveText('3 / 3');
}

/** Which page is in view: its number among the pages, and what is written on it. */
async function expectInView(page: Page, count: string, written: string): Promise<void> {
  await expect(counter(page)).toHaveText(count);
  await expect(words(page, written)).toBeVisible();
  await expect(page.locator('.op-text')).toHaveCount(1);
}

/** Saves the lesson and gives back what was saved. */
async function saved(page: Page): Promise<Lesson> {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Meta+s');
  await expect(page.locator('header .state')).toHaveCount(0);
  return readLessonFile((await readDiskFile(page, 'Untitled Lesson.op'))!).lesson;
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
});

test.describe('deleting a page', () => {
  test('shows the page that followed it', async ({ page }) => {
    await threePages(page);
    await page.keyboard.press('ArrowLeft');
    await expectInView(page, '2 / 3', 'Two');

    await choose(page, 'Delete Page');
    await expectInView(page, '2 / 2', 'Three');
  });

  test('shows the page before it when it was the last', async ({ page }) => {
    await threePages(page);
    await choose(page, 'Delete Page');
    await expectInView(page, '2 / 2', 'Two');
  });

  test('is undone by showing the page that came back, wherever the view had got to', async ({ page }) => {
    await threePages(page);
    await page.keyboard.press('ArrowLeft');
    await choose(page, 'Delete Page');
    await page.keyboard.press('ArrowLeft');
    await expectInView(page, '1 / 2', 'One');

    await page.keyboard.press('Meta+z');
    await expectInView(page, '2 / 3', 'Two');
    // Done again, it shows the page that takes the deleted one's place.
    await page.keyboard.press('Shift+Meta+z');
    await expectInView(page, '2 / 2', 'Three');
  });

  test('is not offered for the only page', async ({ page }) => {
    await pageMenu(page).click();
    await expect(item(page, 'Delete Page')).toBeDisabled();
    await expect(item(page, 'Duplicate Page')).toBeEnabled();
  });
});

test.describe('duplicating a page', () => {
  /** A "Reveal" button and the answer it shows, which starts hidden, and on the class layer a stroke of class ink and a shape. */
  async function revealPage(page: Page): Promise<void> {
    await page.keyboard.press('u');
    await drag(page, [80, 100], [200, 150]);
    await page.getByLabel('Label').fill('Reveal');
    await page.getByLabel('Label').press('Enter');
    await addText(page, 90, 240, 'Kinetic energy');
    await page.getByRole('region', { name: 'Action' }).getByLabel('Hidden when the lesson starts').check();
    await selectRows(page, 'Reveal');
    await page.getByRole('region', { name: 'Action' }).getByRole('list').getByLabel('Kinetic energy').check();
    await teach(page);
    await page.keyboard.press('b');
    await stroke(page, [300, 300], [400, 330]);
    await page.keyboard.press('u');
    await stroke(page, [300, 400], [380, 450]);
    await page.keyboard.press('v');
    await prep(page);
  }

  test('puts the copy straight after the page and shows it, with everything but what is on the class layer', async ({ page }) => {
    await revealPage(page);
    await page.getByRole('button', { name: 'New portrait page' }).click();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.op-class-ink path')).toHaveCount(1);
    await expect(page.locator('.op-shape')).toHaveCount(2);

    await choose(page, 'Duplicate Page');
    await expect(counter(page)).toHaveText('2 / 3');
    await expect(layerRow(page, 'Reveal')).toHaveCount(1);
    await expect(layerRow(page, 'Kinetic energy')).toHaveCount(1);
    await expect(page.locator('.op-class-ink path')).toHaveCount(0);
    await expect(page.locator('.op-shape')).toHaveCount(1);

    const [original, copy, blank] = (await saved(page)).pages;
    const prepared = original!.objects.filter((object) => object.layer !== 'class');
    expect(copy!.objects.map(({ id: _id, onTap: _onTap, ...rest }) => rest)).toEqual(prepared.map(({ id: _id, onTap: _onTap, ...rest }) => rest));
    // The original's class ink is k1, and the shape drawn in class o3.
    expect(original!.objects.filter((object) => object.layer === 'class').map((object) => object.id)).toEqual(['k1', 'o3']);
    expect(copy!.objects.map((object) => object.id)).toEqual(['o4', 'o5']);
    expect(blank!.objects).toEqual([]);
  });

  test("makes the copy's button show the copy's answer, and leaves the original's alone", async ({ page }) => {
    await revealPage(page);
    await choose(page, 'Duplicate Page');
    await expect(counter(page)).toHaveText('2 / 2');
    const button = page.locator('.op-shape').filter({ has: page.locator('.op-shape-label', { hasText: 'Reveal' }) });

    await teach(page);
    await expect(words(page, 'Kinetic energy')).toBeHidden();
    await button.click();
    await expect(words(page, 'Kinetic energy')).toBeVisible();

    // The original's answer is still hidden: its own button has not been tapped.
    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 2');
    await expect(words(page, 'Kinetic energy')).toBeHidden();
    await button.click();
    await expect(words(page, 'Kinetic energy')).toBeVisible();
  });

  test('is undone by taking the copy away and showing the page that took its place', async ({ page }) => {
    await threePages(page);
    await page.keyboard.press('ArrowLeft');
    await choose(page, 'Duplicate Page');
    await expectInView(page, '3 / 4', 'Two');

    await undoButton(page).click();
    await expectInView(page, '3 / 3', 'Three');
  });
});

test.describe('moving a page', () => {
  test('keeps it in view as it goes earlier, and stops at the first place', async ({ page }) => {
    await threePages(page);
    await choose(page, 'Move Earlier');
    await expectInView(page, '2 / 3', 'Three');
    await choose(page, 'Move Earlier');
    await expectInView(page, '1 / 3', 'Three');

    await pageMenu(page).click();
    await expect(item(page, 'Move Earlier')).toBeDisabled();
    await expect(item(page, 'Move Later')).toBeEnabled();
    await page.keyboard.press('Escape');

    // The others have closed up behind it, in the order they were in.
    await page.keyboard.press('ArrowRight');
    await expectInView(page, '2 / 3', 'One');
    await page.keyboard.press('ArrowRight');
    await expectInView(page, '3 / 3', 'Two');
  });

  test('keeps it in view as it goes later, and when the move is undone', async ({ page }) => {
    await threePages(page);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await choose(page, 'Move Later');
    await expectInView(page, '2 / 3', 'One');

    await page.keyboard.press('Meta+z');
    await expectInView(page, '1 / 3', 'One');
  });

  test('is not offered past the last place', async ({ page }) => {
    await threePages(page);
    await pageMenu(page).click();
    await expect(item(page, 'Move Later')).toBeDisabled();
  });
});

test.describe('the size of a page', () => {
  test('is set from the sizes on offer, and the one it has is ticked', async ({ page }) => {
    expect(await pageSize(page)).toEqual([612, 792]);
    await pageMenu(page).click();
    await expect(sizeNamed(page, 'Letter Portrait')).toHaveAttribute('aria-checked', 'true');

    await sizeNamed(page, 'Widescreen 16:9').click();
    expect(await pageSize(page)).toEqual([960, 540]);
    await pageMenu(page).click();
    await expect(sizeNamed(page, 'Widescreen 16:9')).toHaveAttribute('aria-checked', 'true');
    await expect(sizeNamed(page, 'Letter Portrait')).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByLabel('Page width')).toHaveValue('960');
    await page.keyboard.press('Escape');

    await page.keyboard.press('Meta+z');
    expect(await pageSize(page)).toEqual([612, 792]);
  });

  test('is set by typing a width and a height', async ({ page }) => {
    await pageMenu(page).click();
    await page.getByLabel('Page width').fill('500');
    await page.getByLabel('Page width').press('Enter');
    await page.getByLabel('Page height').fill('400.5');
    await page.getByLabel('Page height').press('Enter');
    expect(await pageSize(page)).toEqual([500, 400.5]);
    // Neither of the sizes on offer.
    await expect(page.getByRole('menuitemradio', { checked: true })).toHaveCount(0);
    expect((await saved(page)).pages[0]!.size).toEqual([500, 400.5]);
  });

  test('refuses a size no page can be, says why, and shows the size it still has', async ({ page }) => {
    await pageMenu(page).click();
    await page.getByLabel('Page width').fill('20');
    await page.getByLabel('Page width').press('Enter');
    await expect(notice(page)).toContainText('A page can be from 72 to 3600 points each way.');
    await expect(page.getByLabel('Page width')).toHaveValue('612');
    expect(await pageSize(page)).toEqual([612, 792]);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('cannot be changed for a page from a PDF', async ({ page }) => {
    await importPdf(page, 'Forces.pdf', buildPdf([{ width: 612, height: 792 }]));
    await expect(page.locator('canvas.op-background')).toBeVisible();
    await pageMenu(page).click();
    await expect(sizeNamed(page, 'Widescreen 16:9')).toBeDisabled();
    await expect(page.getByLabel('Page width')).toBeDisabled();
    await expect(page.getByRole('menu', { name: 'Page' })).toContainText('A page from a PDF keeps the size of the PDF page.');
  });

  test('made smaller, brings back what would be left out of reach', async ({ page }) => {
    await pageMenu(page).click();
    await sizeNamed(page, 'Widescreen 16:9').click();
    expect(await pageSize(page)).toEqual([960, 540]);
    // Near the right-hand edge of the wide page: well past where a Letter page ends.
    const sheetWidth = await page.locator('.op-page').evaluate((sheet: HTMLElement) => sheet.getBoundingClientRect().width);
    await addText(page, sheetWidth * 0.9, 60, 'Far');
    const before = (await saved(page)).pages[0]!.objects[0] as TextObject;
    expect(before.x).toBeGreaterThan(800);

    await pageMenu(page).click();
    await sizeNamed(page, 'Letter Portrait').click();
    expect(await pageSize(page)).toEqual([612, 792]);
    await expect(words(page, 'Far')).toBeVisible();
    // Ten points of it are kept on the page, as when it is dragged to the edge.
    // And as when it is dragged, its place is then saved to a hundredth of a point.
    const after = (await saved(page)).pages[0]!.objects[0] as TextObject;
    expect(after).toMatchObject({ x: 602, y: Math.round(before.y * 100) / 100 });

    // One step back puts the page and the text where they were.
    await page.keyboard.press('Meta+z');
    expect(await pageSize(page)).toEqual([960, 540]);
    expect((await saved(page)).pages[0]!.objects[0]).toEqual(before);
  });
});

test('the Page menu is for preparing a lesson, and is not offered while teaching', async ({ page }) => {
  await expect(pageMenu(page)).toBeVisible();
  await teach(page);
  await expect(pageMenu(page)).toHaveCount(0);
});
