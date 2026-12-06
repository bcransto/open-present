import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { writeLessonFile } from '../../src/format';
import { revealerLesson } from '../helpers/revealer';
import { fakeDisk } from './helpers/disk';
import { openLessonFile, pointOnScreen, prep, sheet, teach } from './helpers/page';

/**
 * The revealer. While teaching, it lays a black cover over the page, above
 * everything on it, which is pulled down to show the page from the top. It is
 * turned on and off by a button under the tools and by Option and R, and is
 * no part of the lesson.
 */

/** The cover, which is there only while the revealer is on, while teaching. */
const cover = (page: Page): Locator => page.locator('.op-cover');
/** The button under the tools that turns the revealer on and off. */
const revealerButton = (page: Page): Locator => page.getByRole('button', { name: 'Revealer' });
/** The answer on the first page, which its button shows. */
const answer = (page: Page): Locator => page.locator('[data-object-id="o3"]');

/** Clicks a place on the page in view, in points, whatever is drawn there. */
async function clickAt(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.click(...(await pointOnScreen(page, x, y)));
}

/** Requires the cover to lie over the whole sheet, to the pixel. */
async function expectWholePageCovered(page: Page): Promise<void> {
  await expect
    .poll(async () => {
      const over = await cover(page).boundingBox();
      const paper = (await sheet(page).boundingBox())!;
      return over && [over.x - paper.x, over.y - paper.y, over.width - paper.width, over.height - paper.height].map((off) => Math.round(off));
    }, 'the cover lies over the whole sheet')
    .toEqual([0, 0, 0, 0]);
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Covered', writeLessonFile({ lesson: revealerLesson(), assets: new Map() }));
});

test.describe('the revealer is turned on and off while teaching', () => {
  test('it is off to begin with', async ({ page }) => {
    await teach(page);

    await expect(revealerButton(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(cover(page)).toHaveCount(0);
  });

  test('its button turns it on, with the whole page covered, and off again', async ({ page }) => {
    await teach(page);

    await revealerButton(page).click();
    await expect(revealerButton(page)).toHaveAttribute('aria-pressed', 'true');
    await expectWholePageCovered(page);
    // It is black, and above everything on the page: nothing under it is the top thing anywhere on it.
    await expect(cover(page)).toHaveCSS('background-color', 'rgb(0, 0, 0)');
    const [x, y] = await pointOnScreen(page, 100, 70);
    expect(await page.evaluate(([left, top]) => document.elementFromPoint(left!, top!)?.className, [x, y])).toBe('op-cover');

    await revealerButton(page).click();
    await expect(revealerButton(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(cover(page)).toHaveCount(0);
  });

  test('Option and R turns it on and off, and the button says which it is', async ({ page }) => {
    await teach(page);

    await page.keyboard.press('Alt+r');
    await expectWholePageCovered(page);
    await expect(revealerButton(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(revealerButton(page)).toHaveAttribute('title', /\(⌥R\)$/);

    await page.keyboard.press('Alt+r');
    await expect(cover(page)).toHaveCount(0);
    await expect(revealerButton(page)).toHaveAttribute('aria-pressed', 'false');
  });

  test('while preparing there is no button, the key does nothing, and nothing is covered', async ({ page }) => {
    await expect(revealerButton(page)).toHaveCount(0);
    await page.keyboard.press('Alt+r');
    await expect(cover(page)).toHaveCount(0);

    // It was not turned on unseen: teaching starts with nothing covered.
    await teach(page);
    await expect(revealerButton(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(cover(page)).toHaveCount(0);
  });

  test('left on, it shows nothing while preparing, and covers the page again when teaching begins', async ({ page }) => {
    await teach(page);
    await revealerButton(page).click();
    await expectWholePageCovered(page);

    await prep(page);
    await expect(cover(page)).toHaveCount(0);
    // Everything can be worked on as usual.
    await clickAt(page, 140, 325);
    await expect(page.locator('[data-object-id="o2"]')).toHaveClass(/is-selected/);

    await teach(page);
    await expectWholePageCovered(page);
  });
});

test.describe('what is under the cover', () => {
  test('a button is not tapped through it, and is tapped once the revealer is off', async ({ page }) => {
    await teach(page);
    await revealerButton(page).click();
    await expectWholePageCovered(page);

    await clickAt(page, 140, 325);
    await page.keyboard.press('Alt+r');
    await expect(cover(page)).toHaveCount(0);
    await expect(answer(page)).toBeHidden();

    await clickAt(page, 140, 325);
    await expect(answer(page)).toBeVisible();
  });

  test('is not written on by the pen, whose press on the cover draws nothing', async ({ page }) => {
    await teach(page);
    await revealerButton(page).click();
    await page.keyboard.press('b');
    await expectWholePageCovered(page);

    // A press and a little way along, short of anything a drag of the cover could change.
    const [x, y] = await pointOnScreen(page, 300, 200);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.press('Alt+r');

    await expect(cover(page)).toHaveCount(0);
    await expect(page.locator('.op-class-ink path')).toHaveCount(0);
  });
});
