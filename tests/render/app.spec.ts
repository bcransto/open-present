import { expect, test } from '@playwright/test';

test('the blank app loads', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('./');

  await expect(page).toHaveTitle('OpenPresent');
  await expect(page.getByRole('heading', { name: 'OpenPresent' })).toBeVisible();
  expect(errors).toEqual([]);
});
