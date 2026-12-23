import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * Puts a stand-in for the browser's `navigator.storage` in the page before it starts, which counts in
 * `window.askedToKeep` how often it was asked to keep what the page keeps.
 */
async function browserThat(page: Page, answers: 'agreed already' | 'agrees' | 'refuses' | 'fails' | 'cannot be asked'): Promise<void> {
  await page.addInitScript((answers) => {
    const counted = window as unknown as { askedToKeep: number };
    counted.askedToKeep = 0;
    const storage =
      answers === 'cannot be asked'
        ? undefined
        : {
            persisted: async () => answers === 'agreed already',
            persist: async () => {
              counted.askedToKeep += 1;
              if (answers === 'fails') throw new DOMException('The page may not ask.', 'NotAllowedError');
              return answers === 'agrees';
            },
          };
    Object.defineProperty(navigator, 'storage', { value: storage, configurable: true });
  }, answers);
}

const asked = (page: Page) => page.evaluate(() => (window as unknown as { askedToKeep: number }).askedToKeep);
const opened = (page: Page) => expect(page.getByRole('button', { name: 'File' })).toBeVisible();

test.describe('the browser, as the app opens', () => {
  test('is asked once to keep what the app keeps on this Mac', async ({ page }) => {
    await browserThat(page, 'agrees');
    await page.goto('./');
    await opened(page);
    await expect.poll(() => asked(page)).toBe(1);
  });

  test('is not asked again once it has agreed', async ({ page }) => {
    await browserThat(page, 'agreed already');
    await page.goto('./');
    await opened(page);
    expect(await asked(page)).toBe(0);
  });

  test('that refuses, fails to answer or cannot be asked does not stop the app opening', async ({ page }) => {
    for (const answers of ['refuses', 'fails', 'cannot be asked'] as const) {
      const errors: string[] = [];
      const each = await page.context().newPage();
      each.on('pageerror', (error) => errors.push(error.message));
      await browserThat(each, answers);
      await each.goto('./');
      await opened(each);
      expect(errors, answers).toEqual([]);
      await each.close();
    }
  });
});
