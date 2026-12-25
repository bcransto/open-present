import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { Lesson, LessonObject } from '../../src/format';
import { fakeDisk, readDiskFile } from './helpers/disk';
import { counter, openLessonFile, prep, sheet, teach, undoButton } from './helpers/page';

/**
 * Moving things while teaching. A text box or shape that is not locked can be
 * dragged in Teach. Where it was prepared is kept: the lesson holds how far it
 * was moved in class beside that, saves it, and shows it only while teaching.
 * Reset Page puts everything back for the next class, and clears the class ink.
 */

/**
 * One page, near its top so that all of it is in view while teaching: an atom
 * `o1`, a locked title `o2`, a button `o3` and the answer `o4` it shows, a
 * locked button `o5` and the answer `o6` it shows, and a stroke of class ink.
 * A second page is blank.
 */
function atomLesson(): Lesson {
  const words = { fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  const look = { fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Atoms',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'ellipse', x: 60, y: 60, width: 60, height: 60, ...look, label: 'Atom' },
          { id: 'o2', type: 'shape', layer: 'middle', z: 1, shape: 'rect', x: 300, y: 60, width: 120, height: 40, ...look, label: 'Title', locked: true },
          { id: 'o3', type: 'shape', layer: 'middle', z: 2, shape: 'rect', x: 60, y: 160, width: 100, height: 34, ...look, label: 'Reveal', onTap: { toggle: ['o4'] } },
          { id: 'o4', type: 'text', layer: 'middle', z: 3, x: 200, y: 166, width: 90, autoWidth: true, text: 'The answer', ...words, hidden: true },
          { id: 'o5', type: 'shape', layer: 'middle', z: 4, shape: 'rect', x: 60, y: 220, width: 100, height: 34, ...look, label: 'Hold', onTap: { toggle: ['o6'] }, locked: true },
          { id: 'o6', type: 'text', layer: 'middle', z: 5, x: 200, y: 226, width: 110, autoWidth: true, text: 'Held answer', ...words, hidden: true },
          { id: 'k1', type: 'ink', layer: 'class', z: 0, color: '#c0392b', width: 3, points: [[400, 200, 0.5], [500, 220, 0.5]] },
        ],
      },
      { id: 'p2', size: [612, 792], background: null, objects: [] },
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

/**
 * Presses at one place on the page, drags to another and lets go. Both are in points.
 *
 * @param release `false` leaves the button held down at the end
 */
async function dragOnPage(page: Page, from: [number, number], to: [number, number], release = true): Promise<void> {
  await page.mouse.move(...(await onScreen(page, ...from)));
  await page.mouse.down();
  await page.mouse.move(...(await onScreen(page, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2)), { steps: 3 });
  await page.mouse.move(...(await onScreen(page, ...to)), { steps: 3 });
  if (release) await page.mouse.up();
}

/** Where an object is drawn on the page, in points, as the browser shows it. */
async function drawnAt(page: Page, id: string): Promise<[number, number]> {
  const box = (await sheet(page).boundingBox())!;
  const scale = box.width / 612;
  const drawn = (await page.locator(`[data-object-id="${id}"]`).boundingBox())!;
  return [(drawn.x - box.x) / scale, (drawn.y - box.y) / scale];
}

/**
 * Requires an object to be drawn at a place on the page, to within a point.
 * A drag is made in screen pixels, so it can come out a little off a whole
 * number of points.
 */
async function expectAt(page: Page, id: string, place: [number, number]): Promise<void> {
  await expect
    .poll(async () => {
      const [x, y] = await drawnAt(page, id);
      return Math.abs(x - place[0]) <= 1 && Math.abs(y - place[1]) <= 1;
    }, `${id} drawn at ${place}`)
    .toBe(true);
}

/** The element drawn for an object carries no drag still being shown. */
async function expectNoDragShown(page: Page, id: string): Promise<void> {
  await expect(page.locator(`[data-object-id="${id}"]`)).toHaveJSProperty('style.translate', '');
}

const answer = (page: Page, words: string): Locator => page.locator('.op-text').filter({ hasText: words });
const classInk = (page: Page): Locator => page.locator('.op-class-ink path');
const resetInTheStrip = (page: Page): Locator => page.locator('.strip').getByRole('button', { name: 'Reset page for the next class', exact: true });
const RESET_IN_THE_MENU = 'Reset Page for the Next Class';

/** Opens the Page menu, and gives back one of its items. */
async function menuItem(page: Page, name: string): Promise<Locator> {
  await page.getByRole('button', { name: 'Page', exact: true }).click();
  return page.getByRole('menu', { name: 'Page' }).getByRole('menuitem', { name, exact: true });
}

/** The lesson as saved to its file now. */
async function saved(page: Page, name = 'Atoms'): Promise<Lesson> {
  await page.keyboard.press('Meta+s');
  await expect(page.locator('header .state')).toHaveCount(0);
  return readLessonFile((await readDiskFile(page, `${name}.op`))!).lesson;
}

/** How far an object has been moved in class, as the saved file has it. */
async function savedMove(page: Page, id: string, name = 'Atoms'): Promise<unknown> {
  return (await saved(page, name)).pages[0]!.objects.find((object) => object.id === id)!.movedInClass;
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Atoms', writeLessonFile({ lesson: atomLesson(), assets: new Map() }));
  await expect(page.locator('.op-object')).toHaveCount(6);
  await teach(page);
});

test.describe('a drag while teaching, taken far past the page’s edge', () => {
  // The atom is 60 across and 60 down, prepared at (60, 60) on a page 612 by 792, so its middle is at (90, 90). Its middle stays thirty points in from the page's edge.
  // It is pressed a little to the far side of its middle each time, so that it is its middle that reaches thirty points first, and not the spot that is pressed.
  test('to the left leaves the atom hanging off the left edge, with its middle thirty points in', async ({ page }) => {
    await dragOnPage(page, [95, 90], [-600, 90]);
    expect(await savedMove(page, 'o1')).toEqual([-60, 0]);
    await expectAt(page, 'o1', [0, 60]);
  });

  test('upward leaves it hanging off the top edge as far', async ({ page }) => {
    await dragOnPage(page, [90, 95], [90, -600]);
    expect(await savedMove(page, 'o1')).toEqual([0, -60]);
  });

  test('to the right leaves it hanging off the right edge as far', async ({ page }) => {
    await dragOnPage(page, [85, 90], [1400, 90]);
    expect(await savedMove(page, 'o1')).toEqual([492, 0]);
    await expectAt(page, 'o1', [552, 60]);
  });

  test('downward leaves it hanging off the bottom edge as far', async ({ page }) => {
    await dragOnPage(page, [90, 85], [90, 1700]);
    expect(await savedMove(page, 'o1')).toEqual([0, 672]);
  });

  test('is shown stopping where it is then saved, and can be taken hold of there and brought back', async ({ page }) => {
    await dragOnPage(page, [95, 90], [-600, 90], false);
    await expect(page.locator('[data-object-id="o1"]')).toHaveJSProperty('style.translate', '-60px');
    await page.mouse.up();
    // Its middle is now thirty points in from the left edge.
    await dragOnPage(page, [30, 90], [230, 90]);
    expect(await savedMove(page, 'o1')).toEqual([140, 0]);
  });
});

test.describe('an object that is further off the page than a drag while teaching would leave it', () => {
  /** The atom lesson, with the atom somewhere else, opened and taught. */
  async function teachWith(page: Page, atom: object): Promise<void> {
    const lesson = atomLesson();
    Object.assign(lesson.pages[0]!.objects[0]!, atom);
    await prep(page);
    await openLessonFile(page, 'Hanging', writeLessonFile({ lesson, assets: new Map() }));
    await teach(page);
  }

  test('saved so by a drag in class, opens where it was left, is taken no further, and comes back', async ({ page }) => {
    // Twelve points of it on the page at the right, and its middle off it, as a drag could once leave it.
    await teachWith(page, { movedInClass: [540, 0] });
    await expectAt(page, 'o1', [600, 60]);
    await expect(page.locator('header .state')).toHaveCount(0);

    await dragOnPage(page, [606, 90], [700, 90]);
    await expectAt(page, 'o1', [600, 60]);
    await expect(undoButton(page)).toBeDisabled();

    await dragOnPage(page, [606, 90], [506, 90]);
    expect(await savedMove(page, 'o1', 'Hanging')).toEqual([440, 0]);
  });

  test('prepared hanging off the page, is shown as it was prepared, is taken no further, and comes back', async ({ page }) => {
    // Ten points of it on the page at the left, and its middle off it.
    await teachWith(page, { x: -50 });
    await expectAt(page, 'o1', [-50, 60]);

    await dragOnPage(page, [5, 90], [-100, 90]);
    await expect(undoButton(page)).toBeDisabled();

    await dragOnPage(page, [5, 90], [105, 90]);
    expect(await savedMove(page, 'o1', 'Hanging')).toEqual([100, 0]);
    expect((await saved(page, 'Hanging')).pages[0]!.objects[0]).toMatchObject({ x: -50, y: 60 });
  });
});

test.describe('an object dragged as far off the page as a drag while teaching takes it can still be picked up there', () => {
  const look = { layer: 'middle', fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;

  /** A lesson of one page with this object alone on it, opened and taught. */
  async function teachOne(page: Page, object: LessonObject): Promise<void> {
    const lesson = atomLesson();
    lesson.pages[0]!.objects = [object];
    await prep(page);
    await openLessonFile(page, 'Alone', writeLessonFile({ lesson, assets: new Map() }));
    await teach(page);
  }

  /** The middle of what the browser gives a press to, of the object o1, as a place on the page in points. */
  async function middleOfWhatIsPressed(page: Page, part: string): Promise<[number, number]> {
    const box = (await sheet(page).boundingBox())!;
    const scale = box.width / 612;
    const pressed = (await page.locator(`[data-object-id="o1"] ${part}`).boundingBox())!;
    return [(pressed.x + pressed.width / 2 - box.x) / scale, (pressed.y + pressed.height / 2 - box.y) / scale];
  }

  /**
   * Drags the object from a place on it to far off the page, then finds the middle of what is pressed of it,
   * which must be on the page with room for a finger, presses there and drags it back by 100 points each way.
   * Every press is in the top of the page, which is the part of it the window shows.
   */
  async function outAndBack(page: Page, part: string, from: [number, number], to: [number, number]): Promise<void> {
    await dragOnPage(page, from, to);
    await expect(undoButton(page)).toBeEnabled();
    const out = (await savedMove(page, 'o1', 'Alone')) as [number, number];

    const [x, y] = await middleOfWhatIsPressed(page, part);
    // Thirty points in from every edge, less the point a drag in screen pixels can be off by.
    expect(Math.min(x, y, 612 - x, 792 - y), `pressed at ${x}, ${y}`).toBeGreaterThanOrEqual(29);
    await dragOnPage(page, [x, y], [x + (to[0] < 0 ? 100 : -100), y + (to[1] < 0 ? 100 : 0)]);
    const back = (await savedMove(page, 'o1', 'Alone')) as [number, number];
    expect(Math.abs(back[0] - out[0])).toBeCloseTo(100, 0);
    expect(Math.abs(back[1] - out[1])).toBeCloseTo(to[1] < 0 ? 100 : 0, 0);
  }

  test('a wide text box with two letters at its left, dragged off the left edge', async ({ page }) => {
    await teachOne(page, { id: 'o1', type: 'text', layer: 'middle', z: 0, x: 150, y: 300, width: 300, text: 'Hi', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' });
    await outAndBack(page, '.op-text-hold', [160, 310], [-900, 310]);
  });

  test('a wide text box with two letters at its right, dragged off the right edge', async ({ page }) => {
    await teachOne(page, { id: 'o1', type: 'text', layer: 'middle', z: 0, x: 150, y: 300, width: 300, text: 'Hi', fontSize: 18, bold: false, italic: false, align: 'right', color: '#1c2530' });
    await outAndBack(page, '.op-text-hold', [440, 310], [1600, 310]);
  });

  test('a circle 300 points across, dragged off the top-left corner', async ({ page }) => {
    await teachOne(page, { id: 'o1', type: 'shape', shape: 'ellipse', ...look, z: 0, x: 150, y: 200, width: 300, height: 300 });
    await outAndBack(page, '.op-shape-outline', [300, 250], [-900, -900]);
  });

  test('a circle 300 points across, dragged off the top-right corner', async ({ page }) => {
    await teachOne(page, { id: 'o1', type: 'shape', shape: 'ellipse', ...look, z: 0, x: 150, y: 200, width: 300, height: 300 });
    await outAndBack(page, '.op-shape-outline', [300, 250], [1600, -900]);
  });

  test('a square 150 points across, turned an eighth of a turn, dragged off the top-left corner', async ({ page }) => {
    await teachOne(page, { id: 'o1', type: 'shape', shape: 'rect', ...look, z: 0, x: 300, y: 300, width: 150, height: 150, rotation: 45 });
    // It is turned about its corner at (300, 300), so it is the diamond below that point.
    await outAndBack(page, '.op-shape-outline', [300, 320], [-900, -900]);
  });
});

test.describe('a small button prepared near the page’s edge, in a group with its answer', () => {
  const look = { layer: 'middle', fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
  const words = { fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  /** 36 points across, so its middle is 26 points from the left edge when it is prepared at 8: nearer than a drag would take it. */
  const button = (x: number): LessonObject => ({ id: 'o1', type: 'shape', shape: 'rect', ...look, z: 0, x, y: 100, width: 36, height: 36, label: 'Q1', onTap: { toggle: ['o2'] }, group: 'g1' });
  const answer = (x: number, hidden: boolean): LessonObject => ({ id: 'o2', type: 'text', layer: 'middle', z: 1, x, y: 100, width: 200, autoWidth: true, text: 'The answer', ...words, group: 'g1', ...(hidden ? { hidden: true } : {}) });

  async function teachThese(page: Page, objects: LessonObject[]): Promise<void> {
    const lesson = atomLesson();
    lesson.pages[0]!.objects = objects;
    await prep(page);
    await openLessonFile(page, 'Grouped', writeLessonFile({ lesson, assets: new Map() }));
    await teach(page);
  }

  for (const hidden of [true, false]) {
    test(`is not carried off the page by a drag, with the answer ${hidden ? 'hidden' : 'showing'}, and can still be dragged back onto it`, async ({ page }) => {
      await teachThese(page, [button(8), answer(300, hidden)]);
      await dragOnPage(page, [26, 118], [-600, 118]);
      // It is as near the edge as it may be already, so it goes no nearer, and nothing was moved.
      await expectAt(page, 'o1', [8, 100]);
      await expect(undoButton(page)).toBeDisabled();

      await dragOnPage(page, [26, 118], [126, 118]);
      expect(await savedMove(page, 'o1', 'Grouped')).toEqual([100, 0]);
      expect(await savedMove(page, 'o2', 'Grouped')).toEqual([100, 0]);
    });
  }

  test('is held by its hidden answer too, when the answer is the nearer the edge: shown by a tap after the drag, the answer is on the page', async ({ page }) => {
    await teachThese(page, [button(300), answer(8, true)]);
    await dragOnPage(page, [318, 118], [-900, 118]);
    // The answer's words begin 8 points in, so the group has hardly anywhere to go to the left.
    const moved = (await savedMove(page, 'o1', 'Grouped')) as [number, number] | undefined;
    expect(moved?.[0] ?? 0).toBeGreaterThan(-60);
    await page.mouse.click(...(await onScreen(page, 318 + (moved?.[0] ?? 0), 118)));
    await expect(page.locator('[data-object-id="o2"]')).toBeVisible();
    // The middle of its words is on the page, as far in as it was prepared, which was less than thirty points.
    const box = (await sheet(page).boundingBox())!;
    const words = (await page.locator('[data-object-id="o2"] .op-text-hold').boundingBox())!;
    const middle = (words.x + words.width / 2 - box.x) / (box.width / 612);
    expect(middle).toBeGreaterThanOrEqual(29);
  });

  test('with its answer shown by a tap, is held by the answer, which can then be picked up', async ({ page }) => {
    await teachThese(page, [button(300), answer(40, true)]);
    await page.mouse.click(...(await onScreen(page, 318, 118)));
    await expect(page.locator('[data-object-id="o2"]')).toBeVisible();
    await dragOnPage(page, [330, 130], [-900, 130]);
    const moved = (await savedMove(page, 'o1', 'Grouped')) as [number, number];
    // The answer's words begin at 40, so their middle is less than 288 points from where it stops: it stops the group first.
    expect(moved[0]).toBeGreaterThan(-288);
    expect(moved[0]).toBeLessThan(-10);
  });
});

test.describe('the spot that is pressed, in a drag while teaching', () => {
  const look = { layer: 'middle', fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;

  async function teachThese(page: Page, objects: LessonObject[]): Promise<void> {
    const lesson = atomLesson();
    lesson.pages[0]!.objects = objects;
    await prep(page);
    await openLessonFile(page, 'Pressed', writeLessonFile({ lesson, assets: new Map() }));
    await teach(page);
  }

  /**
   * Presses an object at a spot and drags it far, then presses where that spot of it now is, which must be on
   * the page, and drags it 50 points across: it must come.
   */
  async function dragFarThenTakeAgain(page: Page, at: [number, number], far: [number, number], back: [number, number]): Promise<void> {
    await dragOnPage(page, at, far);
    const [dx, dy] = ((await savedMove(page, 'o1', 'Pressed')) as [number, number] | undefined) ?? [0, 0];
    const now: [number, number] = [at[0] + dx, at[1] + dy];
    // The spot is on the page still, no nearer its edge than thirty points, or than it was pressed at.
    expect(now[0]).toBeGreaterThanOrEqual(Math.min(at[0], 30) - 1);
    expect(now[1]).toBeGreaterThanOrEqual(Math.min(at[1], 30) - 1);
    expect(now[0]).toBeLessThanOrEqual(Math.max(at[0], 582) + 1);
    expect(now[1]).toBeLessThanOrEqual(Math.max(at[1], 762) + 1);
    await dragOnPage(page, now, [now[0] + back[0], now[1] + back[1]]);
    const [x, y] = (await savedMove(page, 'o1', 'Pressed')) as [number, number];
    expect(Math.abs(x - dx - back[0]) + Math.abs(y - dy - back[1])).toBeLessThan(2);
  }

  // Each of these has its middle off the page, and was once slid along the edge until nothing of it took a press.
  test('never leaves the page, for a line most of which is off the page, slid up along the edge', async ({ page }) => {
    await teachThese(page, [{ id: 'o1', type: 'shape', shape: 'line', ...look, strokeWidth: 6, z: 0, x: 60, y: 300, width: -400, height: 200 }]);
    await dragFarThenTakeAgain(page, [50, 305], [50, -2000], [50, 0]);
  });

  test('never leaves the page, for a panel most of which is off the page, slid up along the edge', async ({ page }) => {
    await teachThese(page, [{ id: 'o1', type: 'shape', shape: 'rect', ...look, z: 0, x: -360, y: 200, width: 400, height: 60 }]);
    await dragFarThenTakeAgain(page, [20, 230], [20, -3000], [50, 0]);
  });

  test('is what the drag is shown stopped by, as it goes, and not only what is saved', async ({ page }) => {
    await teachThese(page, [{ id: 'o1', type: 'shape', shape: 'line', ...look, strokeWidth: 6, z: 0, x: 60, y: 300, width: -400, height: 200 }]);
    await dragOnPage(page, [50, 305], [50, -2000], false);
    // Pressed 305 points down, the spot stops thirty points down: 275 up, to within the pixel a press lands on.
    const shown = await page.locator('[data-object-id="o1"]').evaluate((element: HTMLElement) => element.style.translate);
    const up = Number(/^0px (-[\d.]+)px$/.exec(shown)?.[1]);
    expect(Math.abs(up + 275)).toBeLessThan(1);
    await page.mouse.up();
    expect(((await savedMove(page, 'o1', 'Pressed')) as [number, number])[1]).toBeCloseTo(up, 2);
  });

  test('is what the saved move is held by too: a group goes as far as the spot lets it, though a member’s middle would have stopped it sooner', async ({ page }) => {
    await teachThese(page, [
      { id: 'o1', type: 'shape', shape: 'rect', ...look, z: 0, x: -360, y: 20, width: 400, height: 60, group: 'g1' },
      { id: 'o2', type: 'shape', shape: 'rect', ...look, z: 1, x: -40, y: 250, width: 30, height: 30, group: 'g1' },
    ]);
    await dragOnPage(page, [20, 50], [20, 3000]);
    // Pressed 50 points down, the spot goes to thirty points from the bottom: 712 down. The square's middle, 265 down, would have stopped at 497.
    const [, down] = (await savedMove(page, 'o1', 'Pressed')) as [number, number];
    expect(Math.abs(down - 712)).toBeLessThan(1);
  });

  test('never leaves the page, for a panel in a group with a small square whose middle is nearer the page than the panel’s', async ({ page }) => {
    await teachThese(page, [
      { id: 'o1', type: 'shape', shape: 'rect', ...look, z: 0, x: -360, y: 20, width: 400, height: 60, group: 'g1' },
      { id: 'o2', type: 'shape', shape: 'rect', ...look, z: 1, x: -40, y: 250, width: 30, height: 30, group: 'g1' },
    ]);
    await dragFarThenTakeAgain(page, [20, 50], [20, -2000], [50, 0]);
  });
});

test.describe('while teaching', () => {
  test('a shape that is not locked is dragged, as one step, and stays there over a page turn', async ({ page }) => {
    await dragOnPage(page, [90, 90], [390, 140]);
    await expectAt(page, 'o1', [360, 110]);
    await expectNoDragShown(page, 'o1');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Move/);

    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 2');
    await expectAt(page, 'o1', [360, 110]);

    await page.keyboard.press('Meta+z');
    await expectAt(page, 'o1', [60, 60]);
  });

  test('the saved file holds how far it was moved, and the object’s own place unchanged', async ({ page }) => {
    await dragOnPage(page, [90, 90], [390, 140]);
    await expectAt(page, 'o1', [360, 110]);

    const atom = (await saved(page)).pages[0]!.objects[0]!;
    expect(atom).toMatchObject({ id: 'o1', x: 60, y: 60 });
    const [dx, dy] = atom.movedInClass!;
    expect(Math.abs(dx - 300)).toBeLessThanOrEqual(1);
    expect(Math.abs(dy - 50)).toBeLessThanOrEqual(1);
    // To a hundredth of a point, as other moves are saved.
    expect(Math.round(dx * 100) / 100).toBe(dx);
  });

  test('a reload in the middle of a lesson keeps what was moved', async ({ page }) => {
    await dragOnPage(page, [90, 90], [390, 140]);
    await expectAt(page, 'o1', [360, 110]);
    // Kept in the browser about a second after the change.
    await page.waitForTimeout(1500);

    await page.reload();

    await expect(page.locator('.op-viewport')).toHaveAttribute('data-mode', 'teach');
    await expectAt(page, 'o1', [360, 110]);
  });

  test('a locked shape is not dragged', async ({ page }) => {
    await dragOnPage(page, [360, 80], [460, 180]);
    await expectAt(page, 'o2', [300, 60]);
    await expectNoDragShown(page, 'o2');
    await expect(undoButton(page)).toBeDisabled();
  });

  test('a button that is not locked is dragged by a drag, and fired by a tap', async ({ page }) => {
    await dragOnPage(page, [110, 177], [410, 277]);
    await expectAt(page, 'o3', [360, 260]);
    await expect(answer(page, 'The answer')).toBeHidden();

    await clickAt(page, 410, 277);
    await expect(answer(page, 'The answer')).toBeVisible();
    await expectAt(page, 'o3', [360, 260]);
  });

  test('a locked button still fires, and is not dragged', async ({ page }) => {
    await clickAt(page, 110, 237);
    await expect(answer(page, 'Held answer')).toBeVisible();

    await dragOnPage(page, [110, 237], [410, 337]);
    await expectAt(page, 'o5', [60, 220]);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('Esc part-way drops the drag, with nothing changed', async ({ page }) => {
    await dragOnPage(page, [90, 90], [390, 140], false);
    await expectAt(page, 'o1', [360, 110]);
    await page.keyboard.press('Escape');
    await page.mouse.up();

    await expectAt(page, 'o1', [60, 60]);
    await expectNoDragShown(page, 'o1');
    await expect(undoButton(page)).toBeDisabled();
  });

  test('Reset Page puts everything back and clears the class ink, as one step', async ({ page }) => {
    await dragOnPage(page, [90, 90], [390, 140]);
    await dragOnPage(page, [110, 177], [410, 277]);
    await expect(classInk(page)).toHaveCount(1);

    await resetInTheStrip(page).click();
    await expectAt(page, 'o1', [60, 60]);
    await expectAt(page, 'o3', [60, 160]);
    await expect(classInk(page)).toHaveCount(0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Reset Page/);
    await expect(resetInTheStrip(page)).toBeDisabled();

    // One undo brings back both what was moved and the ink.
    await page.keyboard.press('Meta+z');
    await expectAt(page, 'o1', [360, 110]);
    await expectAt(page, 'o3', [360, 260]);
    await expect(classInk(page)).toHaveCount(1);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Move/);
  });
});

test.describe('while preparing', () => {
  test('what was moved in class is shown where it was prepared', async ({ page }) => {
    await dragOnPage(page, [90, 90], [390, 140]);
    await expectAt(page, 'o1', [360, 110]);

    await prep(page);
    await expectAt(page, 'o1', [60, 60]);
    await teach(page);
    await expectAt(page, 'o1', [360, 110]);
  });

  test('Reset Page in the Page menu puts everything back and clears the class ink, as one step', async ({ page }) => {
    await dragOnPage(page, [90, 90], [390, 140]);
    await expectAt(page, 'o1', [360, 110]);
    await prep(page);

    await (await menuItem(page, RESET_IN_THE_MENU)).click();
    await expect(classInk(page)).toHaveCount(0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Reset Page/);
    await expect(await menuItem(page, RESET_IN_THE_MENU)).toBeDisabled();
    await page.keyboard.press('Escape');
    await teach(page);
    await expectAt(page, 'o1', [60, 60]);

    await prep(page);
    await page.keyboard.press('Meta+z');
    await expect(classInk(page)).toHaveCount(1);
    await teach(page);
    await expectAt(page, 'o1', [360, 110]);
  });
});

test.describe('Reset Lesson, in the File menu', () => {
  const RESET_LESSON = 'Reset Lesson for the Next Class…';

  /** Opens the File menu, and gives back its Reset Lesson item. */
  async function resetLesson(page: Page): Promise<Locator> {
    await page.getByRole('button', { name: 'File', exact: true }).click();
    return page.getByRole('menu', { name: 'File' }).getByRole('menuitem', { name: RESET_LESSON, exact: true });
  }

  /** Something done in class on each of the two pages: a shape dragged and ink drawn on the first, ink drawn on the second. */
  async function teachBothPages(page: Page): Promise<void> {
    await dragOnPage(page, [90, 90], [390, 140]);
    await page.keyboard.press('b');
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    await dragOnPage(page, [100, 100], [300, 200]);
    await expect(classInk(page)).toHaveCount(1);
  }

  test('asks first, and then resets every page as one step that one Undo reverses, while teaching', async ({ page }) => {
    await teachBothPages(page);

    const questions: string[] = [];
    page.once('dialog', (dialog) => {
      questions.push(dialog.message());
      void dialog.accept();
    });
    await (await resetLesson(page)).click();
    expect(questions).toHaveLength(1);
    expect(questions[0]).toContain('every page');

    // The page in view, the second, is reset, and so is the first.
    await expect(classInk(page)).toHaveCount(0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Reset Lesson/);
    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 2');
    await expectAt(page, 'o1', [60, 60]);
    await expect(classInk(page)).toHaveCount(0);

    // With nothing left to reset on any page, there is nothing to choose.
    await expect(await resetLesson(page)).toBeDisabled();
    await page.keyboard.press('Escape');

    // One undo brings everything back, on both pages.
    await page.keyboard.press('Meta+z');
    await expectAt(page, 'o1', [360, 110]);
    await expect(classInk(page)).toHaveCount(1);
    await page.keyboard.press('ArrowRight');
    await expect(classInk(page)).toHaveCount(1);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Draw/);
  });

  test('does nothing when the question is answered with Cancel', async ({ page }) => {
    await teachBothPages(page);
    page.once('dialog', (dialog) => void dialog.dismiss());
    await (await resetLesson(page)).click();
    await expect(classInk(page)).toHaveCount(1);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Draw/);
    await page.keyboard.press('ArrowLeft');
    await expectAt(page, 'o1', [360, 110]);
  });

  test('is there while preparing too, and resets pages that are not in view', async ({ page }) => {
    await teachBothPages(page);
    await prep(page);
    page.once('dialog', (dialog) => void dialog.accept());
    await (await resetLesson(page)).click();
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Reset Lesson/);
    const lesson = await saved(page);
    expect(lesson.pages.map((each) => each.objects.filter((object) => object.layer === 'class' || 'movedInClass' in object).length)).toEqual([0, 0]);
  });

  test('cannot be chosen in a lesson where nothing was done in class, which is left as it was opened', async ({ page }) => {
    // The one stroke of class ink the lesson came with is all there is to reset.
    page.once('dialog', (dialog) => void dialog.accept());
    await (await resetLesson(page)).click();
    await page.keyboard.press('Meta+s');
    await expect(page.locator('header .state')).toHaveCount(0);

    await expect(await resetLesson(page)).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(page.locator('header .state')).toHaveCount(0);
  });

  test('chosen while a text box is being typed in, keeps what was typed as a step of its own, before the reset', async ({ page }) => {
    await prep(page);
    await page.keyboard.press('t');
    await page.mouse.click(...(await onScreen(page, 300, 500)));
    await page.keyboard.type('Hello');

    page.once('dialog', (dialog) => void dialog.accept());
    await (await resetLesson(page)).click();
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Reset Lesson/);
    await expect(page.locator('.op-text').filter({ hasText: 'Hello' })).toHaveCount(1);
    await expect(page.locator('.op-text[contenteditable], .op-text [contenteditable]')).toHaveCount(0);

    // The reset is undone by itself, and the typing is the step before it.
    await page.keyboard.press('Meta+z');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Add Text/);
    await expect(page.locator('.op-text').filter({ hasText: 'Hello' })).toHaveCount(1);
    await teach(page);
    await expect(classInk(page)).toHaveCount(1);
  });
});
