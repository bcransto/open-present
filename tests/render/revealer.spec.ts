import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { writeLessonFile } from '../../src/format';
import { revealerLesson } from '../helpers/revealer';
import { fakeDisk, saveToDisk } from './helpers/disk';
import { counter, dragOnPage, openLessonFile, pointOnScreen, prep, scrolledTo, sheet, teach, viewport } from './helpers/page';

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

/** Where the cover's edge is drawn, in points down the page: 0 when the whole page is covered. */
const coverEdge = (page: Page): Promise<number> => cover(page).evaluate((element: HTMLElement) => parseFloat(element.style.top));

/** How many points of the page the strip that is always left takes up, at the size the page is drawn now. */
async function stripInPoints(page: Page): Promise<number> {
  const [, top] = await pointOnScreen(page, 0, 0);
  const [, down] = await pointOnScreen(page, 0, 100);
  return 48 / ((down - top) / 100);
}

/** What is on top at a place on the page in view, in points: the class of the element a press there would land on. */
async function onTopAt(page: Page, x: number, y: number): Promise<string> {
  const at = await pointOnScreen(page, x, y);
  return page.evaluate(([left, top]) => {
    const element = document.elementFromPoint(left!, top!);
    return element?.getAttribute('class') ?? '';
  }, at);
}

/** Starts teaching with the revealer on, and the page in view covered. */
async function teachCovered(page: Page): Promise<void> {
  await teach(page);
  await revealerButton(page).click();
  await expectWholePageCovered(page);
}

/** Pulls the cover on the page in view down from the top of the page to a place, in points, and waits for it to be there. */
async function pullCoverTo(page: Page, edge: number): Promise<void> {
  const from = await coverEdge(page);
  await dragOnPage(page, [[300, from + 20], [300, edge + 20]]);
  await expect.poll(() => coverEdge(page)).toBeCloseTo(edge, 0);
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

test.describe('the cover is pulled down', () => {
  // Tall enough that the whole page is in view while teaching, so nothing here scrolls.
  test.use({ viewport: { width: 1100, height: 1400 } });

  test('a drag on the black uncovers the page from the top, as far as the pointer goes', async ({ page }) => {
    await teachCovered(page);

    await dragOnPage(page, [[300, 100], [300, 350]]);

    await expect.poll(() => coverEdge(page)).toBeCloseTo(250, 0);
    // What is above the edge shows, and takes a press. What is below is still under the cover, down to the bottom of the sheet.
    expect(await onTopAt(page, 100, 70)).toContain('op-text');
    expect(await onTopAt(page, 140, 325)).toBe('op-cover');
    const over = (await cover(page).boundingBox())!;
    const paper = (await sheet(page).boundingBox())!;
    expect(Math.abs(over.y + over.height - (paper.y + paper.height))).toBeLessThan(0.5);
    expect(Math.abs(over.width - paper.width)).toBeLessThan(0.5);
  });

  test('it shows where it will be left while it is dragged, and is dragged back up to cover the page again', async ({ page }) => {
    await teachCovered(page);

    await dragOnPage(page, [[300, 100], [300, 400]], { release: false });
    await expect.poll(() => coverEdge(page)).toBeCloseTo(300, 0);
    await page.mouse.up();
    await expect.poll(() => coverEdge(page)).toBeCloseTo(300, 0);

    await dragOnPage(page, [[300, 500], [300, 280]]);
    await expect.poll(() => coverEdge(page)).toBeCloseTo(80, 0);
    // Further up than the top of the page is the top of the page.
    await dragOnPage(page, [[300, 500], [300, 100]]);
    await expectWholePageCovered(page);
  });

  test('it stops with a strip 48 pixels deep left at the bottom, which can be taken hold of to pull it back up', async ({ page }) => {
    await teachCovered(page);
    const furthest = 792 - (await stripInPoints(page));

    await dragOnPage(page, [[300, 4], [300, 790]]);

    await expect.poll(() => coverEdge(page)).toBeCloseTo(furthest, 1);
    const over = (await cover(page).boundingBox())!;
    expect(over.height).toBeCloseTo(48, 0);

    // The strip is the cover: a drag that starts on it pulls the cover back up.
    await dragOnPage(page, [[300, 785], [300, 485]]);
    await expect.poll(() => coverEdge(page)).toBeCloseTo(furthest - 300, 0);
  });

  test('the strip is still 48 pixels deep when the window is made smaller with the cover pulled all the way, and the cover is not forgotten', async ({ page }) => {
    await teachCovered(page);
    await dragOnPage(page, [[300, 4], [300, 790]]);
    const before = await coverEdge(page);
    expect(before).toBeCloseTo(792 - (await stripInPoints(page)), 1);
    const depth = async (): Promise<number> => (await cover(page).boundingBox())!.height;
    expect(await depth()).toBeCloseTo(48, 0);

    // A narrower window draws the page smaller, so the same edge would leave a thinner strip.
    await page.setViewportSize({ width: 640, height: 1400 });
    await expect.poll(async () => (await sheet(page).boundingBox())!.width).toBeLessThan(600);
    await expect.poll(depth).toBeCloseTo(48, 0);
    expect(await coverEdge(page)).toBeLessThan(before - 10);
    expect(await coverEdge(page)).toBeCloseTo(792 - (await stripInPoints(page)), 1);

    // Made as wide as it was, the cover is where it was left.
    await page.setViewportSize({ width: 1100, height: 1400 });
    await expect.poll(() => coverEdge(page)).toBeCloseTo(before, 1);
    await expect.poll(depth).toBeCloseTo(48, 0);
  });

  test('Esc puts it back where it was when it was taken hold of', async ({ page }) => {
    await teachCovered(page);
    await pullCoverTo(page, 200);

    await dragOnPage(page, [[300, 300], [300, 600]], { release: false });
    await expect.poll(() => coverEdge(page)).toBeCloseTo(500, 0);
    await page.keyboard.press('Escape');
    await expect.poll(() => coverEdge(page)).toBeCloseTo(200, 0);

    // Letting go afterwards is nothing, and the revealer is still on.
    await page.mouse.up();
    await expect.poll(() => coverEdge(page)).toBeCloseTo(200, 0);
    await expect(revealerButton(page)).toHaveAttribute('aria-pressed', 'true');
  });

  test('a press on the part that shows goes to the tool: a button there is tapped', async ({ page }) => {
    await teachCovered(page);
    await pullCoverTo(page, 400);

    await clickAt(page, 140, 325);

    await expect(answer(page)).toBeVisible();
    await expect.poll(() => coverEdge(page)).toBeCloseTo(400, 0);
  });

  test('the pen draws on the part that shows, and that ink is hidden when the cover is dragged back up over it', async ({ page }) => {
    await teachCovered(page);
    await pullCoverTo(page, 400);

    await page.keyboard.press('b');
    await dragOnPage(page, [[300, 180], [420, 240]]);
    await expect(page.locator('.op-class-ink path')).toHaveCount(1);
    await expect.poll(() => coverEdge(page)).toBeCloseTo(400, 0);

    // With the pen still in hand, a drag on the black moves the cover and draws nothing.
    await dragOnPage(page, [[300, 500], [300, 200]]);
    await expect.poll(() => coverEdge(page)).toBeCloseTo(100, 0);
    await expect(page.locator('.op-class-ink path')).toHaveCount(1);
    // The ink is still on the page, under the cover.
    for (const [x, y] of [[300, 180], [360, 210], [420, 240]] as const) expect(await onTopAt(page, x, y)).toBe('op-cover');
  });

  test('turning the page covers the new page whole, and coming back covers the first whole again', async ({ page }) => {
    await teachCovered(page);
    await pullCoverTo(page, 300);

    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    await expectWholePageCovered(page);
    await pullCoverTo(page, 200);

    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 2');
    await expectWholePageCovered(page);
  });

  test('turning the revealer off and on, or leaving teaching and coming back, covers the whole page again', async ({ page }) => {
    await teachCovered(page);
    await pullCoverTo(page, 300);

    await page.keyboard.press('Alt+r');
    await expect(cover(page)).toHaveCount(0);
    await page.keyboard.press('Alt+r');
    await expectWholePageCovered(page);

    await pullCoverTo(page, 300);
    await prep(page);
    await teach(page);
    await expectWholePageCovered(page);
  });

  test('another finger pressing and lifting meanwhile does nothing to the drag', async ({ page }) => {
    await teachCovered(page);
    const other = async (type: 'pointerdown' | 'pointerup'): Promise<void> => {
      const [clientX, clientY] = await pointOnScreen(page, 450, 700);
      await page.evaluate(
        ([kind, x, y]) => {
          const target = document.elementFromPoint(x, y) ?? document.body;
          target.dispatchEvent(new PointerEvent(kind, { pointerId: 99, pointerType: 'touch', button: 0, bubbles: true, clientX: x, clientY: y }));
        },
        [type, clientX, clientY] as const,
      );
    };

    await dragOnPage(page, [[300, 100], [300, 300]], { release: false });
    await other('pointerdown');
    await other('pointerup');
    await expect.poll(() => coverEdge(page)).toBeCloseTo(200, 0);

    // The first pointer still has it.
    await page.mouse.move(...(await pointOnScreen(page, 300, 450)), { steps: 3 });
    await page.mouse.up();
    await expect.poll(() => coverEdge(page)).toBeCloseTo(350, 0);
  });

  test('choosing another tool part-way drops the drag, and the cover is where it was', async ({ page }) => {
    await teachCovered(page);
    await pullCoverTo(page, 150);

    await dragOnPage(page, [[300, 300], [300, 600]], { release: false });
    await expect.poll(() => coverEdge(page)).toBeCloseTo(450, 0);
    await page.keyboard.press('b');
    await expect.poll(() => coverEdge(page)).toBeCloseTo(150, 0);
    await page.mouse.up();
    await expect.poll(() => coverEdge(page)).toBeCloseTo(150, 0);
    await expect(page.locator('.op-class-ink path')).toHaveCount(0);
  });

  test('a save that finishes while the cover is dragged leaves it where the drag has it', async ({ page }) => {
    await teachCovered(page);
    await pullCoverTo(page, 400);

    // Back up over what was showing, and held there.
    await dragOnPage(page, [[300, 500], [300, 250]], { release: false });
    await expect.poll(() => coverEdge(page)).toBeCloseTo(150, 0);
    await saveToDisk(page);
    // The page was drawn again for the save. What the drag had covered is still covered.
    expect(await coverEdge(page)).toBeCloseTo(150, 0);
    expect(await onTopAt(page, 140, 325)).toBe('op-cover');

    await page.mouse.up();
    await expect.poll(() => coverEdge(page)).toBeCloseTo(150, 0);
    // And it was the drag that left it there: another drag starts from that place.
    await dragOnPage(page, [[300, 500], [300, 600]]);
    await expect.poll(() => coverEdge(page)).toBeCloseTo(250, 0);
  });

  test('turning the page part-way drops the drag, and the new page is covered whole', async ({ page }) => {
    await teachCovered(page);

    await dragOnPage(page, [[300, 100], [300, 400]], { release: false });
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    await expectWholePageCovered(page);
    await page.mouse.up();
    await expectWholePageCovered(page);
  });
});

test.describe('what is done on the part that shows stops at the cover’s edge', () => {
  // Tall enough to show the whole page while teaching, so that nothing here scrolls it.
  test.use({ viewport: { width: 1100, height: 1400 } });

  const classInk = (page: Page): Locator => page.locator('.op-class-ink path:not(.op-ink-drawing)');

  /** Where something is drawn, in points on the page in view. */
  async function drawnAt(page: Page, locator: Locator): Promise<{ left: number; top: number; right: number; bottom: number }> {
    const [left, top] = await pointOnScreen(page, 0, 0);
    const [right] = await pointOnScreen(page, 100, 0);
    const scale = (right - left) / 100;
    const box = (await locator.boundingBox())!;
    return { left: (box.x - left) / scale, top: (box.y - top) / scale, right: (box.x + box.width - left) / scale, bottom: (box.y + box.height - top) / scale };
  }

  test.beforeEach(async ({ page }) => {
    await teachCovered(page);
    await pullCoverTo(page, 400);
  });

  test('a stroke of the pen that runs on under the cover stops at its edge, and none of the ink is under it', async ({ page }) => {
    await page.keyboard.press('b');
    // Down the part that shows and on under the cover, along under it, and back up.
    await dragOnPage(page, [[200, 300], [200, 600], [400, 600], [400, 300]]);
    await expect(classInk(page)).toHaveCount(1);
    // With the revealer off, all of it is seen.
    await page.keyboard.press('Alt+r');
    const drawn = await drawnAt(page, classInk(page));
    // It reaches the edge, and nothing of it is past it: the pen's line is 3 points wide.
    expect(drawn.bottom).toBeGreaterThan(398);
    expect(drawn.bottom).toBeLessThan(400.6);
    expect(drawn.top).toBeLessThan(302);
    expect(drawn.left).toBeLessThan(202);
    expect(drawn.right).toBeGreaterThan(398);
  });

  test('so does a stroke of the highlighter, for all its width', async ({ page }) => {
    await page.keyboard.press('l');
    await page.locator('.strip').getByRole('group', { name: 'Highlighter width' }).getByRole('button', { name: 'Wide' }).click();
    await dragOnPage(page, [[200, 300], [200, 600], [400, 600]]);
    await page.keyboard.press('Alt+r');
    const drawn = await drawnAt(page, classInk(page));
    expect(drawn.bottom).toBeGreaterThan(396);
    expect(drawn.bottom).toBeLessThan(401.5);
  });

  test('the eraser rubs out what shows and nothing under the cover, however far under it is dragged', async ({ page }) => {
    // Two lines of class ink, drawn with the revealer off: one that will show, and one that will be under the cover.
    await page.keyboard.press('Alt+r');
    await page.keyboard.press('b');
    await dragOnPage(page, [[100, 380], [300, 380]]);
    await dragOnPage(page, [[100, 430], [300, 430]]);
    await expect(classInk(page)).toHaveCount(2);
    await page.keyboard.press('Alt+r');
    await pullCoverTo(page, 400);

    await page.keyboard.press('e');
    await page.locator('.strip').getByRole('group', { name: 'Eraser size' }).getByRole('button', { name: 'Large' }).click();
    // Down through the first line and on, far under the cover, through where the second is.
    await dragOnPage(page, [[200, 300], [200, 600]], { release: false });
    // The eraser is held clear of the cover: its ring is at the edge and not over it.
    const ring = await drawnAt(page, page.locator('.op-eraser'));
    expect(ring.bottom).toBeGreaterThan(399);
    expect(ring.bottom).toBeLessThan(400.6);
    await page.mouse.up();

    // The line that shows is rubbed through, and the one under the cover is whole.
    await expect(classInk(page)).toHaveCount(3);
    await page.keyboard.press('Alt+r');
    const under = await drawnAt(page, classInk(page).last());
    const lines = await Promise.all([0, 1, 2].map((index) => drawnAt(page, classInk(page).nth(index))));
    const whole = lines.filter((line) => line.top > 420);
    expect(whole).toHaveLength(1);
    expect(whole[0]!.right - whole[0]!.left).toBeGreaterThan(200);
    expect(under.top).toBeGreaterThan(370);
  });

  test('the largest eraser rubs nothing out under a cover whose edge is nearer the top of the page than the eraser reaches', async ({ page }) => {
    // A line of class ink 22 points down the page, and the cover pulled only 12 points down: the line is under it.
    await page.keyboard.press('Alt+r');
    await page.keyboard.press('b');
    await dragOnPage(page, [[100, 22], [400, 22]]);
    await expect(classInk(page)).toHaveCount(1);
    await page.keyboard.press('Alt+r');
    await pullCoverTo(page, 12);

    await page.keyboard.press('e');
    await page.locator('.strip').getByRole('group', { name: 'Eraser size' }).getByRole('button', { name: 'Large' }).click();
    await dragOnPage(page, [[150, 3], [350, 8]], { release: false });
    // Its ring reaches the cover's edge and no further.
    const ring = await drawnAt(page, page.locator('.op-eraser'));
    expect(ring.bottom).toBeLessThan(12.6);
    await page.mouse.up();

    await page.keyboard.press('Alt+r');
    await expect(classInk(page)).toHaveCount(1);
    const line = await drawnAt(page, classInk(page));
    expect(line.right - line.left).toBeGreaterThan(299);
  });

  test('a press of the eraser on the grey beside the cover rubs nothing out', async ({ page }) => {
    // A line of class ink that shows, just above the cover's edge and close to the side of the page.
    await page.keyboard.press('b');
    await dragOnPage(page, [[4, 385], [60, 385]]);
    await expect(classInk(page)).toHaveCount(1);

    await page.keyboard.press('e');
    await page.locator('.strip').getByRole('group', { name: 'Eraser size' }).getByRole('button', { name: 'Large' }).click();
    // On the grey to the left of the page, well below the edge, where the cover is beside it.
    const [, down] = await pointOnScreen(page, 0, 600);
    const paper = (await sheet(page).boundingBox())!;
    expect(paper.x, 'there is grey to the left of the page').toBeGreaterThan(8);
    await page.mouse.move(paper.x / 2, down);
    await page.mouse.down();
    await page.mouse.move(paper.x / 2, down + 40, { steps: 3 });
    await page.mouse.up();

    await expect(classInk(page)).toHaveCount(1);
    const line = await drawnAt(page, classInk(page));
    expect(line.right - line.left).toBeGreaterThan(55);
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', /Undo Draw/);
  });

  test('the pen draws nothing where less of the page shows than half its line is wide', async ({ page }) => {
    await page.keyboard.press('Alt+r');
    await page.keyboard.press('Alt+r');
    await pullCoverTo(page, 5);
    await page.keyboard.press('b');
    await page.locator('.strip').getByRole('group', { name: 'Pen width' }).getByRole('button', { name: 'Marker' }).click();
    await dragOnPage(page, [[100, 2], [300, 3]]);
    await expect(classInk(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();

    // A fine pen has room.
    await page.locator('.strip').getByRole('group', { name: 'Pen width' }).getByRole('button', { name: 'Fine' }).click();
    await dragOnPage(page, [[100, 2], [300, 3]]);
    await expect(classInk(page)).toHaveCount(1);
  });

  test('an object dragged down stops when the pointer reaches the edge, and is left there as one step', async ({ page }) => {
    const button = page.locator('[data-object-id="o2"]');
    const before = await drawnAt(page, button);
    // From the middle of the button, 75 points above the edge, to far under the cover.
    await dragOnPage(page, [[142, 325], [142, 700]], { release: false });
    const held = await drawnAt(page, button);
    expect(held.top - before.top).toBeCloseTo(75, 0);
    await page.mouse.up();
    const after = await drawnAt(page, button);
    expect(after.top - before.top).toBeCloseTo(75, 0);
    expect(after.left - before.left).toBeCloseTo(0, 0);
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', /Undo Move/);
    await expect.poll(() => coverEdge(page)).toBeCloseTo(400, 0);
  });

  test('a shape drawn in class stops at the edge too', async ({ page }) => {
    await page.keyboard.press('u');
    await dragOnPage(page, [[300, 200], [450, 650]]);
    const drawn = await drawnAt(page, page.locator('.op-shape').last());
    expect(drawn.top).toBeCloseTo(200, 0);
    expect(drawn.bottom).toBeGreaterThan(398);
    expect(drawn.bottom).toBeLessThan(402);
  });

  test('a shape held square with Shift is no bigger than the part that shows has room for', async ({ page }) => {
    await page.keyboard.press('u');
    // Much further across than down: squared on the longer side it would run on to 600.
    await dragOnPage(page, [[100, 200], [500, 390]], { shift: true });
    const drawn = await drawnAt(page, page.locator('.op-shape').last());
    expect(drawn.top).toBeCloseTo(200, 0);
    expect(drawn.bottom).toBeGreaterThan(398);
    expect(drawn.bottom).toBeLessThan(402);
    expect(drawn.right - drawn.left).toBeCloseTo(drawn.bottom - drawn.top, 0);
  });

  test('a line held to 45 degrees with Shift stops at the edge without turning', async ({ page }) => {
    await page.keyboard.press('u');
    await page.locator('.strip').getByRole('group', { name: 'Shape kind' }).getByRole('button', { name: 'Line', exact: true }).click();
    // Nearer the diagonal than level: at its full length it would end at 418.
    await dragOnPage(page, [[100, 250], [300, 380]], { shift: true });
    const drawn = await drawnAt(page, page.locator('.op-shape').last());
    expect(drawn.bottom).toBeGreaterThan(398);
    expect(drawn.bottom).toBeLessThan(402);
    expect(drawn.right - drawn.left).toBeCloseTo(drawn.bottom - drawn.top, 0);
  });

  test('a polygon with equal sides, held to its proportions with Shift, is no bigger than there is room for', async ({ page }) => {
    await page.keyboard.press('u');
    await page.locator('.strip').getByRole('group', { name: 'Shape kind' }).getByRole('button', { name: 'Polygon', exact: true }).click();
    await dragOnPage(page, [[100, 200], [500, 390]], { shift: true });
    const drawn = await drawnAt(page, page.locator('.op-polygon').last());
    expect(drawn.top).toBeCloseTo(200, 0);
    expect(drawn.bottom).toBeGreaterThan(396);
    expect(drawn.bottom).toBeLessThan(402);
  });

  test('a corner of a polygon drawn corner by corner, held to 45 degrees with Shift, is put at the edge and no further', async ({ page }) => {
    await page.keyboard.press('u');
    await page.locator('.strip').getByRole('group', { name: 'Shape kind' }).getByRole('button', { name: 'Freeform', exact: true }).click();
    await clickAt(page, 100, 250);
    await clickAt(page, 300, 250);
    // From (300, 250) toward (480, 390) is nearer the diagonal: at its full length that side would end below 400.
    await page.keyboard.down('Shift');
    await clickAt(page, 480, 390);
    await page.keyboard.up('Shift');
    await page.keyboard.press('Enter');
    const drawn = await drawnAt(page, page.locator('.op-polygon').last());
    expect(drawn.bottom).toBeGreaterThan(396);
    expect(drawn.bottom).toBeLessThan(402);
    expect(drawn.right).toBeGreaterThan(440);
  });

  test('with the revealer off, the pen draws as far down the page as it is taken', async ({ page }) => {
    await page.keyboard.press('Alt+r');
    await page.keyboard.press('b');
    await dragOnPage(page, [[200, 300], [200, 600]]);
    expect((await drawnAt(page, classInk(page))).bottom).toBeGreaterThan(598);
  });
});

test.describe('on a page taller than the window', () => {
  test('the page scrolls under a drag of the cover held at the bottom of the page area, and the cover comes with it', async ({ page }) => {
    await teachCovered(page);
    const area = (await viewport(page).boundingBox())!;
    const [x, y] = await pointOnScreen(page, 300, 100);

    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, area.y + area.height - 6, { steps: 6 });
    // It scrolls to the end of the page, and is then still, so that what follows can be measured.
    const end = await viewport(page).evaluate((element) => element.scrollHeight - element.clientHeight);
    expect(end).toBeGreaterThan(150);
    await expect.poll(() => scrolledTo(page)).toBe(end);

    // The pointer has not moved since, and the edge has come with the page: it is as far above the pointer as it was when it was taken hold of.
    const underPointer = async (): Promise<number> => {
      const [, top] = await pointOnScreen(page, 0, 0);
      const [, down] = await pointOnScreen(page, 0, 100);
      return ((area.y + area.height - 6 - top) / (down - top)) * 100;
    };
    const expected = (await underPointer()) - 100;
    await expect.poll(() => coverEdge(page)).toBeCloseTo(expected, 0);
    // Which is further down the page than the pointer could have pulled it on a page that stood still.
    expect(expected).toBeGreaterThan(500);

    await page.mouse.up();
    await expect.poll(() => coverEdge(page)).toBeCloseTo(expected, 0);
    expect(await scrolledTo(page)).toBe(end);
  });

  // This is a turn of the mouse's wheel, and nothing more. It is how the
  // classroom panel sends two fingers, as a trackpad does, and it is what is
  // held here. On a true touch screen two fingers on the cover do not scroll:
  // the cover takes every touch on it for itself, so that one finger drags it.
  test('a turn of the wheel over the cover scrolls the page and leaves the cover where it is', async ({ page }) => {
    await teachCovered(page);
    await page.mouse.move(...(await pointOnScreen(page, 300, 200)));

    await page.mouse.wheel(0, 300);

    await expect.poll(() => scrolledTo(page)).toBe(300);
    await expectWholePageCovered(page);
  });
});

test.describe('with a finger on a touch screen', () => {
  test.use({ hasTouch: true });

  test('one finger on the cover pulls it down, and does not scroll the page', async ({ page }) => {
    await teachCovered(page);
    const [x, from] = await pointOnScreen(page, 300, 100);
    const [, to] = await pointOnScreen(page, 300, 250);
    const client = await page.context().newCDPSession(page);
    const at = (y: number) => [{ x: Math.round(x), y: Math.round(y) }];

    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
    for (let step = 1; step <= 10; step++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + ((to - from) * step) / 10) });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await client.detach();

    await expect.poll(() => coverEdge(page)).toBeCloseTo(150, 0);
    expect(await scrolledTo(page)).toBe(0);
  });
});

test.describe('whether the revealer is on is remembered on this Mac', () => {
  test('left on, it is still on after a reload, with the whole page covered however far it had been pulled', async ({ page }) => {
    await teachCovered(page);
    await dragOnPage(page, [[300, 100], [300, 400]]);
    await expect.poll(() => coverEdge(page)).toBeGreaterThan(100);

    await page.reload();
    await teach(page);

    await expect(revealerButton(page)).toHaveAttribute('aria-pressed', 'true');
    await expectWholePageCovered(page);
  });

  test('turned off again, it is still off after a reload', async ({ page }) => {
    await teachCovered(page);
    await revealerButton(page).click();
    await expect(cover(page)).toHaveCount(0);

    await page.reload();
    await teach(page);

    await expect(revealerButton(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(cover(page)).toHaveCount(0);
  });

  test('left on, it is on in a window opened afterwards, on another lesson, and shows nothing there until teaching begins', async ({ page, context }) => {
    await teachCovered(page);

    const second = await context.newPage();
    await second.goto('./');
    await expect(sheet(second)).toBeVisible();
    await expect(cover(second)).toHaveCount(0);

    await teach(second);
    await expect(revealerButton(second)).toHaveAttribute('aria-pressed', 'true');
    await expectWholePageCovered(second);
  });
});
