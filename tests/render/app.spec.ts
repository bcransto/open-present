import { expect, test } from '@playwright/test';

test('the app loads with a new lesson and the three-part window', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('./');

  await expect(page).toHaveTitle('Untitled Lesson — OpenPresent');
  await expect(page.getByText('Untitled Lesson')).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Layers' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Tool controls' })).toBeVisible();
  await expect(page.locator('.op-page')).toBeVisible();
  expect(errors).toEqual([]);
});

test('left to right: layers, the page, the tool controls, then the tools', async ({ page }) => {
  await page.goto('./');

  const layers = (await page.getByRole('complementary', { name: 'Layers' }).boundingBox())!;
  const stage = (await page.locator('.op-viewport').boundingBox())!;
  const controls = (await page.getByRole('complementary', { name: 'Tool controls' }).boundingBox())!;
  const tools = (await page.getByRole('toolbar', { name: 'Tools' }).boundingBox())!;

  expect(layers.x).toBe(0);
  expect(layers.x + layers.width).toBeCloseTo(stage.x, 0);
  expect(stage.x + stage.width).toBeCloseTo(controls.x, 0);
  expect(controls.x + controls.width).toBeCloseTo(tools.x, 0);
  expect(tools.x + tools.width).toBeCloseTo(page.viewportSize()!.width, 0);
  // The tools are a slim strip, and the page gets the most room.
  expect(tools.width).toBeLessThan(60);
  expect(stage.width).toBeGreaterThan(layers.width);
  expect(stage.width).toBeGreaterThan(controls.width);
});
