import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { InkObject, Lesson, LessonObject, ShapeObject, TextObject } from '../../src/format';
import { groupsLessonFile } from '../helpers/groups';
import { fakeDisk, readDiskFile, saveToDisk } from './helpers/disk';
import { fixtures } from './helpers/pictures';
import { dragOnPage, layerRow, openLessonFile, pointOnScreen, selectedIds, teach, undoButton } from './helpers/page';

/**
 * Groups, in the app. A click on one member of a group selects them all, so
 * they are dragged, copied and deleted together. A row in the layers panel
 * selects the one member it is the row of.
 *
 * The lesson is the one the fixture of groups holds: see `groupsLessonFile`.
 * A box `o2`, its words `o3` and a stroke under it `o4` are one group. An
 * ellipse `o5`, a line `o6` and a locked box `o7` are another. `o8`, `o9` and
 * `o10` are a copy of the first, and a group of their own. The heading `o1`
 * is in no group, and nor is the box `o11`, the only one with its group.
 */
test.use({ viewport: { width: 1100, height: 1400 } });

const objects = (page: Page): Locator => page.locator('.op-object[data-object-id]');
const handles = (page: Page): Locator => page.locator('.op-overlay .op-handle');
const ignoreLocks = (page: Page): Locator => page.getByRole('button', { name: 'Ignore Locks', exact: true });

async function clickAt(page: Page, x: number, y: number, modifiers: Array<'Shift'> = []): Promise<void> {
  for (const key of modifiers) await page.keyboard.down(key);
  await page.mouse.click(...(await pointOnScreen(page, x, y)));
  for (const key of modifiers) await page.keyboard.up(key);
}

async function expectSelected(page: Page, ...ids: string[]): Promise<void> {
  await expect.poll(() => selectedIds(page)).toEqual([...ids].sort());
}

/** Saves the lesson in the window, to the file it was opened from, and reads back the first page of what was written. */
async function saved(page: Page): Promise<LessonObject[]> {
  await saveToDisk(page);
  return readLessonFile((await readDiskFile(page, 'Groups.op'))!).lesson.pages[0]!.objects;
}

const byId = <T extends LessonObject>(all: readonly LessonObject[], id: string): T => all.find((object) => object.id === id) as T;
/** Where an object is: its `x` and `y`, or for ink its first point. */
const at = (all: readonly LessonObject[], id: string): [number, number] => {
  const object = byId<ShapeObject | TextObject | InkObject>(all, id);
  return object.type === 'ink' ? [object.points[0]![0], object.points[0]![1]] : [object.x, object.y];
};
/** Which group each of these objects is in: `undefined` for none. */
const groupsOf = (all: readonly LessonObject[], ...ids: string[]): Array<string | undefined> => ids.map((id) => byId(all, id).group);

let lesson: Lesson;

test.beforeEach(async ({ page }) => {
  const file = await groupsLessonFile();
  lesson = file.lesson;
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Groups', writeLessonFile(file));
  await expect(objects(page)).toHaveCount(11);
});

test.describe('a click on one member of a group', () => {
  test('selects them all, on whatever layers they are, and shows no handles', async ({ page }) => {
    await clickAt(page, 240, 190);
    await expectSelected(page, 'o2', 'o3', 'o4');
    await expect(handles(page)).toHaveCount(0);
    // Any member will do: the words, or the stroke under the box.
    await clickAt(page, 300, 600);
    await expectSelected(page);
    await clickAt(page, 180, 217);
    await expectSelected(page, 'o2', 'o3', 'o4');
    await expect(undoButton(page)).toBeDisabled();
  });

  test('leaves out a member that is locked, unless locks are being ignored', async ({ page }) => {
    await clickAt(page, 160, 355);
    await expectSelected(page, 'o5', 'o6');
    await ignoreLocks(page).click();
    await clickAt(page, 300, 600);
    await clickAt(page, 420, 355);
    await expectSelected(page, 'o5', 'o6', 'o7');
  });

  test('selects one object, with its handles, when it is the only one with its group', async ({ page }) => {
    await clickAt(page, 160, 490);
    await expectSelected(page, 'o11');
    await expect(handles(page)).not.toHaveCount(0);
  });

  test('twice on a text box in a group types in that box, and the group is as it was afterwards', async ({ page }) => {
    await page.mouse.dblclick(...(await pointOnScreen(page, 150, 152)));
    await expect(page.locator('.op-text-editor')).toHaveCount(1);
    await page.keyboard.press('End');
    // While it is typed in, the box is what is selected: the text controls are its own.
    await expectSelected(page, 'o3');
    await page.keyboard.type(' here');
    await page.keyboard.press('Escape');
    await expect(page.locator('.op-text-editor')).toHaveCount(0);
    // Afterwards the group is selected, as a click on the box would select it.
    await expectSelected(page, 'o2', 'o3', 'o4');
    await expect(handles(page)).toHaveCount(0);
    const after = await saved(page);
    expect(byId<TextObject>(after, 'o3').text).toBe('A label here');
    expect(groupsOf(after, 'o2', 'o3', 'o4')).toEqual(['g1', 'g1', 'g1']);
  });

  test('twice on a text box in a group, typed in and finished, leaves the group to be dragged or deleted whole', async ({ page }) => {
    await page.mouse.dblclick(...(await pointOnScreen(page, 150, 152)));
    await page.keyboard.press('End');
    await page.keyboard.type('!');
    await page.keyboard.press('Escape');
    await expect(page.locator('.op-text-editor')).toHaveCount(0);

    await dragOnPage(page, [[130, 152], [160, 192]], { command: true });
    let after = await saved(page);
    expect([at(after, 'o2'), at(after, 'o3'), at(after, 'o4')]).toEqual([[130, 160], [150, 180], [140, 255]]);

    await page.keyboard.press('Backspace');
    await expect(objects(page)).toHaveCount(8);
    after = await saved(page);
    expect(after.map((object) => object.id)).toEqual(['o1', 'o5', 'o6', 'o7', 'o8', 'o9', 'o10', 'o11']);
  });

  test('twice on a text box that was selected by its row leaves its group selected too, once the typing is finished', async ({ page }) => {
    // There are two boxes of these words. The last row is the one drawn underneath: o3.
    await layerRow(page, 'A label').last().locator('.pick').click();
    await expectSelected(page, 'o3');
    await page.mouse.dblclick(...(await pointOnScreen(page, 150, 152)));
    await expect(page.locator('.op-text-editor')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expectSelected(page, 'o2', 'o3', 'o4');
  });

  test('with Shift adds the whole group to what is selected, and again takes the whole group out', async ({ page }) => {
    await clickAt(page, 100, 60);
    await expectSelected(page, 'o1');
    await clickAt(page, 240, 190, ['Shift']);
    await expectSelected(page, 'o1', 'o2', 'o3', 'o4');
    // Taken out by another member than the one that brought it in.
    await clickAt(page, 150, 152, ['Shift']);
    await expectSelected(page, 'o1');
  });
});

test.describe('a box, and Select All', () => {
  test('a box that touches one member selects its whole group, and Esc puts the selection back', async ({ page }) => {
    // Across the bottom-right corner of the first box, and nothing else.
    await dragOnPage(page, [[290, 170], [250, 190]], { release: false });
    await expectSelected(page, 'o2', 'o3', 'o4');
    await page.keyboard.press('Escape');
    await expectSelected(page);

    await dragOnPage(page, [[290, 170], [250, 190]]);
    await expectSelected(page, 'o2', 'o3', 'o4');
  });

  test('a box leaves a locked member out of the group it selects', async ({ page }) => {
    await dragOnPage(page, [[60, 300], [110, 340]]);
    await expectSelected(page, 'o5', 'o6');
  });

  test('Command-A selects every group whole, but for a locked member', async ({ page }) => {
    await page.keyboard.press('Meta+a');
    await expectSelected(page, 'o1', 'o2', 'o3', 'o4', 'o5', 'o6', 'o8', 'o9', 'o10', 'o11');
  });
});

test.describe('a drag of one member', () => {
  test('moves the whole group, as one step, and leaves everything else where it was', async ({ page }) => {
    await dragOnPage(page, [[240, 190], [270, 230]], { command: true });
    await expectSelected(page, 'o2', 'o3', 'o4');
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Move (⌘Z)');

    const after = await saved(page);
    expect([at(after, 'o2'), at(after, 'o3'), at(after, 'o4')]).toEqual([[130, 160], [150, 180], [140, 255]]);
    for (const id of ['o1', 'o5', 'o8', 'o10', 'o11']) expect(at(after, id), id).toEqual(at(lesson.pages[0]!.objects, id));

    await page.keyboard.press('Meta+z');
    await expect(undoButton(page)).toBeDisabled();
    expect((await saved(page)).map((object) => JSON.stringify(object))).toEqual(lesson.pages[0]!.objects.map((object) => JSON.stringify(object)));
  });

  test('leaves a locked member where it is', async ({ page }) => {
    await dragOnPage(page, [[160, 355], [180, 395]], { command: true });
    const after = await saved(page);
    expect([at(after, 'o5'), at(after, 'o6'), at(after, 'o7')]).toEqual([[120, 360], [260, 370], [360, 320]]);
    expect(groupsOf(after, 'o5', 'o6', 'o7')).toEqual(['g2', 'g2', 'g2']);
  });

  test('is nudged together by the arrow keys too', async ({ page }) => {
    await clickAt(page, 240, 190);
    await page.keyboard.press('Shift+ArrowRight');
    const after = await saved(page);
    expect([at(after, 'o2'), at(after, 'o3'), at(after, 'o4')]).toEqual([[110, 120], [130, 140], [120, 215]]);
  });
});

test.describe('a row in the layers panel', () => {
  test('selects the one member it is the row of, which shows its handles and is dragged by itself', async ({ page }) => {
    // There are two boxes of these words. The first row is the one drawn on top: the copy, o9.
    await layerRow(page, 'A label').first().locator('.pick').click();
    await expectSelected(page, 'o9');
    await expect(handles(page)).not.toHaveCount(0);

    await dragOnPage(page, [[400, 152], [400, 172]], { command: true });
    await expectSelected(page, 'o9');
    const after = await saved(page);
    expect([at(after, 'o8'), at(after, 'o9'), at(after, 'o10')]).toEqual([[360, 120], [380, 160], [370, 215]]);
    expect(groupsOf(after, 'o8', 'o9', 'o10')).toEqual(['g3', 'g3', 'g3']);
  });

  test('lets one member be deleted, which leaves the rest a group, and then another, which leaves none', async ({ page }) => {
    await layerRow(page, 'Ellipse').locator('.pick').click();
    await expectSelected(page, 'o5');
    await page.keyboard.press('Backspace');
    await expect(objects(page)).toHaveCount(10);
    // The line and the locked box are still grouped: a click on the line cannot select a locked box, but the file says so.
    let after = await saved(page);
    expect(groupsOf(after, 'o6', 'o7')).toEqual(['g2', 'g2']);

    await layerRow(page, 'Line').locator('.pick').click();
    await page.keyboard.press('Backspace');
    after = await saved(page);
    expect(byId(after, 'o7')).not.toHaveProperty('group');

    // One step each: the second undo brings the ellipse back, and the group with it.
    await page.keyboard.press('Meta+z');
    await page.keyboard.press('Meta+z');
    await expect(undoButton(page)).toBeDisabled();
    await clickAt(page, 160, 355);
    await expectSelected(page, 'o5', 'o6');
  });
});

test.describe('Group and Ungroup', () => {
  const arrange = (page: Page): Locator => page.getByRole('region', { name: 'Arrange' });
  const group = (page: Page): Locator => arrange(page).getByRole('button', { name: 'Group', exact: true });
  const ungroup = (page: Page): Locator => arrange(page).getByRole('button', { name: 'Ungroup', exact: true });

  test('the Group button makes one group of two objects, which a click then selects together, as one step', async ({ page }) => {
    await clickAt(page, 100, 60);
    await expect(group(page)).toBeDisabled();
    await expect(group(page)).toHaveAttribute('title', 'Select two or more objects to group them');
    await expect(ungroup(page)).toBeDisabled();

    await clickAt(page, 160, 490, ['Shift']);
    await expect(group(page)).toHaveAttribute('title', 'Group (⌘G)');
    await group(page).click();
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Group (⌘Z)');
    await expectSelected(page, 'o1', 'o11');
    // They are one group now, so there is nothing more to group, and something to ungroup.
    await expect(group(page)).toBeDisabled();
    await expect(ungroup(page)).toBeEnabled();

    await clickAt(page, 300, 600);
    await clickAt(page, 100, 60);
    await expectSelected(page, 'o1', 'o11');
    expect(groupsOf(await saved(page), 'o1', 'o11')).toEqual(['g5', 'g5']);

    await page.keyboard.press('Meta+z');
    await expect(undoButton(page)).toBeDisabled();
  });

  test('the Ungroup button takes every member out of the group, and each is then selected by itself', async ({ page }) => {
    await clickAt(page, 240, 190);
    await expect(group(page)).toBeDisabled();
    await expect(ungroup(page)).toHaveAttribute('title', 'Ungroup (⇧⌘G)');
    await ungroup(page).click();
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Ungroup (⌘Z)');
    // What was selected stays selected, and can be grouped again.
    await expectSelected(page, 'o2', 'o3', 'o4');
    await expect(ungroup(page)).toBeDisabled();
    await expect(group(page)).toBeEnabled();

    await clickAt(page, 240, 190);
    await expectSelected(page, 'o2');
    const after = await saved(page);
    for (const id of ['o2', 'o3', 'o4']) expect(byId(after, id), id).not.toHaveProperty('group');
    expect(groupsOf(after, 'o8', 'o9', 'o10')).toEqual(['g3', 'g3', 'g3']);
  });

  test('Command-G groups things already in groups into one, and Shift-Command-G ungroups it', async ({ page }) => {
    await clickAt(page, 240, 190);
    await clickAt(page, 500, 190, ['Shift']);
    await clickAt(page, 100, 60, ['Shift']);
    await expectSelected(page, 'o1', 'o2', 'o3', 'o4', 'o8', 'o9', 'o10');
    await page.keyboard.press('Meta+g');
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Group (⌘Z)');
    let after = await saved(page);
    expect(groupsOf(after, 'o1', 'o2', 'o3', 'o4', 'o8', 'o9', 'o10')).toEqual(['g5', 'g5', 'g5', 'g5', 'g5', 'g5', 'g5']);

    await clickAt(page, 300, 600);
    await clickAt(page, 100, 60);
    await expectSelected(page, 'o1', 'o2', 'o3', 'o4', 'o8', 'o9', 'o10');
    await page.keyboard.press('Shift+Meta+g');
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Ungroup (⌘Z)');
    after = await saved(page);
    expect(after.filter((object) => object.group !== undefined).map((object) => object.id)).toEqual(['o5', 'o6', 'o7', 'o11']);
  });

  test('grouping takes in a locked member of a group one of the objects is in, and leaves it out of what is selected', async ({ page }) => {
    await clickAt(page, 160, 355);
    await clickAt(page, 100, 60, ['Shift']);
    await page.keyboard.press('Meta+g');
    await expectSelected(page, 'o1', 'o5', 'o6');
    const after = await saved(page);
    expect(groupsOf(after, 'o1', 'o5', 'o6', 'o7')).toEqual(['g5', 'g5', 'g5', 'g5']);
    expect(byId(after, 'o7')).toMatchObject({ locked: true, x: 360, y: 320 });
  });

  test('one member selected by its row can be taken out of what is grouped by ungrouping, which ungroups them all', async ({ page }) => {
    await layerRow(page, 'Ellipse').locator('.pick').click();
    await expectSelected(page, 'o5');
    await expect(group(page)).toBeDisabled();
    await ungroup(page).click();
    const after = await saved(page);
    for (const id of ['o5', 'o6', 'o7']) expect(byId(after, id), id).not.toHaveProperty('group');
  });

  // That the keys do nothing while teaching is held by the keymap's own test,
  // in tests/unit/keymap.test.ts. Nothing is selected while teaching, so there
  // is no group here that a key let through could be seen to act on.
  test('Shift-Command-G does not ungroup while a text box in the group is being typed in', async ({ page }) => {
    await page.mouse.dblclick(...(await pointOnScreen(page, 150, 152)));
    await expect(page.locator('.op-text-editor')).toHaveCount(1);
    await expectSelected(page, 'o3');
    await page.keyboard.press('Shift+Meta+g');
    // Still being typed in, and nothing has changed in the lesson.
    await expect(page.locator('.op-text-editor')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(undoButton(page)).toBeDisabled();
    expect(groupsOf(await saved(page), 'o2', 'o3', 'o4')).toEqual(['g1', 'g1', 'g1']);
  });
});

test.describe('copies of a group', () => {
  test('pasted, are selected and are a group of their own, apart from the one they were copied from', async ({ page }) => {
    await clickAt(page, 240, 190);
    await page.keyboard.press('ControlOrMeta+c');
    await page.keyboard.press('ControlOrMeta+v');
    await expect(objects(page)).toHaveCount(14);
    await expectSelected(page, 'o12', 'o13', 'o14');

    // A click on the original selects the original, and one on the copy the copy.
    await clickAt(page, 105, 125);
    await expectSelected(page, 'o2', 'o3', 'o4');
    await clickAt(page, 268, 208);
    await expectSelected(page, 'o12', 'o13', 'o14');

    const after = await saved(page);
    expect(groupsOf(after, 'o2', 'o3', 'o4', 'o12', 'o13', 'o14')).toEqual(['g1', 'g1', 'g1', 'g5', 'g5', 'g5']);
  });

  test('duplicated with Command-D, are selected and are a group of their own', async ({ page }) => {
    await clickAt(page, 240, 190);
    await page.keyboard.press('Meta+d');
    await expectSelected(page, 'o12', 'o13', 'o14');
    expect(groupsOf(await saved(page), 'o12', 'o13', 'o14')).toEqual(['g5', 'g5', 'g5']);
  });

  test('dragged off with Option held, are selected and are a group of their own', async ({ page }) => {
    await page.keyboard.down('Alt');
    await dragOnPage(page, [[240, 190], [240, 290]], { command: true });
    await page.keyboard.up('Alt');
    await expect(objects(page)).toHaveCount(14);
    await expectSelected(page, 'o12', 'o13', 'o14');

    const after = await saved(page);
    expect([at(after, 'o2'), at(after, 'o12'), at(after, 'o13'), at(after, 'o14')]).toEqual([[100, 120], [100, 220], [120, 240], [110, 315]]);
    expect(groupsOf(after, 'o2', 'o12', 'o13', 'o14')).toEqual(['g1', 'g5', 'g5', 'g5']);
  });

  test('cut and pasted back, are where they were, in a group of their own', async ({ page }) => {
    await clickAt(page, 240, 190);
    await page.keyboard.press('ControlOrMeta+x');
    await expect(objects(page)).toHaveCount(8);
    await page.keyboard.press('ControlOrMeta+v');
    await expectSelected(page, 'o12', 'o13', 'o14');
    const after = await saved(page);
    expect([at(after, 'o12'), at(after, 'o13'), at(after, 'o14')]).toEqual([[100, 120], [120, 140], [110, 215]]);
    expect(groupsOf(after, 'o12', 'o13', 'o14')).toEqual(['g5', 'g5', 'g5']);
  });
});

test.describe('deleting a group', () => {
  test('takes every member a click selected, as one step', async ({ page }) => {
    await clickAt(page, 240, 190);
    await page.keyboard.press('Backspace');
    await expect(objects(page)).toHaveCount(8);
    await page.keyboard.press('Meta+z');
    await expect(objects(page)).toHaveCount(11);
    await expect(undoButton(page)).toBeDisabled();
  });
});

test.describe('while teaching, a drag of one member', () => {
  const element = (page: Page, id: string): Locator => page.locator(`[data-object-id="${id}"]`);
  const shownMoved = (page: Page, id: string): Promise<string> => element(page, id).evaluate((drawn: HTMLElement) => drawn.style.translate);
  const movedInClass = (all: readonly LessonObject[], ...ids: string[]): Array<[number, number] | undefined> => ids.map((id) => byId(all, id).movedInClass);

  test.beforeEach(async ({ page }) => {
    await teach(page);
  });

  test('moves the group for the class, as one step, and leaves its ink, which is not moved in class', async ({ page }) => {
    await dragOnPage(page, [[240, 190], [270, 230]], { release: false });
    // What shows is what letting go would save: the box and its words together, and the stroke where it is.
    expect(await shownMoved(page, 'o2')).not.toBe('');
    expect(await shownMoved(page, 'o3')).toBe(await shownMoved(page, 'o2'));
    expect(await shownMoved(page, 'o4')).toBe('');
    await page.mouse.up();
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Move (⌘Z)');

    const after = await saved(page);
    expect(movedInClass(after, 'o2', 'o3', 'o4')).toEqual([[30, 40], [30, 40], undefined]);
    // Where each was prepared is as it was.
    expect([at(after, 'o2'), at(after, 'o3'), at(after, 'o4')]).toEqual([[100, 120], [120, 140], [110, 215]]);

    await page.keyboard.press('Meta+z');
    await expect(undoButton(page)).toBeDisabled();
  });

  test('leaves a locked member where it is, and a drag that starts on it moves nothing', async ({ page }) => {
    await dragOnPage(page, [[160, 355], [180, 395]]);
    let after = await saved(page);
    expect(movedInClass(after, 'o5', 'o6', 'o7')).toEqual([[20, 40], [20, 40], undefined]);

    await dragOnPage(page, [[420, 355], [440, 395]]);
    after = await saved(page);
    expect(movedInClass(after, 'o5', 'o6', 'o7')).toEqual([[20, 40], [20, 40], undefined]);
  });

  test('adds to how far the group was moved already, and Reset Page puts it all back', async ({ page }) => {
    // The copy's box is drawn where it was dragged to in class: 24 across and 18 down from where it was prepared.
    await dragOnPage(page, [[524, 208], [534, 218]]);
    const after = await saved(page);
    expect(movedInClass(after, 'o8', 'o9', 'o10')).toEqual([[34, 28], [34, 28], undefined]);

    await page.locator('.strip').getByRole('button', { name: 'Reset page for the next class', exact: true }).click();
    expect((await saved(page)).some((object) => 'movedInClass' in object)).toBe(false);
  });

  test('stops the whole group at the page’s edge together, so that its members stay as they were to each other', async ({ page }) => {
    await dragOnPage(page, [[240, 190], [-200, 190]]);
    const after = await saved(page);
    const [box, words] = movedInClass(after, 'o2', 'o3');
    expect(box).toEqual(words);
    expect(box![0]).toBeLessThan(0);
    expect(box![0]).toBeGreaterThan(-440);
  });

  test('is dropped by Esc with nothing changed', async ({ page }) => {
    await dragOnPage(page, [[240, 190], [270, 230]], { release: false });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect([await shownMoved(page, 'o2'), await shownMoved(page, 'o3')]).toEqual(['', '']);
    await expect(undoButton(page)).toBeDisabled();
  });
});

test('while teaching, a member that is not showing is moved with its group, to be where the group is when it is shown', async ({ page }) => {
  const file = await groupsLessonFile();
  Object.assign(file.lesson.pages[0]!.objects.find((object) => object.id === 'o3')!, { hidden: true });
  await openLessonFile(page, 'Groups', writeLessonFile(file));
  await teach(page);
  await dragOnPage(page, [[240, 190], [270, 230]]);
  const after = await saved(page);
  expect([byId(after, 'o2').movedInClass, byId(after, 'o3').movedInClass]).toEqual([[30, 40], [30, 40]]);
});

/**
 * A group draws nothing, so neither the picture of a page nor the list of
 * what is on it can tell that a saved group has been lost or changed. These
 * are the damage tests for the fixture of groups: each opens the saved file
 * with one thing wrong and requires a click to select something different.
 */
test.describe('the saved fixture of groups', () => {
  const fixture = fixtures.find((each) => each.name === 'groups')!;

  /** Opens the fixture as it was saved, with a change made to the objects on its page. */
  async function openDamaged(page: Page, change: (all: LessonObject[]) => void): Promise<void> {
    const file = readLessonFile(new Uint8Array(readFileSync(fixture.path)));
    change(file.lesson.pages[0]!.objects);
    await openLessonFile(page, 'Groups', writeLessonFile(file));
    await expect(objects(page)).toHaveCount(11);
  }

  test('opens with its groups: a click on a member selects the group it was saved in', async ({ page }) => {
    await openDamaged(page, () => {});
    await clickAt(page, 240, 190);
    await expectSelected(page, 'o2', 'o3', 'o4');
    await clickAt(page, 500, 190);
    await expectSelected(page, 'o8', 'o9', 'o10');
  });

  test('with one member’s group taken off, a click on the group leaves that member out', async ({ page }) => {
    await openDamaged(page, (all) => {
      delete byId(all, 'o3').group;
    });
    await clickAt(page, 240, 190);
    await expectSelected(page, 'o2', 'o4');
  });

  test('with one member put in another group, a click on either group selects it there', async ({ page }) => {
    await openDamaged(page, (all) => {
      byId(all, 'o4').group = 'g3';
    });
    await clickAt(page, 240, 190);
    await expectSelected(page, 'o2', 'o3');
    await clickAt(page, 500, 190);
    await expectSelected(page, 'o4', 'o8', 'o9', 'o10');
  });

  test('with a copy given the group it was copied from, the two are one group', async ({ page }) => {
    await openDamaged(page, (all) => {
      for (const id of ['o8', 'o9', 'o10']) byId(all, id).group = 'g1';
    });
    await clickAt(page, 240, 190);
    await expectSelected(page, 'o2', 'o3', 'o4', 'o8', 'o9', 'o10');
  });

  test('with the lock taken off a member, a click on its group selects it too', async ({ page }) => {
    await openDamaged(page, (all) => {
      delete byId(all, 'o7').locked;
    });
    await clickAt(page, 160, 355);
    await expectSelected(page, 'o5', 'o6', 'o7');
  });
});
