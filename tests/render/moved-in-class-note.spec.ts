import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { writeLessonFile } from '../../src/format';
import type { Lesson, LessonObject } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { dragOnPage, layerRow, layers, openLessonFile, placeOf, prep, teach, undoButton } from './helpers/page';

/**
 * What was moved in class, shown while preparing.
 *
 * A drag while teaching leaves an object where it was prepared and saves how
 * far it went, so the page can be put back for the next class. While
 * preparing, the object is drawn where it was prepared. So a lesson that
 * carries such moves looks one way in Prep and another in Teach, and without
 * being told, a teacher sees things jump when the mode changes. The layers
 * panel says so: how many, which rows, and a button that puts them back.
 */

const words = { fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;

/** Three text boxes. `moved` says how far each of the first two has been dragged in class, if at all. */
function lesson(moved: Array<[number, number] | null> = []): Lesson {
  const box = (id: string, y: number, text: string, by: [number, number] | null | undefined): LessonObject => ({
    id, type: 'text', layer: 'middle', z: Number(id.slice(1)), x: 80, y, width: 120, autoWidth: true, text, ...words,
    ...(by ? { movedInClass: by } : {}),
  });
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Moved',
    pages: [{ id: 'p1', size: [612, 792], background: null, objects: [box('o1', 80, 'First', moved[0]), box('o2', 160, 'Second', moved[1]), box('o3', 240, 'Third', null)] }],
  };
}

const note = (page: Page): Locator => layers(page).getByRole('status', { name: 'Moved in class' });
const mark = (page: Page, row: string): Locator => layerRow(page, row).getByRole('img', { name: 'Moved in class' });
const drawn = (page: Page, id: string): Locator => page.locator(`.op-object[data-object-id="${id}"]`);

async function open(page: Page, moved: Array<[number, number] | null> = []): Promise<void> {
  await openLessonFile(page, 'Moved', writeLessonFile({ lesson: lesson(moved), assets: new Map() }));
  await expect(page.locator('.op-object[data-object-id]')).toHaveCount(3);
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
});

test('a page as it was prepared says nothing of it', async ({ page }) => {
  await open(page);
  await expect(note(page)).toHaveCount(0);
  await expect(layers(page).getByRole('img', { name: 'Moved in class' })).toHaveCount(0);
});

test('a page that carries moves from a class says how many, and marks their rows', async ({ page }) => {
  await open(page, [[50, 120], [-5, 80]]);
  await expect(note(page)).toContainText('2 objects on this page were moved in class');
  await expect(mark(page, 'First')).toHaveCount(1);
  await expect(mark(page, 'Second')).toHaveCount(1);
  await expect(mark(page, 'Third')).toHaveCount(0);
});

test('one object moved is said as one', async ({ page }) => {
  await open(page, [null, [-5, 80]]);
  await expect(note(page)).toContainText('1 object on this page was moved in class');
  await expect(mark(page, 'First')).toHaveCount(0);
  await expect(mark(page, 'Second')).toHaveCount(1);
});

test('its Reset Page button puts them back, as one step that can be undone', async ({ page }) => {
  await open(page, [[50, 120], [-5, 80]]);
  /** How far across the first box is from the third, which was never moved and is prepared straight below it. */
  const across = async (): Promise<number> => (await placeOf(page, drawn(page, 'o1'))).x - (await placeOf(page, drawn(page, 'o3'))).x;
  expect(await across()).toBeCloseTo(0, 1);
  // While teaching it is drawn where it was dragged to, which is the jump the note is there to explain.
  await teach(page);
  expect(await across()).toBeGreaterThan(40);
  await prep(page);

  await note(page).getByRole('button', { name: 'Reset Page' }).click();
  await expect(note(page)).toHaveCount(0);
  await expect(layers(page).getByRole('img', { name: 'Moved in class' })).toHaveCount(0);
  await expect(undoButton(page)).toHaveAttribute('title', /^Undo Reset Page/);
  await teach(page);
  expect(await across()).toBeCloseTo(0, 1);
  await prep(page);

  await undoButton(page).click();
  await expect(note(page)).toContainText('2 objects on this page were moved in class');
});

test('a drag while teaching is told of on coming back to prepare', async ({ page }) => {
  await open(page);
  await teach(page);
  await dragOnPage(page, [[100, 90], [300, 400]]);
  await prep(page);
  await expect(note(page)).toContainText('1 object on this page was moved in class');
  await expect(mark(page, 'First')).toHaveCount(1);
});
