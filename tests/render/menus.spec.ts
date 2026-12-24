import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { addText, expectTool, toolButton, undoButton } from './helpers/page';

/**
 * The menus in the top bar, File and Page, and the Esc key. Esc closes a menu
 * that is open, and that is all it does then: whatever else Esc is for, it is
 * for once no menu is open.
 */

const opener = (page: Page, name: 'File' | 'Page'): Locator => page.getByRole('button', { name, exact: true });
const menu = (page: Page, name: 'File' | 'Page'): Locator => page.locator(`#${name.toLowerCase()}-menu`);
const boxes = (page: Page): Locator => page.locator('.op-text:not(.op-text-editor)');

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('.op-page')).toBeVisible();
});

for (const name of ['File', 'Page'] as const) {
  test(`Esc closes the ${name} menu, and does nothing else`, async ({ page }) => {
    // A text box, selected, and the pen picked: Esc with no menu open would go back to Select.
    await addText(page, 200, 200, 'Left alone');
    await expect(boxes(page)).toHaveCount(1);
    await toolButton(page, 'Pen').click();
    await opener(page, name).click();
    await expect(menu(page, name)).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(menu(page, name)).toBeHidden();
    await expectTool(page, 'Pen');
    await expect(boxes(page)).toHaveCount(1);
    await expect(page.locator('.op-ink')).toHaveCount(0);
    // And it opens again, as a menu that was closed does.
    await opener(page, name).click();
    await expect(menu(page, name)).toBeVisible();
    await opener(page, name).click();
    await expect(menu(page, name)).toBeHidden();

    // With no menu open, Esc is what it was: back to Select.
    await page.keyboard.press('Escape');
    await expectTool(page, 'Select');
    await expect(boxes(page)).toHaveCount(1);
  });
}

test('Esc with no menu open still leaves a text box that is being typed in, and keeps its words', async ({ page }) => {
  await page.keyboard.press('t');
  const paper = (await page.locator('.op-page').boundingBox())!;
  await page.mouse.click(paper.x + 150, paper.y + 150);
  await page.keyboard.type('Kept');
  await page.keyboard.press('Escape');
  await expect(page.locator('.op-text-editor')).toHaveCount(0);
  await expect(boxes(page)).toHaveText('Kept');
  await expectTool(page, 'Select');
  await expect(undoButton(page)).toBeEnabled();
});
