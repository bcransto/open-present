import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { Lesson, TextObject } from '../../src/format';
import { fakeDisk, readDiskFile } from './helpers/disk';
import { counter, expectTool, openLessonFile, prep, selectRows, sheet, teach, undoButton } from './helpers/page';

/**
 * The arrow keys. While a text box is being typed in, they move the caret.
 * While preparing with something selected, they nudge it: a point at a time,
 * or ten with Shift. A held arrow is one move: shown moving while it is held,
 * and saved once, as one step, when it is let go. With nothing selected, and
 * always while teaching, they turn pages.
 */

/**
 * Three pages. On the first, near its top: a box `o1`, a text box `o2` that
 * hugs its words, a locked box `o3`, and another box `o4`.
 */
function arrowLesson(): Lesson {
  const look = { fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Arrows',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 100, y: 100, width: 120, height: 50, ...look, label: 'Box' },
          { id: 'o2', type: 'text', layer: 'middle', z: 1, x: 300, y: 110, width: 100, autoWidth: true, text: 'Free words', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' },
          { id: 'o3', type: 'shape', layer: 'middle', z: 2, shape: 'rect', x: 100, y: 250, width: 120, height: 50, ...look, label: 'Locked', locked: true },
          { id: 'o4', type: 'shape', layer: 'middle', z: 3, shape: 'rect', x: 300, y: 250, width: 120, height: 50, ...look, label: 'Other' },
        ],
      },
      { id: 'p2', size: [612, 792], background: null, objects: [] },
      { id: 'p3', size: [612, 792], background: null, objects: [] },
    ],
  };
}

/** A point on screen, from a place on the page in points. */
async function onScreen(page: Page, x: number, y: number): Promise<[number, number]> {
  const box = (await sheet(page).boundingBox())!;
  const scale = box.width / 612;
  return [box.x + x * scale, box.y + y * scale];
}

async function clickAt(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.click(...(await onScreen(page, x, y)));
}

const element = (page: Page, id: string): Locator => page.locator(`[data-object-id="${id}"]`);

/**
 * Where an object is drawn from the lesson, in whole points: the place the
 * lesson says it is. A nudge moves by whole points, but a drag is made in
 * screen pixels and can come out a hair from one.
 */
const placeOf = (page: Page, id: string): Promise<number[]> =>
  element(page, id).evaluate((drawn: HTMLElement) => [Math.round(parseFloat(drawn.style.left)), Math.round(parseFloat(drawn.style.top))]);

/** How far an object is shown moved on top of that, as a move under way is: `''` for not at all. */
const shownMovedBy = (page: Page, id: string): Promise<string> => element(page, id).evaluate((drawn: HTMLElement) => drawn.style.translate);

/** Requires an object to be in the lesson at a place, and shown there: not moved on top of it. */
async function expectAt(page: Page, id: string, place: [number, number]): Promise<void> {
  await expect.poll(() => placeOf(page, id), id).toEqual(place);
  expect(await shownMovedBy(page, id), `${id} is shown where the lesson says`).toBe('');
}

/** The ids of the objects drawn as selected. */
const selected = (page: Page): Promise<string[]> =>
  page.locator('.op-object.is-selected').evaluateAll((elements) => elements.map((each) => (each as HTMLElement).dataset.objectId!).sort());

/**
 * Holds a key down while it repeats this many times, and does not let it go.
 * For a key that is already held down, every one of these is a repeat.
 */
async function hold(page: Page, key: string, repeats: number): Promise<void> {
  for (let press = 0; press <= repeats; press++) await page.keyboard.down(key);
}

const ignoreLocks = (page: Page): Locator => page.getByRole('button', { name: 'Ignore Locks', exact: true });

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Arrows', writeLessonFile({ lesson: arrowLesson(), assets: new Map() }));
  await expect(page.locator('.op-object')).toHaveCount(4);
  await expect(counter(page)).toHaveText('1 / 3');
});

test.describe('while preparing, with something selected', () => {
  test.beforeEach(async ({ page }) => {
    await clickAt(page, 160, 125);
    await expect.poll(() => selected(page)).toEqual(['o1']);
  });

  test('an arrow moves it a point, and with Shift ten, each press one step', async ({ page }) => {
    await page.keyboard.press('ArrowRight');
    await expectAt(page, 'o1', [101, 100]);
    await page.keyboard.press('ArrowDown');
    await expectAt(page, 'o1', [101, 101]);
    await page.keyboard.press('Shift+ArrowLeft');
    await expectAt(page, 'o1', [91, 101]);
    await page.keyboard.press('Shift+ArrowUp');
    await expectAt(page, 'o1', [91, 91]);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Move/);
    // The page did not turn, and it is still selected.
    await expect(counter(page)).toHaveText('1 / 3');
    await expect.poll(() => selected(page)).toEqual(['o1']);

    await page.keyboard.press('Meta+z');
    await expectAt(page, 'o1', [91, 101]);
    await page.keyboard.press('Meta+z');
    await page.keyboard.press('Meta+z');
    await page.keyboard.press('Meta+z');
    await expectAt(page, 'o1', [100, 100]);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('a held arrow is shown moving, and saved once when it is let go, where the repeats add up to', async ({ page }) => {
    await page.keyboard.down('Shift');
    await hold(page, 'ArrowRight', 4);
    // Shown moved, and not yet in the lesson.
    await expect.poll(() => shownMovedBy(page, 'o1')).toBe('50px');
    expect(await placeOf(page, 'o1')).toEqual([100, 100]);
    await expect(undoButton(page)).toBeDisabled();

    // Shift let go while the arrow is still held: the same move goes on, a point at a time.
    await page.keyboard.up('Shift');
    await hold(page, 'ArrowRight', 2);
    await expect.poll(() => shownMovedBy(page, 'o1')).toBe('53px');

    await page.keyboard.up('ArrowRight');
    await expectAt(page, 'o1', [153, 100]);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Move/);

    // One step.
    await page.keyboard.press('Meta+z');
    await expectAt(page, 'o1', [100, 100]);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('presses one after another are a step each', async ({ page }) => {
    for (let press = 0; press < 3; press++) await page.keyboard.press('ArrowDown');
    await expectAt(page, 'o1', [100, 103]);
    await page.keyboard.press('Meta+z');
    await expectAt(page, 'o1', [100, 102]);
    await page.keyboard.press('Meta+z');
    await expectAt(page, 'o1', [100, 101]);
  });

  test('a nudge takes it off the page, and stops when it is a page’s width clear of it', async ({ page }) => {
    // As in a drag. It is 120 wide and the page 612: its right edge is a page's width off the left when it has gone 832.
    await page.keyboard.down('Shift');
    await hold(page, 'ArrowLeft', 90);
    await expect.poll(() => shownMovedBy(page, 'o1')).toBe('-832px');
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.up('Shift');
    await expectAt(page, 'o1', [-732, 100]);

    // And no further right than where its left edge is a page's width off the right.
    await page.keyboard.down('Shift');
    await hold(page, 'ArrowRight', 200);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('Shift');
    await expectAt(page, 'o1', [1224, 100]);
  });

  test('several selected objects move together, as one step', async ({ page }) => {
    await page.keyboard.press('Meta+a');
    await expect.poll(() => selected(page)).toEqual(['o1', 'o2', 'o4']);
    await page.keyboard.press('Shift+ArrowDown');
    await expectAt(page, 'o1', [100, 110]);
    await expectAt(page, 'o2', [300, 120]);
    await expectAt(page, 'o4', [300, 260]);
    await expectAt(page, 'o3', [100, 250]);

    await page.keyboard.press('Meta+z');
    await expectAt(page, 'o1', [100, 100]);
    await expectAt(page, 'o2', [300, 110]);
    await expectAt(page, 'o4', [300, 250]);
  });

  test('several objects stop together a page clear of the page, keeping their places among themselves', async ({ page }) => {
    await page.keyboard.press('Meta+a');
    await page.keyboard.down('Shift');
    await hold(page, 'ArrowLeft', 90);
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.up('Shift');
    // The box that ends furthest left is a page's width clear first, and the others stop with it.
    await expectAt(page, 'o1', [-732, 100]);
    await expectAt(page, 'o2', [-532, 110]);
    await expectAt(page, 'o4', [-532, 250]);
  });
});

test.describe('locked objects', () => {
  test('are passed over by a nudge, unless locks are ignored', async ({ page }) => {
    await selectRows(page, 'Locked', 'Box');
    await expect.poll(() => selected(page)).toEqual(['o1', 'o3']);
    await page.keyboard.press('ArrowRight');
    await expectAt(page, 'o1', [101, 100]);
    await expectAt(page, 'o3', [100, 250]);

    await ignoreLocks(page).click();
    await expect.poll(() => selected(page)).toEqual(['o1', 'o3']);
    await page.keyboard.press('ArrowRight');
    await expectAt(page, 'o1', [102, 100]);
    await expectAt(page, 'o3', [101, 250]);
  });

  test('alone, are neither nudged nor a reason to turn the page', async ({ page }) => {
    await selectRows(page, 'Locked');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await expectAt(page, 'o3', [100, 250]);
    await expect(counter(page)).toHaveText('1 / 3');
    await expect(undoButton(page)).toBeDisabled();
  });
});

test.describe('a held arrow cut short', () => {
  // Whatever ends it, what was shown is saved, as one step, and nothing is left shown where the lesson does not say.
  test.beforeEach(async ({ page }) => {
    await clickAt(page, 160, 125);
    await expect.poll(() => selected(page)).toEqual(['o1']);
    await hold(page, 'ArrowDown', 4);
    await expect.poll(() => shownMovedBy(page, 'o1')).toBe('0px 5px');
  });

  test('by another key, which then does what it does', async ({ page }) => {
    await page.keyboard.press('b');
    await expectTool(page, 'Pen');
    await expectAt(page, 'o1', [100, 105]);
    await page.keyboard.up('ArrowDown');
    await expectAt(page, 'o1', [100, 105]);
    await page.keyboard.press('Meta+z');
    await expectAt(page, 'o1', [100, 100]);
  });

  test('by Page Down, which saves it on its own page and then turns', async ({ page }) => {
    await page.keyboard.press('PageDown');
    await expect(counter(page)).toHaveText('2 / 3');
    await page.keyboard.up('ArrowDown');
    await page.keyboard.press('PageUp');
    await expect(counter(page)).toHaveText('1 / 3');
    await expectAt(page, 'o1', [100, 105]);
  });

  test('by undo, which then takes back the move', async ({ page }) => {
    await page.keyboard.press('Meta+z');
    await expectAt(page, 'o1', [100, 100]);
    await page.keyboard.up('ArrowDown');
    await page.keyboard.press('Shift+Meta+z');
    await expectAt(page, 'o1', [100, 105]);
  });

  test('by Esc, which then lets go of the selection', async ({ page }) => {
    await page.keyboard.press('Escape');
    await expect.poll(() => selected(page)).toEqual([]);
    await expectAt(page, 'o1', [100, 105]);
    await page.keyboard.up('ArrowDown');
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Move/);
  });

  test('by a click on the page, which then does what a click does', async ({ page }) => {
    await clickAt(page, 360, 275);
    await expect.poll(() => selected(page)).toEqual(['o4']);
    await expectAt(page, 'o1', [100, 105]);
    await page.keyboard.up('ArrowDown');
    await expectAt(page, 'o1', [100, 105]);
  });

  test('by a drag on the page, which moves it on from where it was nudged to', async ({ page }) => {
    const [x, y] = await onScreen(page, 160, 130);
    const [toX, toY] = await onScreen(page, 200, 130);
    await page.mouse.move(x, y);
    await page.mouse.down();
    // Repeats while the pointer is at work do nothing: it has the objects.
    await hold(page, 'ArrowDown', 3);
    // Command held leaves the drag exactly as far as the pointer goes, pulled into line with nothing.
    await page.keyboard.down('Meta');
    await page.mouse.move(toX, toY, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('ArrowDown');
    await page.keyboard.up('Meta');
    await expectAt(page, 'o1', [140, 105]);
    await page.keyboard.press('Meta+z');
    await expectAt(page, 'o1', [100, 105]);
  });

  test('by going to Teach', async ({ page }) => {
    await teach(page);
    await page.keyboard.up('ArrowDown');
    await prep(page);
    await expectAt(page, 'o1', [100, 105]);
    await expect(undoButton(page)).toHaveAttribute('title', /^Undo Move/);
  });

  test('by the window losing focus', async ({ page }) => {
    await page.evaluate(() => window.dispatchEvent(new FocusEvent('blur')));
    await expectAt(page, 'o1', [100, 105]);
    // The arrow is let go somewhere else, and nothing more happens.
    await page.keyboard.up('ArrowDown');
    await expectAt(page, 'o1', [100, 105]);
    await page.keyboard.press('Meta+z');
    await expectAt(page, 'o1', [100, 100]);
  });
});

test.describe('turning pages', () => {
  test('while preparing with nothing selected, Left and Up go back and Right and Down go on, one page a press', async ({ page }) => {
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 3');
    await page.keyboard.press('ArrowDown');
    await expect(counter(page)).toHaveText('3 / 3');
    await page.keyboard.press('ArrowUp');
    await expect(counter(page)).toHaveText('2 / 3');
    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 3');

    // Held, an arrow turns one page, not one for each repeat.
    await hold(page, 'ArrowRight', 3);
    await page.keyboard.up('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 3');

    // Shift and an arrow is a larger nudge, and with nothing selected it does nothing.
    await page.keyboard.press('Shift+ArrowRight');
    await expect(counter(page)).toHaveText('2 / 3');
  });

  test('Page Up and Page Down turn pages with something selected', async ({ page }) => {
    await clickAt(page, 160, 125);
    await page.keyboard.press('PageDown');
    await expect(counter(page)).toHaveText('2 / 3');
    await page.keyboard.press('PageUp');
    await expect(counter(page)).toHaveText('1 / 3');
    await expectAt(page, 'o1', [100, 100]);
  });

  test('while teaching, the arrows turn pages, one a press, whatever is on the page', async ({ page }) => {
    await teach(page);
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 3');
    await page.keyboard.press('ArrowDown');
    await expect(counter(page)).toHaveText('3 / 3');
    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('2 / 3');
    await page.keyboard.press('ArrowUp');
    await expect(counter(page)).toHaveText('1 / 3');

    await hold(page, 'ArrowDown', 3);
    await page.keyboard.up('ArrowDown');
    await expect(counter(page)).toHaveText('2 / 3');
    await page.keyboard.press('PageUp');
    await expect(counter(page)).toHaveText('1 / 3');

    // Nothing on the first page was moved.
    await prep(page);
    await expectAt(page, 'o1', [100, 100]);
    await expect(undoButton(page)).toBeDisabled();
  });
});

test.describe('a text box', () => {
  const editor = (page: Page): Locator => page.locator('.op-text-editor');

  test('being typed in keeps the arrows for the caret, held or not', async ({ page }) => {
    await page.keyboard.press('t');
    await clickAt(page, 300, 500);
    await page.keyboard.type('Helo');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.type('l');
    await hold(page, 'ArrowLeft', 2);
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.type('S');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await expect(editor(page)).toHaveText('HSello');
    await expect(editor(page)).toBeFocused();
    await expect(counter(page)).toHaveText('1 / 3');
  });

  test('left with Esc is selected with the Select tool, and the arrows then nudge it', async ({ page }) => {
    await page.locator('.op-text', { hasText: 'Free words' }).dblclick();
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expectAt(page, 'o2', [300, 110]);

    await page.keyboard.press('Escape');
    await expect(editor(page)).toHaveCount(0);
    await expectTool(page, 'Select');
    await expect.poll(() => selected(page)).toEqual(['o2']);
    // Typing in it and leaving it unchanged is not an edit.
    await expect(undoButton(page)).toBeDisabled();

    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowDown');
    await expectAt(page, 'o2', [301, 120]);
    await expect(counter(page)).toHaveText('1 / 3');
  });

  test('that hugs its words is measured again when nudged to where the page’s edge wraps it, and back', async ({ page }) => {
    /** The text box's width as saved, and as drawn, in points. */
    const widths = async (): Promise<{ saved: number; drawn: number }> => {
      await page.keyboard.press('Meta+s');
      await expect(page.locator('header .state')).toHaveCount(0);
      const { lesson } = readLessonFile((await readDiskFile(page, 'Arrows.op'))!);
      const saved = (lesson.pages[0]!.objects.find((object) => object.id === 'o2') as TextObject).width;
      const drawn = await element(page, 'o2').evaluate((box: HTMLElement) => box.getBoundingClientRect().width / (box.parentElement!.getBoundingClientRect().width / 612));
      return { saved, drawn };
    };

    await clickAt(page, 330, 120);
    await expect.poll(() => selected(page)).toEqual(['o2']);
    await page.keyboard.down('Shift');
    await hold(page, 'ArrowRight', 29);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('Shift');
    await expectAt(page, 'o2', [600, 110]);
    // Twelve points from the edge, its words wrap at the narrowest a box that hugs them is allowed: 72 points.
    expect((await widths()).saved).toBe(72);

    await page.keyboard.down('Shift');
    await hold(page, 'ArrowLeft', 29);
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.up('Shift');
    await expectAt(page, 'o2', [300, 110]);
    // Back where it has room, it is as wide as its words again: not 72, and not the 100 the lesson was opened with.
    const { saved, drawn } = await widths();
    expect(saved).toBeGreaterThan(72);
    expect(saved).toBeLessThan(100);
    expect(saved).toBeCloseTo(drawn, 1);
  });
});
