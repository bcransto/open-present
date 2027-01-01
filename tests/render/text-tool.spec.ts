import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { buildPdf } from '../helpers/minimal-pdf';
import { arrange, boxes, clickPage, counter, editor, placeOf, redoButton, sheet, undoButton, wordsOf } from './helpers/page';

/**
 * One saved box, found by its text. Boxes are stacked with z-index, so their
 * order in the document does not say which is which.
 */
const box = (page: Page, text: string) => boxes(page).filter({ hasText: text });
const toolButton = (page: Page, name: 'Select' | 'Text' | 'Pen') =>
  page.getByRole('toolbar', { name: 'Tools' }).getByRole('button', { name });
const textControls = (page: Page) => page.getByRole('region', { name: 'Text' });

async function expectTool(page: Page, name: 'Select' | 'Text'): Promise<void> {
  await expect(toolButton(page, name)).toHaveAttribute('aria-pressed', 'true');
  await expect(toolButton(page, name === 'Select' ? 'Text' : 'Select')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.op-viewport')).toHaveAttribute('data-tool', name.toLowerCase());
}

async function lookOf(locator: Locator) {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      fontStyle: style.fontStyle,
      textAlign: style.textAlign,
      color: style.color,
    };
  });
}

/** Adds a saved text box by typing it with the Text tool, and goes back to Select with the box selected. */
async function addText(page: Page, x: number, y: number, text: string): Promise<void> {
  await toolButton(page, 'Text').click();
  await clickPage(page, x, y);
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
});

test.describe('switching tools', () => {
  test('starts with Select, and V and T switch', async ({ page }) => {
    await expectTool(page, 'Select');
    await page.keyboard.press('t');
    await expectTool(page, 'Text');
    await page.keyboard.press('v');
    await expectTool(page, 'Select');
    await page.keyboard.press('Shift+T');
    await expectTool(page, 'Select');
  });

  test('every tool has a button', async ({ page }) => {
    await toolButton(page, 'Text').click();
    await expectTool(page, 'Text');
    await toolButton(page, 'Select').click();
    await expectTool(page, 'Select');
  });

  test('Esc returns to Select', async ({ page }) => {
    await page.keyboard.press('t');
    await page.keyboard.press('Escape');
    await expectTool(page, 'Select');
  });
});

test.describe('the Text tool', () => {
  test.beforeEach(async ({ page }) => {
    await page.keyboard.press('t');
  });

  test('a click on the page creates a box where the click landed, ready to type in', async ({ page }) => {
    await clickPage(page, 200, 150);

    await expect(editor(page)).toBeFocused();
    const place = await placeOf(page, editor(page));
    // Its left edge is at the click, and its first line is centred on it.
    expect(place.x).toBeCloseTo(200, 0);
    expect(Math.abs(place.y + place.height / 2 - 150)).toBeLessThan(1.5);

    await page.keyboard.type('Kinetic energy');
    await expect(editor(page)).toHaveText('Kinetic energy');
    await expect(boxes(page)).toHaveCount(0);
  });

  test('clicking outside the box saves it in place and starts another where the click landed', async ({ page }) => {
    await clickPage(page, 200, 150);
    await page.keyboard.type('Kinetic energy');
    const typedAt = await placeOf(page, editor(page));

    await clickPage(page, 320, 400);

    await expect(boxes(page)).toHaveCount(1);
    await expect(boxes(page)).toHaveText('Kinetic energy');
    await expect(editor(page)).toBeFocused();
    await expect(editor(page)).toHaveText('');
    expect((await placeOf(page, editor(page))).x).toBeCloseTo(320, 0);
    await expectTool(page, 'Text');
    const savedAt = await placeOf(page, boxes(page));
    expect(savedAt.x).toBeCloseTo(typedAt.x, 0);
    expect(savedAt.y).toBeCloseTo(typedAt.y, 0);
    expect(savedAt.width).toBeCloseTo(typedAt.width, 0);
    expect(savedAt.height).toBeCloseTo(typedAt.height, 0);
  });

  test('clicking the grey area around the page saves the box too', async ({ page }) => {
    await clickPage(page, 200, 150);
    await page.keyboard.type('Kinetic energy');

    await page.locator('.op-viewport').click({ position: { x: 4, y: 300 } });

    await expect(editor(page)).toHaveCount(0);
    await expect(boxes(page)).toHaveText('Kinetic energy');
    await expectTool(page, 'Text');
  });

  test('several boxes are typed one after another, each its own step to undo', async ({ page }) => {
    for (const [index, words] of ['One', 'Two', 'Three'].entries()) {
      await clickPage(page, 200, 150 + index * 100);
      // Letters that are the keys of tools go to the words, in every box and not only the first.
      await page.keyboard.type(`${words} vub`);
    }
    await expectTool(page, 'Text');
    await page.keyboard.press('Escape');
    await expect(boxes(page)).toHaveCount(3);
    for (const words of ['One vub', 'Two vub', 'Three vub']) await expect(box(page, words)).toHaveCount(1);
    for (const left of [2, 1, 0]) {
      await page.keyboard.press('Meta+z');
      await expect(boxes(page)).toHaveCount(left);
    }
    await expect(undoButton(page)).toBeDisabled();
  });

  test('a click inside the box being typed in moves the caret, and starts no other', async ({ page }) => {
    await clickPage(page, 200, 150);
    await page.keyboard.type('inetic');
    const place = (await editor(page).boundingBox())!;
    await page.mouse.click(place.x + 1, place.y + place.height / 2);
    await page.keyboard.type('K');
    await expect(editor(page)).toHaveText('Kinetic');
    await expect(boxes(page)).toHaveCount(0);
  });

  test('a click on the words of another box while one is typed in saves the one and types in the other', async ({ page }) => {
    await clickPage(page, 200, 150);
    await page.keyboard.type('Kinetic');
    await clickPage(page, 200, 300);
    await page.keyboard.type('Potential');
    const words = (await wordsOf(box(page, 'Kinetic')).boundingBox())!;
    await page.mouse.click(words.x + words.width - 1, words.y + words.height / 2);
    await expect(editor(page)).toHaveText('Kinetic');
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type(' energy');
    await page.keyboard.press('Escape');
    await expect(boxes(page)).toHaveCount(2);
    await expect(box(page, 'Kinetic energy')).toContainClass('is-selected');
    await expect(box(page, 'Potential')).toHaveCount(1);
  });

  test('a size typed for the box being typed in is applied to it by a click elsewhere, which then starts the next', async ({ page }) => {
    await clickPage(page, 200, 150);
    await page.keyboard.type('Big');
    await page.getByLabel('Size', { exact: true }).fill('36');
    await clickPage(page, 200, 350);
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type('Next');
    await page.keyboard.press('Escape');
    await expect(boxes(page)).toHaveCount(2);
    expect((await lookOf(box(page, 'Big'))).fontSize).toBe('36px');
    await page.keyboard.press('Meta+z');
    await page.keyboard.press('Meta+z');
    await expect(undoButton(page)).toBeDisabled();
  });

  test('Esc saves the box and leaves it selected with the Text tool in hand, and a second Esc goes back to Select', async ({ page }) => {
    await clickPage(page, 200, 150);
    await page.keyboard.type('Kinetic energy');
    const typedAt = await placeOf(page, editor(page));

    await page.keyboard.press('Escape');

    await expect(editor(page)).toHaveCount(0);
    await expect(boxes(page)).toHaveText('Kinetic energy');
    await expectTool(page, 'Text');
    await expect(boxes(page)).toContainClass('is-selected');
    const savedAt = await placeOf(page, boxes(page));
    expect(savedAt.x).toBeCloseTo(typedAt.x, 0);
    expect(savedAt.y).toBeCloseTo(typedAt.y, 0);

    await page.keyboard.press('Escape');
    await expectTool(page, 'Select');
    await expect(boxes(page)).toContainClass('is-selected');
  });

  test('a box left empty is discarded, whichever way it is finished', async ({ page }) => {
    await clickPage(page, 200, 150);
    await page.keyboard.press('Escape');
    await expect(editor(page)).toHaveCount(0);
    await expect(boxes(page)).toHaveCount(0);
    await expectTool(page, 'Text');

    // By a click elsewhere, which starts another box, and that one by a click off the page.
    await clickPage(page, 200, 150);
    await page.keyboard.type('   ');
    await page.keyboard.press('Enter');
    await clickPage(page, 320, 400);
    await expect(editor(page)).toHaveCount(1);
    await expect(boxes(page)).toHaveCount(0);
    await page.locator('.op-viewport').click({ position: { x: 4, y: 300 } });
    await expect(editor(page)).toHaveCount(0);
    await expect(boxes(page)).toHaveCount(0);

    // Nothing happened to the lesson, so there is nothing to undo.
    await expect(undoButton(page)).toBeDisabled();
  });

  test('single-key shortcuts are off while a box is being typed in', async ({ page }) => {
    await page.getByRole('button', { name: 'New portrait page' }).click();
    await expect(counter(page)).toHaveText('2 / 2');
    await clickPage(page, 200, 150);

    // The keys go to the text: letters are typed, the arrow moves the caret
    // and Backspace deletes a letter. Page Up is last, because where it leaves
    // the caret differs between macOS and Linux.
    await page.keyboard.type('vt TV');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('PageUp');

    await expect(editor(page)).toHaveText('vt V');
    await expect(editor(page)).toBeFocused();
    await expectTool(page, 'Text');
    await expect(counter(page)).toHaveText('2 / 2');
  });

  test('Enter starts a new line in the same box', async ({ page }) => {
    await clickPage(page, 200, 150);
    await page.keyboard.type('Kinetic');
    await page.keyboard.press('Enter');
    await page.keyboard.type('energy');
    const oneLine = 18 * 1.25;
    await page.keyboard.press('Escape');

    await expect(boxes(page)).toHaveCount(1);
    expect(await boxes(page).evaluate((element) => element.textContent)).toBe('Kinetic\nenergy');
    const scale = await page.evaluate(() => {
      const surface = document.querySelector<HTMLElement>('.op-surface')!;
      return surface.getBoundingClientRect().width / surface.offsetWidth;
    });
    expect((await placeOf(page, boxes(page))).height).toBeCloseTo(2 * oneLine * scale, 0);
  });

  test('a click on a box that is already there edits it, instead of adding another', async ({ page }) => {
    await clickPage(page, 200, 150);
    await page.keyboard.type('Kinetic');
    await page.keyboard.press('Escape');

    await page.keyboard.press('t');
    // A click at the end of the word puts the caret there.
    const size = (await wordsOf(boxes(page)).boundingBox())!;
    await wordsOf(boxes(page)).click({ position: { x: size.width - 1, y: size.height / 2 } });
    await expect(editor(page)).toBeFocused();
    await expect(editor(page)).toHaveText('Kinetic');
    await page.keyboard.type(' energy');
    await page.keyboard.press('Escape');

    await expect(boxes(page)).toHaveCount(1);
    await expect(boxes(page)).toHaveText('Kinetic energy');
  });

  test('picking another tool saves the box being typed in', async ({ page }) => {
    await clickPage(page, 200, 150);
    await page.keyboard.type('Kinetic energy');

    await toolButton(page, 'Select').click();

    await expect(editor(page)).toHaveCount(0);
    await expect(boxes(page)).toHaveText('Kinetic energy');
  });

  test('picking another tool leaves the box selected if the tool is Select, and nothing selected with any other', async ({ page }) => {
    await clickPage(page, 200, 150);
    await page.keyboard.type('Kinetic energy');
    await toolButton(page, 'Select').click();
    await expect(boxes(page)).toContainClass('is-selected');

    await page.keyboard.press('t');
    await clickPage(page, 200, 400);
    await page.keyboard.type('Potential energy');
    await toolButton(page, 'Pen').click();
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Potential energy']);
    await expect(page.locator('.is-selected')).toHaveCount(0);
  });
});

test.describe('a new text box starts with a width', () => {
  /** Where a box is and how wide, as shares of the sheet's width, so that it reads the same at any zoom. */
  const across = async (page: Page, locator: Locator) => {
    const wide = (await sheet(page).boundingBox())!.width;
    const place = await placeOf(page, locator);
    return { left: place.left / wide, right: place.right / wide, width: place.width / wide, height: place.height };
  };
  /** Clicks the page with the Text tool, a share of the way across the sheet. */
  const clickAcross = async (page: Page, share: number, y: number): Promise<void> => {
    await page.keyboard.press('t');
    await clickPage(page, (await sheet(page).boundingBox())!.width * share, y);
  };

  test('it is half as wide as its page before anything is typed, with a line for the caret', async ({ page }) => {
    await clickAcross(page, 0.2, 150);
    await expect(editor(page)).toBeFocused();
    const empty = await across(page, editor(page));
    expect(empty.left).toBeCloseTo(0.2, 2);
    expect(empty.width).toBeCloseTo(0.5, 2);

    // One line deep while empty, and no deeper or wider for a first word.
    await page.keyboard.type('Kinetic');
    const typed = await across(page, editor(page));
    expect(typed.height).toBeGreaterThan(10);
    expect(empty.height).toBeCloseTo(typed.height, 0);
    expect(typed.width).toBeCloseTo(0.5, 2);
  });

  test('what is typed wraps at that width, and the box that is saved is the box that was typed in', async ({ page }) => {
    await clickAcross(page, 0.2, 150);
    await page.keyboard.type('Kinetic');
    const oneLine = (await across(page, editor(page))).height;
    await page.keyboard.type(' energy is the energy an object has because it is moving, and the faster it moves the more it has');
    const typed = await across(page, editor(page));
    expect(typed.width).toBeCloseTo(0.5, 2);
    expect(typed.height).toBeGreaterThan(oneLine * 2.5);

    await page.keyboard.press('Escape');
    await expect(editor(page)).toHaveCount(0);
    const saved = await across(page, boxes(page));
    expect(saved.left).toBeCloseTo(typed.left, 3);
    expect(saved.width).toBeCloseTo(typed.width, 3);
    expect(saved.height).toBeCloseTo(typed.height, 0);
    // It wraps at a width of its own: half of a page 612 points across.
    await expect(arrange(page).getByLabel('Fit width to text')).not.toBeChecked();
    await expect(arrange(page).getByLabel('W', { exact: true })).toHaveValue('306');
  });

  test('a click too near the right edge for that gives a box that stops at the edge', async ({ page }) => {
    await clickAcross(page, 0.8, 150);
    await page.keyboard.type('Kinetic energy is the energy of motion');
    const typed = await across(page, editor(page));
    expect(typed.left).toBeCloseTo(0.8, 2);
    expect(typed.right).toBeCloseTo(1, 2);

    await page.keyboard.press('Escape');
    const saved = await across(page, boxes(page));
    expect(saved.right).toBeCloseTo(1, 2);
    expect(saved.height).toBeCloseTo(typed.height, 0);
  });

  test('it is half of whatever page it is on', async ({ page }) => {
    await page.getByRole('button', { name: 'New landscape page' }).click();
    await expect(counter(page)).toHaveText('2 / 2');
    await clickAcross(page, 0.2, 150);
    expect((await across(page, editor(page))).width).toBeCloseTo(0.5, 2);
    await page.keyboard.type('Wide');
    await page.keyboard.press('Escape');
    // A landscape Letter page is 792 points across.
    await expect(arrange(page).getByLabel('W', { exact: true })).toHaveValue('396');
  });

  test('it is the share of its page this Mac’s settings give it, typed in and saved alike', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('openpresent.settings', JSON.stringify({ 'text.newBoxWidth': 0.75 })));
    await page.reload();
    await clickAcross(page, 0.1, 150);
    expect((await across(page, editor(page))).width).toBeCloseTo(0.75, 2);
    await page.keyboard.type('Wide');
    await page.keyboard.press('Escape');
    // Three quarters of a page 612 points across.
    await expect(arrange(page).getByLabel('W', { exact: true })).toHaveValue('459');
  });

  test('a click in the empty part of a box that is there starts another box, beside the first', async ({ page }) => {
    await clickAcross(page, 0.2, 150);
    await page.keyboard.type('Kinetic');
    await page.keyboard.press('Escape');
    // Well to the right of the word, and still inside its box, which is half the page wide.
    await clickAcross(page, 0.6, 150);
    await expect(editor(page)).toHaveText('');
    await page.keyboard.type('Potential');
    await page.keyboard.press('Escape');
    await expect(boxes(page)).toHaveCount(2);
    await expect(box(page, 'Kinetic')).toHaveText('Kinetic');
  });

  test('ticking Fit Width to Text makes it hug its words, and unticking leaves it that wide', async ({ page }) => {
    await clickAcross(page, 0.2, 150);
    await page.keyboard.type('Kinetic');
    await page.keyboard.press('Escape');
    const points = (await sheet(page).boundingBox())!.width / 612;

    await arrange(page).getByLabel('Fit width to text').check();
    const hugging = await placeOf(page, boxes(page));
    expect(hugging.width / points).toBeLessThan(100);
    // The width shown is the width it is drawn at, and not the half a page it had.
    const shown = Number(await arrange(page).getByLabel('W', { exact: true }).inputValue());
    expect(Math.abs(shown - hugging.width / points)).toBeLessThan(0.1);

    await arrange(page).getByLabel('Fit width to text').uncheck();
    expect((await placeOf(page, boxes(page))).width).toBeCloseTo(hugging.width, 0);
    await expect(arrange(page).getByLabel('W', { exact: true })).toHaveValue(String(shown));
  });
});

test.describe('a short label that has just been typed, and is still selected', () => {
  const shown = async (page: Page, field: 'X' | 'W'): Promise<number> => Number(await arrange(page).getByLabel(field, { exact: true }).inputValue());
  /** Presses at a place on screen, drags by an amount in screen pixels and lets go. */
  const dragFrom = async (page: Page, x: number, y: number, by: [number, number]): Promise<void> => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + by[0] / 2, y + by[1] / 2, { steps: 3 });
    await page.mouse.move(x + by[0], y + by[1], { steps: 3 });
    await page.mouse.up();
  };
  /** Types one letter with the Text tool and goes back to Select, with its box selected and a handle at each side of it. */
  const typeALetter = async (page: Page): Promise<void> => {
    await page.keyboard.press('t');
    await clickPage(page, 200, 150);
    await page.keyboard.type('A');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(boxes(page)).toContainClass('is-selected');
    await expect(page.locator('[data-handle="left"]')).toHaveCount(1);
  };

  test('is dragged by its letter, though the handle at that side of its box lies over the letter', async ({ page }) => {
    await typeALetter(page);
    const [x, width] = [await shown(page, 'X'), await shown(page, 'W')];
    const box = (await boxes(page).boundingBox())!;
    const handle = (await page.locator('[data-handle="left"]').boundingBox())!;
    // Four pixels in from the left edge is on the letter, and inside the handle's hold.
    expect(handle.x + handle.width).toBeGreaterThan(box.x + 4);
    await dragFrom(page, box.x + 4, box.y + box.height / 2, [60, 40]);
    // Moved, and not made narrower.
    expect(await shown(page, 'W')).toBe(width);
    expect(await shown(page, 'X')).toBeGreaterThan(x + 40);
  });

  test('is dragged by its letter when it is set to the right, where the other handle is', async ({ page }) => {
    await typeALetter(page);
    await textControls(page).getByRole('button', { name: 'Align right', exact: true }).click();
    const [x, width] = [await shown(page, 'X'), await shown(page, 'W')];
    const box = (await boxes(page).boundingBox())!;
    await dragFrom(page, box.x + box.width - 4, box.y + box.height / 2, [-60, 40]);
    expect(await shown(page, 'W')).toBe(width);
    expect(await shown(page, 'X')).toBeLessThan(x - 40);
  });

  test('is still resized by its handles, from the part of each that is clear of the letter', async ({ page }) => {
    await typeALetter(page);
    const [x, width] = [await shown(page, 'X'), await shown(page, 'W')];
    const box = (await boxes(page).boundingBox())!;
    // Just outside the left edge: the handle's own, where no words are.
    await dragFrom(page, box.x - 4, box.y + box.height / 2, [40, 0]);
    expect(await shown(page, 'X')).toBeGreaterThan(x + 20);
    expect(await shown(page, 'W')).toBeLessThan(width - 20);
    // And the handle at the far side, which is nowhere near the letter, by its middle.
    const narrower = await shown(page, 'W');
    const right = (await page.locator('[data-handle="right"]').boundingBox())!;
    await dragFrom(page, right.x + right.width / 2, right.y + right.height / 2, [-50, 0]);
    expect(await shown(page, 'W')).toBeLessThan(narrower - 30);
  });

  test('is typed in by a double-click on its letter', async ({ page }) => {
    await typeALetter(page);
    const box = (await boxes(page).boundingBox())!;
    await page.mouse.dblclick(box.x + 4, box.y + box.height / 2);
    await expect(editor(page)).toHaveText('A');
  });
});

test.describe('the Select tool', () => {
  test.beforeEach(async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    await addText(page, 200, 300, 'Potential energy');
    await expectTool(page, 'Select');
  });

  test('a click selects a box, and a click on the empty page or Esc clears the selection', async ({ page }) => {
    const [kinetic, potential] = [box(page, 'Kinetic'), box(page, 'Potential')];
    await expect(potential).toContainClass('is-selected');

    await wordsOf(kinetic).click();
    await expect(kinetic).toContainClass('is-selected');
    await expect(potential).not.toContainClass('is-selected');

    await clickPage(page, 500, 500);
    await expect(page.locator('.is-selected')).toHaveCount(0);

    await wordsOf(kinetic).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.is-selected')).toHaveCount(0);
  });

  test('a drag moves the box, as one step that can be undone and redone', async ({ page }) => {
    const kinetic = box(page, 'Kinetic');
    const before = await placeOf(page, kinetic);
    const start = (await kinetic.boundingBox())!;

    await page.mouse.move(start.x + 10, start.y + 10);
    await page.mouse.down();
    await page.mouse.move(start.x + 70, start.y + 50, { steps: 4 });
    await page.mouse.move(start.x + 130, start.y + 90, { steps: 4 });
    await page.mouse.up();

    const after = await placeOf(page, kinetic);
    expect(after.x - before.x).toBeCloseTo(120, 0);
    expect(after.y - before.y).toBeCloseTo(80, 0);
    await expect(kinetic).toContainClass('is-selected');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Move/);

    await page.keyboard.press('Meta+z');
    const undone = await placeOf(page, kinetic);
    expect(undone.x).toBeCloseTo(before.x, 0);
    expect(undone.y).toBeCloseTo(before.y, 0);

    await page.keyboard.press('Shift+Meta+z');
    const redone = await placeOf(page, kinetic);
    expect(redone.x).toBeCloseTo(after.x, 0);
    expect(redone.y).toBeCloseTo(after.y, 0);
  });

  test('a click that does not move is not a move', async ({ page }) => {
    await wordsOf(box(page, 'Kinetic')).click();
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Add Text/);
  });

  test('a box can be dragged past the edge of the page', async ({ page }) => {
    const kinetic = box(page, 'Kinetic');
    const start = (await kinetic.boundingBox())!;
    const before = await placeOf(page, kinetic);

    // With Command held, so that it is pulled into line with nothing on the way.
    await page.keyboard.down('Meta');
    await page.mouse.move(start.x + 10, start.y + 10);
    await page.mouse.down();
    await page.mouse.move(start.x - 400, start.y - 400, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.up('Meta');

    const after = await placeOf(page, kinetic);
    expect(after.x).toBeCloseTo(before.x - 410, 0);
    expect(after.y).toBeCloseTo(before.y - 410, 0);
    expect(after.x).toBeLessThan(0);
    expect(after.y).toBeLessThan(0);
  });

  test('Delete removes the selected box, and undo brings it back', async ({ page }) => {
    await wordsOf(box(page, 'Kinetic')).click();
    await page.keyboard.press('Delete');
    await expect(boxes(page)).toHaveCount(1);
    await expect(boxes(page)).toHaveText('Potential energy');

    await page.keyboard.press('Meta+z');
    await expect(boxes(page)).toHaveCount(2);
    await expect(box(page, 'Kinetic energy')).toHaveCount(1);

    await wordsOf(box(page, 'Potential')).click();
    await page.keyboard.press('Backspace');
    await expect(boxes(page)).toHaveCount(1);
    await expect(boxes(page)).toHaveText('Kinetic energy');
  });

  test('Delete with nothing selected does nothing', async ({ page }) => {
    await clickPage(page, 500, 500);
    await page.keyboard.press('Delete');
    await expect(boxes(page)).toHaveCount(2);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Add Text/);
  });

  test('a double-click edits a text box', async ({ page }) => {
    const kinetic = box(page, 'Kinetic');
    const before = await placeOf(page, kinetic);
    await wordsOf(kinetic).dblclick();

    await expect(editor(page)).toBeFocused();
    await expect(editor(page)).toHaveText('Kinetic energy');
    const editing = await placeOf(page, editor(page));
    expect(editing.x).toBeCloseTo(before.x, 0);
    expect(editing.y).toBeCloseTo(before.y, 0);
    // The saved box steps aside, so the text is not seen twice.
    await expect(kinetic).toBeHidden();

    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Thermal energy');
    await page.keyboard.press('Escape');

    await expect(boxes(page)).toHaveCount(2);
    await expect(box(page, 'Thermal energy')).toHaveCount(1);
    await expect(box(page, 'Kinetic')).toHaveCount(0);
    await expectTool(page, 'Select');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Edit Text/);

    await page.keyboard.press('Meta+z');
    await expect(box(page, 'Kinetic energy')).toHaveCount(1);
    await expect(box(page, 'Thermal')).toHaveCount(0);
  });

  test('a click outside a box opened by a double-click finishes it, and does nothing else', async ({ page }) => {
    await wordsOf(box(page, 'Kinetic')).dblclick();
    await expect(editor(page)).toBeFocused();
    await wordsOf(box(page, 'Potential')).click();
    await expect(editor(page)).toHaveCount(0);
    await expectTool(page, 'Select');
    await expect(box(page, 'Kinetic')).toContainClass('is-selected');
    await expect(box(page, 'Potential')).not.toContainClass('is-selected');
  });

  test('opening a box and closing it unchanged is not an edit', async ({ page }) => {
    await wordsOf(box(page, 'Kinetic')).dblclick();
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Add Text/);
  });

  test('a box emptied while editing is removed, and undo brings it back', async ({ page }) => {
    await wordsOf(box(page, 'Kinetic')).dblclick();
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');

    await expect(boxes(page)).toHaveCount(1);
    await expect(boxes(page)).toHaveText('Potential energy');

    await undoButton(page).click();
    await expect(boxes(page)).toHaveCount(2);
    await expect(box(page, 'Kinetic energy')).toHaveCount(1);
  });
});

test.describe('undo and redo', () => {
  test('the buttons are off until there is something to undo or redo', async ({ page }) => {
    await expect(undoButton(page)).toBeDisabled();
    await expect(redoButton(page)).toBeDisabled();

    await addText(page, 200, 150, 'Kinetic energy');
    await expect(undoButton(page)).toBeEnabled();
    await expect(redoButton(page)).toBeDisabled();

    await undoButton(page).click();
    await expect(boxes(page)).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
    await expect(redoButton(page)).toHaveAttribute('title', /Redo Add Text/);

    await redoButton(page).click();
    await expect(boxes(page)).toHaveText('Kinetic energy');
  });

  test('Cmd+Z and Shift+Cmd+Z step through adding two boxes', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    await addText(page, 200, 300, 'Potential energy');

    await page.keyboard.press('Meta+z');
    await expect(boxes(page)).toHaveCount(1);
    await page.keyboard.press('Meta+z');
    await expect(boxes(page)).toHaveCount(0);
    await page.keyboard.press('Meta+z');
    await expect(boxes(page)).toHaveCount(0);

    await page.keyboard.press('Shift+Meta+z');
    await expect(boxes(page)).toHaveText('Kinetic energy');
    await page.keyboard.press('Shift+Meta+z');
    await expect(boxes(page)).toHaveCount(2);
  });

  test('while a box is being typed in, Cmd+Z leaves the rest of the lesson alone', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    await page.keyboard.press('t');
    await clickPage(page, 200, 300);
    await page.keyboard.type('Potential');

    await page.keyboard.press('Meta+z');

    await expect(editor(page)).toHaveCount(1);
    await expect(boxes(page)).toHaveCount(1);
    await expect(boxes(page)).toHaveText('Kinetic energy');
  });
});

test.describe('the text controls', () => {
  test('show for the Text tool, or for a selected text box, and not otherwise', async ({ page }) => {
    await expect(textControls(page)).toHaveCount(0);

    await page.keyboard.press('t');
    await expect(textControls(page)).toBeVisible();

    await page.keyboard.press('v');
    await expect(textControls(page)).toHaveCount(0);

    await addText(page, 200, 150, 'Kinetic energy');
    await expect(textControls(page)).toBeVisible();

    await clickPage(page, 500, 500);
    await expect(textControls(page)).toHaveCount(0);
  });

  test('formatting chosen before typing goes into the new box', async ({ page }) => {
    await toolButton(page, 'Text').click();
    await page.getByLabel('Size', { exact: true }).fill('36');
    await page.getByLabel('Size', { exact: true }).press('Enter');
    await page.getByRole('button', { name: 'Bold', exact: true }).click();
    await page.getByRole('button', { name: 'Red', exact: true }).click();

    await clickPage(page, 150, 150);
    await page.keyboard.type('Heat');
    // Stage 8a: in the box being typed in, bold is on the letters, each of which can be made plain, and not on the box.
    expect(await lookOf(editor(page))).toMatchObject({ fontSize: '36px' });
    expect(await lookOf(editor(page).locator('.op-run'))).toMatchObject({ fontSize: '36px', fontWeight: '700' });
    await expect(editor(page).locator('.op-run')).toHaveText('Heat');
    await page.keyboard.press('Escape');

    expect(await lookOf(boxes(page))).toEqual({
      fontSize: '36px',
      fontWeight: '700',
      fontStyle: 'normal',
      textAlign: 'left',
      color: 'rgb(192, 57, 43)',
    });
  });

  // Stage 8a: Italic pressed in an open box with nothing selected is for what is typed next, and no longer for
  // the whole box. Color is still the whole box's.
  test('formatting changed while typing applies from there on, or to the box, and leaves the caret in it', async ({ page }) => {
    await page.keyboard.press('t');
    await clickPage(page, 150, 150);
    await page.keyboard.type('Heat');

    await page.getByRole('button', { name: 'Italic', exact: true }).click();
    await page.getByRole('button', { name: 'Blue', exact: true }).click();

    await expect(editor(page)).toBeFocused();
    await expect(page.getByRole('button', { name: 'Italic', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.type(' rises');
    await page.keyboard.press('Escape');

    await expect(boxes(page)).toHaveText('Heat rises');
    // Stage 8c: a color picked in a box being typed in is for words, as italic is, and with only a caret for what is typed next. The box keeps its own.
    expect(await lookOf(boxes(page))).toMatchObject({ fontStyle: 'normal', color: 'rgb(28, 37, 48)' });
    await expect(boxes(page).locator('.op-run')).toHaveText(' rises');
    expect(await lookOf(boxes(page).locator('.op-run'))).toMatchObject({ fontStyle: 'italic', color: 'rgb(11, 110, 143)' });
    // Typing and formatting a new box is one step.
    await undoButton(page).click();
    await expect(boxes(page)).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('formatting a selected box changes that box only, and can be undone', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    await addText(page, 200, 300, 'Potential energy');
    const [kinetic, potential] = [box(page, 'Kinetic'), box(page, 'Potential')];

    await wordsOf(kinetic).click();
    await page.getByRole('button', { name: 'Green', exact: true }).click();
    await page.getByRole('button', { name: 'Align center', exact: true }).click();
    await page.getByLabel('Size', { exact: true }).fill('30');
    await page.getByLabel('Size', { exact: true }).press('Enter');

    expect(await lookOf(kinetic)).toMatchObject({
      color: 'rgb(30, 123, 52)',
      textAlign: 'center',
      fontSize: '30px',
    });
    expect(await lookOf(potential)).toMatchObject({
      color: 'rgb(28, 37, 48)',
      textAlign: 'left',
      fontSize: '18px',
    });

    await undoButton(page).click();
    await undoButton(page).click();
    await undoButton(page).click();
    expect(await lookOf(kinetic)).toMatchObject({
      color: 'rgb(28, 37, 48)',
      textAlign: 'left',
      fontSize: '18px',
    });
  });

  test('picking the Text tool again leaves the last box alone when the formatting is changed', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    await expect(boxes(page)).toContainClass('is-selected');

    await page.keyboard.press('t');
    await expect(page.locator('.is-selected')).toHaveCount(0);
    await page.getByRole('button', { name: 'Bold', exact: true }).click();
    await page.getByRole('button', { name: 'Red', exact: true }).click();

    expect(await lookOf(boxes(page))).toMatchObject({ fontWeight: '400', color: 'rgb(28, 37, 48)' });
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Add Text/);
  });

  test('show the formatting of the box that is selected', async ({ page }) => {
    await toolButton(page, 'Text').click();
    await page.getByRole('button', { name: 'Bold', exact: true }).click();
    await clickPage(page, 200, 150);
    await page.keyboard.type('Bold one');
    await page.keyboard.press('Escape');

    await toolButton(page, 'Text').click();
    await page.getByRole('button', { name: 'Bold', exact: true }).click();
    await clickPage(page, 200, 300);
    await page.keyboard.type('Plain one');
    await page.keyboard.press('Escape');

    await wordsOf(box(page, 'Bold one')).click();
    await expect(page.getByRole('button', { name: 'Bold', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await wordsOf(box(page, 'Plain one')).click();
    await expect(page.getByRole('button', { name: 'Bold', exact: true })).toHaveAttribute('aria-pressed', 'false');
  });

  test('Enter in the size field applies the size and gives the keys back to the page', async ({ page }) => {
    await page.getByRole('button', { name: 'New portrait page' }).click();
    await expect(counter(page)).toHaveText('2 / 2');
    await page.keyboard.press('t');
    const size = page.getByLabel('Size', { exact: true });

    await size.fill('24');
    // While the field has the keyboard, the arrow keys belong to it.
    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('2 / 2');

    await size.press('Enter');
    await expect(size).not.toBeFocused();
    await expect(size).toHaveValue('24');
    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 2');
    await page.keyboard.press('v');
    await expectTool(page, 'Select');
  });

  test('the size stays between 4 and 400, and nonsense is ignored', async ({ page }) => {
    await page.keyboard.press('t');
    const size = page.getByLabel('Size', { exact: true });

    await size.fill('9999');
    await size.press('Enter');
    await expect(size).toHaveValue('400');

    await size.fill('1');
    await size.press('Enter');
    await expect(size).toHaveValue('4');

    await size.fill('');
    await size.press('Enter');
    await expect(size).toHaveValue('4');
  });
});

test.describe('text and pages', () => {
  test('text stays on the page it was typed on', async ({ page }) => {
    await addText(page, 200, 150, 'Page one');

    await page.getByRole('button', { name: 'New landscape page' }).click();
    await expect(counter(page)).toHaveText('2 / 2');
    await expect(boxes(page)).toHaveCount(0);
    await addText(page, 200, 150, 'Page two');

    // The new box is selected, so the arrows would nudge it. Page Up and Page Down turn the page whatever is selected.
    await page.keyboard.press('PageUp');
    await expect(boxes(page)).toHaveText('Page one');
    await page.keyboard.press('PageDown');
    await expect(boxes(page)).toHaveText('Page two');
  });

  test('turning the page saves the box being typed in, on its own page', async ({ page }) => {
    await page.getByRole('button', { name: 'New portrait page' }).click();
    await page.keyboard.press('t');
    await clickPage(page, 200, 150);
    await page.keyboard.type('On page two');

    await page.getByRole('button', { name: 'Previous page' }).click();

    await expect(counter(page)).toHaveText('1 / 2');
    await expect(editor(page)).toHaveCount(0);
    await expect(boxes(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(boxes(page)).toHaveText('On page two');
  });

  test('text keeps its place on the page when the window changes size', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    const sheetBefore = (await sheet(page).boundingBox())!;
    const before = await placeOf(page, boxes(page));

    await page.setViewportSize({ width: 1700, height: 950 });
    await expect.poll(async () => (await sheet(page).boundingBox())!.width).toBeGreaterThan(sheetBefore.width + 100);

    const sheetAfter = (await sheet(page).boundingBox())!;
    const after = await placeOf(page, boxes(page));
    const grew = sheetAfter.width / sheetBefore.width;
    expect(after.x / before.x).toBeCloseTo(grew, 1);
    expect(after.y / before.y).toBeCloseTo(grew, 1);
    expect(after.width / before.width).toBeCloseTo(grew, 1);
  });

  test('text goes on top of a PDF page', async ({ page }) => {
    await page.locator('input[type="file"][aria-label="PDF to start a new lesson from"]').setInputFiles({
      name: 'Notes.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(buildPdf([{ width: 612, height: 792 }])),
    });
    await expect(page.locator('canvas.op-background')).toBeVisible();

    await addText(page, 200, 150, 'Kinetic energy');

    await expect(boxes(page)).toHaveText('Kinetic energy');
    // At the middle of its words, which is where a text box takes a press.
    const onTop = await wordsOf(boxes(page)).evaluate((element) => {
      const box = element.getBoundingClientRect();
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return top === element;
    });
    expect(onTop).toBe(true);
  });
});
