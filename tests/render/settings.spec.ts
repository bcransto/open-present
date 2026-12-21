import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { clickPage, sheet } from './helpers/page';

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Settings' });
const boxWidth = (page: Page) => dialog(page).getByRole('combobox', { name: 'Width of a new text box' });
const editor = (page: Page) => page.locator('.op-text-editor');
/** What a setting's list shows as chosen. */
const chosen = (page: Page) => boxWidth(page).locator('option:checked');

async function openSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Settings…' }).click();
  await expect(dialog(page)).toBeVisible();
}

/** How wide the box being typed in is, as a share of the sheet's width. */
async function newBoxShare(page: Page): Promise<number> {
  await page.keyboard.press('t');
  await clickPage(page, 40, 150);
  const box = (await editor(page).boundingBox())!;
  const share = box.width / (await sheet(page).boundingBox())!.width;
  await page.keyboard.press('Escape');
  return share;
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test.describe('the Settings screen', () => {
  test('is opened from the File menu, lists each setting at its default, and closes with Done or Esc', async ({ page }) => {
    await openSettings(page);
    await expect(chosen(page)).toHaveText('Half the page');
    await expect(dialog(page).getByRole('button', { name: 'Use the default for Width of a new text box' })).toBeDisabled();
    await dialog(page).getByRole('button', { name: 'Done' }).click();
    await expect(dialog(page)).toBeHidden();

    await openSettings(page);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
  });

  test('changes a setting, which takes effect at once and is kept on this Mac', async ({ page }) => {
    await openSettings(page);
    await boxWidth(page).selectOption('Three quarters of the page');
    await expect(dialog(page).getByRole('button', { name: 'Use the default for Width of a new text box' })).toBeEnabled();
    await dialog(page).getByRole('button', { name: 'Done' }).click();
    expect(await newBoxShare(page)).toBeCloseTo(0.75, 2);

    await page.reload();
    expect(await newBoxShare(page)).toBeCloseTo(0.75, 2);
    await openSettings(page);
    await expect(chosen(page)).toHaveText('Three quarters of the page');
  });

  test('puts a setting back to its default, which is then no longer kept', async ({ page }) => {
    await openSettings(page);
    await boxWidth(page).selectOption('A quarter of the page');
    const useDefault = dialog(page).getByRole('button', { name: 'Use the default for Width of a new text box' });
    await useDefault.click();
    await expect(chosen(page)).toHaveText('Half the page');
    await expect(useDefault).toBeDisabled();
    expect(await page.evaluate(() => localStorage.getItem('openpresent.settings'))).toBeNull();
  });

  test('is worked by the keyboard alone, and keys pressed in it are its own and not the app’s shortcuts', async ({ page }) => {
    await openSettings(page);
    // The first setting has the keyboard as the screen opens.
    await expect(boxWidth(page)).toBeFocused();
    // A list takes a choice by its first letter, on the Mac as elsewhere, where an arrow key opens it on the Mac.
    await page.keyboard.press('t');
    await expect(chosen(page)).toHaveText('Three quarters of the page');
    await page.keyboard.press('Tab');
    await expect(dialog(page).getByRole('button', { name: 'Use the default for Width of a new text box' })).toBeFocused();
    // T would take up the Text tool, were the screen not open.
    await page.keyboard.press('t');
    await expect(page.locator('.op-viewport')).toHaveAttribute('data-tool', 'select');
    await page.keyboard.press('Enter');
    await expect(chosen(page)).toHaveText('Half the page');
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
  });

  test('shows the default for a value kept on this Mac that is not one the setting may have, and the app opens as ever', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('openpresent.settings', JSON.stringify({ 'text.newBoxWidth': 0.6, 'gone.addon': 1 })));
    await page.reload();
    expect(await newBoxShare(page)).toBeCloseTo(0.5, 2);
    await openSettings(page);
    await expect(chosen(page)).toHaveText('Half the page');
  });

  test('opens on a store that cannot be read as settings at all', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('openpresent.settings', '{not json'));
    await page.reload();
    expect(await newBoxShare(page)).toBeCloseTo(0.5, 2);
    await openSettings(page);
    await expect(chosen(page)).toHaveText('Half the page');
  });
});
