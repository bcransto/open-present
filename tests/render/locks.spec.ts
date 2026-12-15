import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { Lesson } from '../../src/format';
import { fakeDisk, readDiskFile } from './helpers/disk';
import { dragRow, layerGroup, layerRow, openLessonFile, prep, rowsIn, selectRows, sheet, teach, undoButton } from './helpers/page';

/**
 * Locked objects. A locked object takes no clicks while preparing, so it
 * cannot be picked up, dragged or deleted from the page, though its row still
 * selects it. Ignore Locks lifts that for a while, and goes off by itself.
 * While teaching nothing changes: a locked button still fires.
 */

/**
 * One page with a pale backdrop `o1` on the base layer, a locked title `o2`
 * lying over it, a box of words `o3`, a locked button `o4` with nothing under
 * it, and the answer `o5` that the button shows.
 */
function lockedLesson(): Lesson {
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Locks',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'shape', layer: 'base', z: 0, shape: 'rect', x: 60, y: 60, width: 300, height: 200, fill: '#fdf0c4', stroke: null, strokeWidth: 0, label: 'Backdrop' },
          { id: 'o2', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 100, y: 100, width: 120, height: 50, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5, label: 'Title', locked: true },
          { id: 'o3', type: 'text', layer: 'middle', z: 1, x: 400, y: 100, width: 100, autoWidth: true, text: 'Free words', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' },
          { id: 'o4', type: 'shape', layer: 'middle', z: 2, shape: 'rect', x: 100, y: 400, width: 110, height: 34, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5, label: 'Reveal', onTap: { toggle: ['o5'] }, locked: true },
          { id: 'o5', type: 'text', layer: 'middle', z: 3, x: 250, y: 406, width: 90, autoWidth: true, text: 'The answer', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1e7b34', hidden: true },
        ],
      },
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
 * @param command hold Command the while, so that what is dragged while preparing is pulled into line
 *   with nothing and is left as far as the pointer went
 */
async function dragOnPage(page: Page, from: [number, number], to: [number, number], command = false): Promise<void> {
  if (command) await page.keyboard.down('Meta');
  await page.mouse.move(...(await onScreen(page, ...from)));
  await page.mouse.down();
  await page.mouse.move(...(await onScreen(page, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2)), { steps: 3 });
  await page.mouse.move(...(await onScreen(page, ...to)), { steps: 3 });
  await page.mouse.up();
  if (command) await page.keyboard.up('Meta');
}

/** The ids of the objects drawn as selected. */
const selected = (page: Page): Promise<string[]> =>
  page.locator('.op-object.is-selected').evaluateAll((elements) => elements.map((element) => (element as HTMLElement).dataset.objectId!).sort());

/**
 * Requires an object to be drawn at a place on the page, in whole points,
 * from the page drawer's own numbers. A drag is made in screen pixels, so it
 * can come out a hair from a whole number of points.
 */
async function expectAt(page: Page, id: string, place: [number, number]): Promise<void> {
  const drawnAt = (): Promise<number[]> =>
    page
      .locator(`[data-object-id="${id}"]`)
      .evaluate((element: HTMLElement) => [Math.round(parseFloat(element.style.left)), Math.round(parseFloat(element.style.top))]);
  await expect.poll(drawnAt, id).toEqual(place);
}

const padlock = (page: Page, name: string): Locator => layerRow(page, name).getByRole('button', { name: 'Locked', exact: true });
const ignoreLocks = (page: Page): Locator => page.getByRole('button', { name: 'Ignore Locks', exact: true });

/** Opens the Page menu and chooses an item from it. */
async function choose(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Page', exact: true }).click();
  await page.getByRole('menu', { name: 'Page' }).getByRole('menuitem', { name, exact: true }).click();
}

/** The names of the objects whose padlocks show them locked. */
async function lockedRows(page: Page): Promise<string[]> {
  const rows = page.getByRole('complementary', { name: 'Layers' }).locator('.row');
  const names: string[] = [];
  for (const row of await rows.all()) {
    if ((await row.getByRole('button', { name: 'Locked', exact: true }).getAttribute('aria-pressed')) === 'true') {
      names.push((await row.locator('.name').textContent())!);
    }
  }
  return names.sort();
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Locks', writeLessonFile({ lesson: lockedLesson(), assets: new Map() }));
  await expect(page.locator('.op-object')).toHaveCount(5);
});

test.describe('on the page, while preparing', () => {
  test('a click on a locked object selects what is under it, or nothing', async ({ page }) => {
    await clickAt(page, 160, 125);
    await expect.poll(() => selected(page)).toEqual(['o1']);
    await clickAt(page, 155, 417);
    await expect.poll(() => selected(page)).toEqual([]);
  });

  test('a drag across a locked object does not move it', async ({ page }) => {
    // The press lands on the backdrop, which is dragged instead: with Command, so that it goes exactly as far.
    await dragOnPage(page, [160, 125], [260, 175], true);
    await expectAt(page, 'o2', [100, 100]);
    await expectAt(page, 'o1', [160, 110]);

    await dragOnPage(page, [155, 417], [255, 467]);
    await expectAt(page, 'o4', [100, 400]);
  });

  test('Select All leaves locked objects out', async ({ page }) => {
    await page.keyboard.press('Meta+a');
    await expect.poll(() => selected(page)).toEqual(['o1', 'o3', 'o5']);
  });

  test('its row selects it, and the Delete key and the typed numbers leave it where it is', async ({ page }) => {
    await selectRows(page, 'Title');
    await expect.poll(() => selected(page)).toEqual(['o2']);
    const arrange = page.getByRole('region', { name: 'Arrange' });
    await expect(arrange.getByLabel('X', { exact: true })).toBeDisabled();

    await page.keyboard.press('Backspace');
    await expect(page.locator('[data-object-id="o2"]')).toHaveCount(1);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('its padlock shows the lock and toggles it, as one step', async ({ page }) => {
    await expect(padlock(page, 'Title')).toHaveAttribute('aria-pressed', 'true');
    await expect(padlock(page, 'Free words')).toHaveAttribute('aria-pressed', 'false');

    await padlock(page, 'Title').click();
    await expect(padlock(page, 'Title')).toHaveAttribute('aria-pressed', 'false');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Unlock/);
    await clickAt(page, 160, 125);
    await expect.poll(() => selected(page)).toEqual(['o2']);

    await padlock(page, 'Free words').click();
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Lock/);
    await page.keyboard.press('Meta+z');
    await expect(padlock(page, 'Free words')).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('the Page menu', () => {
  test('locks everything on the page as one step, and is not offered once it is', async ({ page }) => {
    await choose(page, 'Lock Everything on This Page');
    await expect.poll(() => lockedRows(page)).toEqual(['Backdrop', 'Free words', 'Reveal', 'The answer', 'Title']);
    await page.keyboard.press('Meta+a');
    await expect.poll(() => selected(page)).toEqual([]);

    await page.getByRole('button', { name: 'Page', exact: true }).click();
    await expect(page.getByRole('menuitem', { name: 'Lock Everything on This Page', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');

    await page.keyboard.press('Meta+z');
    await expect.poll(() => lockedRows(page)).toEqual(['Reveal', 'Title']);
  });

  test('unlocks everything on the page as one step, and is not offered once it is', async ({ page }) => {
    await choose(page, 'Unlock Everything on This Page');
    await expect.poll(() => lockedRows(page)).toEqual([]);

    await page.getByRole('button', { name: 'Page', exact: true }).click();
    await expect(page.getByRole('menuitem', { name: 'Unlock Everything on This Page', exact: true })).toBeDisabled();
    await expect(page.getByRole('menuitem', { name: 'Lock Everything on This Page', exact: true })).toBeEnabled();
    await page.keyboard.press('Escape');

    await page.keyboard.press('Meta+z');
    await expect.poll(() => lockedRows(page)).toEqual(['Reveal', 'Title']);
  });
});

test.describe('in the Layers panel, a drag on rows', () => {
  test('leaves a locked object in its layer and its place there', async ({ page }) => {
    await dragRow(page, 'Title', layerGroup(page, 'Base'), 'into');
    expect(await rowsIn(page, 'Middle')).toEqual(['The answer', 'Reveal', 'Free words', 'Title']);
    expect(await rowsIn(page, 'Base')).toEqual(['Backdrop']);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('takes the rows that are not locked, and leaves a locked one that was selected with them', async ({ page }) => {
    await selectRows(page, 'Title', 'Free words');
    await dragRow(page, 'Free words', layerRow(page, 'Backdrop'), 'below');
    expect(await rowsIn(page, 'Middle')).toEqual(['The answer', 'Reveal', 'Title']);
    expect(await rowsIn(page, 'Base')).toEqual(['Backdrop', 'Free words']);
  });

  test('takes a locked object too while locks are ignored', async ({ page }) => {
    await ignoreLocks(page).click();
    await dragRow(page, 'Title', layerRow(page, 'Backdrop'), 'above');
    expect(await rowsIn(page, 'Base')).toEqual(['Title', 'Backdrop']);
    await expect(padlock(page, 'Title')).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('Ignore Locks', () => {
  test('lets a locked object be dragged, and goes off on the way into Teach with the lock still set', async ({ page }) => {
    await ignoreLocks(page).click();
    await expect(ignoreLocks(page)).toHaveAttribute('aria-pressed', 'true');
    await dragOnPage(page, [160, 125], [260, 175], true);
    await expectAt(page, 'o2', [200, 150]);
    await expectAt(page, 'o1', [60, 60]);

    await teach(page);
    await expect(ignoreLocks(page)).toHaveCount(0);
    await prep(page);
    await expect(ignoreLocks(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(padlock(page, 'Title')).toHaveAttribute('aria-pressed', 'true');
    await dragOnPage(page, [260, 175], [300, 200]);
    await expectAt(page, 'o2', [200, 150]);
  });

  test('lets a locked object be selected with the rest, and deleted', async ({ page }) => {
    await ignoreLocks(page).click();
    await page.keyboard.press('Meta+a');
    await expect.poll(() => selected(page)).toEqual(['o1', 'o2', 'o3', 'o4', 'o5']);
    await clickAt(page, 155, 417);
    await page.keyboard.press('Backspace');
    await expect(page.locator('[data-object-id="o4"]')).toHaveCount(0);
  });

  test('goes off when another lesson is opened', async ({ page }) => {
    await ignoreLocks(page).click();
    await openLessonFile(page, 'Locks again', writeLessonFile({ lesson: lockedLesson(), assets: new Map() }));
    await expect(ignoreLocks(page)).toHaveAttribute('aria-pressed', 'false');
    await clickAt(page, 160, 125);
    await expect.poll(() => selected(page)).toEqual(['o1']);
  });
});

test('a locked text box is not typed in, by a double click or with the Text tool, unless locks are ignored', async ({ page }) => {
  const words = page.locator('[data-object-id="o3"]');
  const editor = page.locator('.op-text-editor');
  await padlock(page, 'Free words').click();
  await expect(padlock(page, 'Free words')).toHaveAttribute('aria-pressed', 'true');

  // A double click lands on the page, not on the box.
  await page.mouse.dblclick(...(await onScreen(page, 420, 110)));
  await expect(editor).toHaveCount(0);
  // The Text tool starts a new box there, which is left empty and so is not kept.
  await page.keyboard.press('t');
  await clickAt(page, 420, 110);
  await expect(editor).toHaveCount(1);
  await expect(editor).toHaveText('');
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await expect(words).toHaveText('Free words');
  await expect(page.locator('.op-object')).toHaveCount(5);

  // With locks ignored the box is typed in, and is locked still.
  await ignoreLocks(page).click();
  await page.keyboard.press('t');
  await clickAt(page, 420, 110);
  await expect(editor).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Other words');
  await page.keyboard.press('Escape');
  await expect(words).toHaveText('Other words');
  await expect(padlock(page, 'Other words')).toHaveAttribute('aria-pressed', 'true');
  // And emptied, which removes it.
  await page.keyboard.press('t');
  await clickAt(page, 420, 110);
  await expect(editor).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  await expect(words).toHaveCount(0);
});

test.describe('typing in a text box is finished, and what was typed is kept, when a lock is changed', () => {
  const words = (page: Page): Locator => page.locator('[data-object-id="o3"]');
  const editor = (page: Page): Locator => page.locator('.op-text-editor');

  /** Starts typing in the box of free words, and replaces them. */
  async function typeOver(page: Page, text: string): Promise<void> {
    await page.keyboard.press('t');
    await clickAt(page, 420, 110);
    await expect(editor(page)).toHaveCount(1);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(text);
  }

  test('by the padlock of the box being typed in, which is then locked', async ({ page }) => {
    await typeOver(page, 'Typed then locked');
    await padlock(page, 'Free words').click();

    await expect(editor(page)).toHaveCount(0);
    await expect(words(page)).toHaveText('Typed then locked');
    await expect(padlock(page, 'Typed then locked')).toHaveAttribute('aria-pressed', 'true');
    // Finished, so a key is the app's again and types nothing.
    await page.keyboard.type('x');
    await expect(words(page)).toHaveText('Typed then locked');
  });

  test('by the padlock of another object', async ({ page }) => {
    await typeOver(page, 'Typed beside a lock');
    await padlock(page, 'Backdrop').click();

    await expect(editor(page)).toHaveCount(0);
    await expect(words(page)).toHaveText('Typed beside a lock');
    await expect(padlock(page, 'Backdrop')).toHaveAttribute('aria-pressed', 'true');
  });

  test('by Ignore Locks going on, and by its going off while a locked box is typed in', async ({ page }) => {
    await typeOver(page, 'Typed first');
    await ignoreLocks(page).click();
    await expect(editor(page)).toHaveCount(0);
    await expect(words(page)).toHaveText('Typed first');
    await expect(ignoreLocks(page)).toHaveAttribute('aria-pressed', 'true');

    // Locked, the box is typed in only because locks are ignored. Holding them again ends that.
    await padlock(page, 'Typed first').click();
    await typeOver(page, 'Typed while ignored');
    await ignoreLocks(page).click();
    await expect(editor(page)).toHaveCount(0);
    await expect(ignoreLocks(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(words(page)).toHaveText('Typed while ignored');
    await expect(padlock(page, 'Typed while ignored')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.type('x');
    await expect(words(page)).toHaveText('Typed while ignored');
  });

  test('by the Page menu locking or unlocking everything', async ({ page }) => {
    await typeOver(page, 'Typed, then all locked');
    await choose(page, 'Lock Everything on This Page');
    await expect(editor(page)).toHaveCount(0);
    await expect(words(page)).toHaveText('Typed, then all locked');
    expect(await lockedRows(page)).toContain('Typed, then all locked');
  });

  test('and each is undone by itself: the typing, and the lock', async ({ page }) => {
    await typeOver(page, 'Typed then locked');
    await padlock(page, 'Free words').click();
    await expect(editor(page)).toHaveCount(0);

    await page.keyboard.press('Meta+z');
    await expect(padlock(page, 'Typed then locked')).toHaveAttribute('aria-pressed', 'false');
    await expect(words(page)).toHaveText('Typed then locked');
    await page.keyboard.press('Meta+z');
    await expect(words(page)).toHaveText('Free words');
  });
});

test('a locked button still fires while teaching', async ({ page }) => {
  await teach(page);
  const answer = page.locator('.op-text').filter({ hasText: 'The answer' });
  await expect(answer).toBeHidden();
  // Teach draws the page larger, so the button is clicked where it is now, scrolled into view.
  await page.locator('.op-shape').filter({ has: page.locator('.op-shape-label', { hasText: 'Reveal' }) }).click();
  await expect(answer).toBeVisible();
});

test('a saved file says locked on the locked objects only', async ({ page }) => {
  await padlock(page, 'Reveal').click();
  await padlock(page, 'Free words').click();
  await page.keyboard.press('Meta+s');
  await expect(page.locator('header .state')).toHaveCount(0);

  const { lesson } = readLessonFile((await readDiskFile(page, 'Locks.op'))!);
  const objects = lesson.pages[0]!.objects;
  expect(objects.filter((object) => 'locked' in object).map((object) => [object.id, object.locked])).toEqual([
    ['o2', true],
    ['o3', true],
  ]);
});
