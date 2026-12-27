import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { sheet, viewport, whenTapped } from './helpers/page';

/**
 * These tests drive the page with emulated finger touches rather than a mouse.
 * A finger differs from a mouse in one way that matters here: by default the
 * browser turns a finger's drag into a scroll. Each tool has to say whether it
 * wants that.
 *
 * Emulated touches are the browser's own touch handling fed with made-up
 * input. They do not stand in for trying it on the classroom panel, which may
 * report a touch to the Mac in some other way.
 */
test.use({ hasTouch: true });

const scrollTop = (page: Page) => viewport(page).evaluate((element) => element.scrollTop);

/** Drags one finger across the page, between points given in screen pixels from the sheet's top-left. */
async function fingerDrag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const origin = (await sheet(page).boundingBox())!;
  const client = await page.context().newCDPSession(page);
  const at = (x: number, y: number) => [{ x: Math.round(origin.x + x), y: Math.round(origin.y + y) }];
  const steps = 10;

  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from[0], from[1]) });
  for (let step = 1; step <= steps; step++) {
    const x = from[0] + ((to[0] - from[0]) * step) / steps;
    const y = from[1] + ((to[1] - from[1]) * step) / steps;
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(x, y) });
    // Fixed wait (pace): a finger moves a frame at a time.
    await page.waitForTimeout(16);
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await client.detach();
}

/** Draws a rectangle with the mouse, to have something on the page, and goes back to Select. */
async function addShape(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const origin = (await sheet(page).boundingBox())!;
  await page.keyboard.press('u');
  await page.mouse.move(origin.x + from[0], origin.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(origin.x + to[0], origin.y + to[1], { steps: 4 });
  await page.mouse.up();
  await page.keyboard.press('v');
  await expect(viewport(page)).toHaveAttribute('data-tool', 'select');
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
  expect(await scrollTop(page)).toBe(0);
});

test.describe('a finger', () => {
  test('with the Select tool, scrolls a portrait page by dragging on an empty part of it', async ({ page }) => {
    await fingerDrag(page, [300, 450], [300, 200]);

    await expect.poll(() => scrollTop(page)).toBeGreaterThan(100);
    await expect(page.locator('.op-ink')).toHaveCount(0);
  });

  test('with the Pen, draws a stroke and does not scroll the page', async ({ page }) => {
    await page.keyboard.press('b');
    await fingerDrag(page, [200, 450], [320, 200]);

    await expect(page.locator('.op-ink')).toHaveCount(1);
    expect(await scrollTop(page)).toBe(0);
    const box = (await page.locator('.op-ink path').boundingBox())!;
    expect(box.height).toBeGreaterThan(200);
    expect(box.width).toBeGreaterThan(90);
  });

  test('with the Pen while teaching, draws class ink and does not scroll', async ({ page }) => {
    await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Teach' }).click();
    await page.keyboard.press('b');
    await fingerDrag(page, [200, 450], [320, 200]);

    await expect(page.locator('.op-class-ink path')).toHaveCount(1);
    expect(await scrollTop(page)).toBe(0);
  });

  test('with the Shape tool, draws a shape and does not scroll', async ({ page }) => {
    await page.keyboard.press('u');
    await fingerDrag(page, [150, 200], [330, 430]);

    await expect(page.locator('.op-shape')).toHaveCount(1);
    expect(await scrollTop(page)).toBe(0);
    const box = (await page.locator('.op-shape').boundingBox())!;
    expect(box.width).toBeCloseTo(180, -1);
    expect(box.height).toBeCloseTo(230, -1);
  });

  test('with the Select tool, moves a shape by dragging it, without scrolling', async ({ page }) => {
    await addShape(page, [150, 200], [330, 330]);
    const before = (await page.locator('.op-shape').boundingBox())!;

    await fingerDrag(page, [240, 265], [300, 420]);

    const after = (await page.locator('.op-shape').boundingBox())!;
    expect(after.x - before.x).toBeCloseTo(60, -1);
    expect(after.y - before.y).toBeCloseTo(155, -1);
    expect(await scrollTop(page)).toBe(0);
  });

  test('with the Select tool, moves a stroke of permanent ink by dragging it, without scrolling', async ({ page }) => {
    await page.keyboard.press('b');
    await fingerDrag(page, [150, 300], [400, 300]);
    await page.keyboard.press('v');
    const before = (await page.locator('.op-ink path').boundingBox())!;

    await fingerDrag(page, [280, 300], [330, 420]);

    const after = (await page.locator('.op-ink path').boundingBox())!;
    expect(after.x - before.x).toBeCloseTo(50, -1);
    expect(after.y - before.y).toBeCloseTo(120, -1);
    expect(await scrollTop(page)).toBe(0);
  });

  test('with the Select tool, moves a text box by dragging it, without scrolling', async ({ page }) => {
    await page.keyboard.press('t');
    await sheet(page).tap({ position: { x: 200, y: 300 } });
    await page.keyboard.type('Kinetic energy');
    await page.keyboard.press('Escape');
    await page.keyboard.press('v');
    const before = (await page.locator('.op-text').boundingBox())!;

    // It is let go well short of half-way down the page, where the box's edge would be pulled into line with the page's middle.
    await fingerDrag(page, [230, 300], [290, 380]);

    const after = (await page.locator('.op-text').boundingBox())!;
    expect(after.x - before.x).toBeCloseTo(60, -1);
    expect(after.y - before.y).toBeCloseTo(80, -1);
    expect(await scrollTop(page)).toBe(0);
  });

  test('with the Eraser, rubs through the stroke it is dragged across, and rubs it out when dragged along it', async ({ page }) => {
    await page.keyboard.press('b');
    await fingerDrag(page, [150, 300], [400, 300]);
    await expect(page.locator('.op-ink')).toHaveCount(1);

    await page.keyboard.press('e');
    await fingerDrag(page, [280, 220], [280, 380]);
    await expect(page.locator('.op-ink')).toHaveCount(2);
    await fingerDrag(page, [140, 300], [410, 300]);

    await expect(page.locator('.op-ink')).toHaveCount(0);
    expect(await scrollTop(page)).toBe(0);
  });

  test('with the Hand, scrolls the page', async ({ page }) => {
    await page.keyboard.press('h');
    await fingerDrag(page, [300, 450], [300, 250]);

    await expect.poll(() => scrollTop(page)).toBeCloseTo(200, -1);
  });

  test('taps the page with the Text tool to start a text box', async ({ page }) => {
    await page.keyboard.press('t');
    await sheet(page).tap({ position: { x: 200, y: 200 } });

    await expect(page.locator('.op-text-editor')).toBeFocused();
    await page.keyboard.type('Tapped');
    await page.keyboard.press('Escape');
    await expect(page.locator('.op-text')).toHaveText('Tapped');
  });

  test('taps a shape with the Select tool to select it', async ({ page }) => {
    await addShape(page, [150, 200], [330, 330]);
    await page.keyboard.press('Escape');
    await expect(page.locator('.is-selected')).toHaveCount(0);

    await sheet(page).tap({ position: { x: 240, y: 265 } });

    await expect(page.locator('.op-shape')).toContainClass('is-selected');
  });

  /**
   * A button and a text box it shows, which starts hidden. Ends in teach with the Select tool.
   *
   * @param locked lock the button by its padlock first
   */
  async function revealLessonInTeach(page: Page, locked = false): Promise<void> {
    await addShape(page, [150, 200], [330, 330]);
    await page.keyboard.press('t');
    await sheet(page).click({ position: { x: 160, y: 420 } });
    await page.keyboard.type('Kinetic energy');
    await page.keyboard.press('Escape');
    const action = page.getByRole('region', { name: 'Action' });
    await action.getByLabel('Hidden when the lesson starts').check();
    await page.getByRole('complementary', { name: 'Layers' }).locator('.row', { hasText: 'Rectangle' }).locator('.pick').click();
    await whenTapped(page, 'Show or hide objects');
    await action.getByRole('list').getByLabel('Kinetic energy').check();
    if (locked) {
      await page
        .getByRole('complementary', { name: 'Layers' })
        .locator('.row', { hasText: 'Rectangle' })
        .getByRole('button', { name: 'Locked', exact: true })
        .click();
    }
    await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Teach' }).click();
    await expect(page.locator('.op-text')).toBeHidden();
  }

  test('while teaching, taps a button to reveal what it shows', async ({ page }) => {
    await revealLessonInTeach(page);

    await page.locator('.op-shape').tap();

    await expect(page.locator('.op-text')).toBeVisible();
    await page.locator('.op-shape').tap();
    await expect(page.locator('.op-text')).toBeHidden();
  });

  test('while teaching, a drag that starts on a locked button scrolls the page and does not fire it', async ({ page }) => {
    await revealLessonInTeach(page, true);
    const origin = (await sheet(page).boundingBox())!;
    const shape = (await page.locator('.op-shape').boundingBox())!;
    const x = shape.x + shape.width / 2 - origin.x;
    const y = shape.y + shape.height / 2 - origin.y;

    await fingerDrag(page, [x, y], [x, y - 200]);

    await expect.poll(() => scrollTop(page)).toBeGreaterThan(100);
    await expect(page.locator('.op-text')).toBeHidden();
  });

  test('while teaching, a drag that starts on a button that is not locked moves it, without scrolling or firing it', async ({ page }) => {
    await revealLessonInTeach(page);
    const origin = (await sheet(page).boundingBox())!;
    const before = (await page.locator('.op-shape').boundingBox())!;
    const x = before.x + before.width / 2 - origin.x;
    const y = before.y + before.height / 2 - origin.y;

    await fingerDrag(page, [x, y], [x + 60, y + 150]);

    const after = (await page.locator('.op-shape').boundingBox())!;
    expect(after.x - before.x).toBeCloseTo(60, -1);
    expect(after.y - before.y).toBeCloseTo(150, -1);
    expect(await scrollTop(page)).toBe(0);
    await expect(page.locator('.op-text')).toBeHidden();
  });

  test('drags a row in the layers panel to another layer', async ({ page }) => {
    await addShape(page, [150, 200], [330, 330]);
    const layers = page.getByRole('complementary', { name: 'Layers' });
    const row = (await layers.locator('.row .pick').boundingBox())!;
    const upper = (await layers.getByRole('region', { name: 'Upper layer' }).locator('ul').boundingBox())!;
    const origin = (await sheet(page).boundingBox())!;

    await fingerDrag(
      page,
      [row.x + 60 - origin.x, row.y + row.height / 2 - origin.y],
      [upper.x + 60 - origin.x, upper.y + upper.height / 2 - origin.y],
    );

    await expect(layers.getByRole('region', { name: 'Upper layer' }).locator('.row')).toHaveCount(1);
    await expect(layers.getByRole('region', { name: 'Middle layer' }).locator('.row')).toHaveCount(0);
  });
});
