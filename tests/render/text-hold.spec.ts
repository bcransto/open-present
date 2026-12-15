import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { Lesson, LessonObject, ShapeObject, TextObject } from '../../src/format';
import { fakeDisk, readDiskFile, saveToDisk } from './helpers/disk';
import { dragOnPage, openLessonFile, pointOnScreen, selectedIds, setField, sheet, teach, wordsOf } from './helpers/page';

/**
 * A text box is as wide as it was made, and takes a press only where its
 * words are. The empty part of its box is passed through: to whatever is
 * under it, or to the page. So short labels can stand side by side, and a
 * button under the empty half of a label can be pressed.
 *
 * Where a text box is held is the model's to say (`holdOf`), and its unit
 * tests hold the rule. These hold that the page keeps it: with the Select
 * tool, the Text tool, a box dragged to select, and while teaching.
 */

/**
 * One page, everything in the top of it.
 *
 *   o1  a button 100 by 60 from (260, 130), under the empty part of o2. It shows o5.
 *   o2  "Label", in a box 306 wide from (100, 150): its words end before 160 across
 *   o3  "Right", set to the right of a box 306 wide from (100, 300): its words begin after 340 across
 *   o4  "Down", in a box 200 wide turned a quarter turn about (500, 400): it runs down the page to 600, and its words end before 460
 *   o5  "Answer", which hugs its words, hidden at the start
 */
function lesson(): Lesson {
  const words = { fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Holding',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 260, y: 130, width: 100, height: 60, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5, onTap: { toggle: ['o5'] } },
          { id: 'o2', type: 'text', layer: 'middle', z: 1, x: 100, y: 150, width: 306, text: 'Label', ...words },
          { id: 'o3', type: 'text', layer: 'middle', z: 2, x: 100, y: 300, width: 306, text: 'Right', ...words, align: 'right' },
          { id: 'o4', type: 'text', layer: 'middle', z: 3, x: 500, y: 400, width: 200, text: 'Down', ...words, rotation: 90 },
          { id: 'o5', type: 'text', layer: 'middle', z: 4, x: 100, y: 500, width: 60, autoWidth: true, text: 'Answer', ...words, hidden: true },
        ] as LessonObject[],
      },
    ],
  };
}

const element = (page: Page, id: string): Locator => page.locator(`[data-object-id="${id}"]`);
const arrange = (page: Page): Locator => page.getByRole('region', { name: 'Arrange' });

/** Clicks the page at a point, in points. */
async function clickAt(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.click(...(await pointOnScreen(page, x, y)));
}

/** Saves the lesson in the window, to the file it was opened from, and gives back an object of its page. */
async function saved<T extends LessonObject>(page: Page, id: string): Promise<T> {
  await saveToDisk(page);
  const { lesson } = readLessonFile((await readDiskFile(page, 'Holding.op'))!);
  return lesson.pages[0]!.objects.find((each) => each.id === id) as T;
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Holding', writeLessonFile({ lesson: lesson(), assets: new Map() }));
  await expect(page.locator('.op-object')).toHaveCount(5);
});

test.describe('the Select tool, while preparing', () => {
  test('picks a text box up by its words, and not by the empty part of its box', async ({ page }) => {
    await clickAt(page, 120, 161);
    expect(await selectedIds(page)).toEqual(['o2']);
    await page.keyboard.press('Escape');
    // Inside the box, well to the right of the word, with nothing under it: a click on the page.
    await clickAt(page, 390, 161);
    expect(await selectedIds(page)).toEqual([]);
  });

  test('passes a press on the empty part through even when the box is selected', async ({ page }) => {
    await clickAt(page, 120, 161);
    expect(await selectedIds(page)).toEqual(['o2']);
    // The same place as before: the box is selected and shows its outline there, and the press is still the page's.
    await clickAt(page, 390, 161);
    expect(await selectedIds(page)).toEqual([]);
  });

  test('picks up and drags what is under the empty part of a text box', async ({ page }) => {
    // The button is under the label's box, to the right of its word.
    await clickAt(page, 300, 161);
    expect(await selectedIds(page)).toEqual(['o1']);
    await dragOnPage(page, [[300, 161], [300, 261]], { command: true });
    expect(await saved<ShapeObject>(page, 'o1')).toMatchObject({ x: 260, y: 230 });
    expect(await saved<TextObject>(page, 'o2')).toMatchObject({ x: 100, y: 150 });
  });

  test('drags a text box by its words', async ({ page }) => {
    await dragOnPage(page, [[120, 161], [150, 211]], { command: true });
    expect(await saved<TextObject>(page, 'o2')).toMatchObject({ x: 130, y: 200 });
  });

  test('goes by where the words are in a box set to the right, and in a turned one', async ({ page }) => {
    // Set to the right: the left of the box is the empty part.
    await clickAt(page, 120, 311);
    expect(await selectedIds(page)).toEqual([]);
    await clickAt(page, 390, 311);
    expect(await selectedIds(page)).toEqual(['o3']);
    await page.keyboard.press('Escape');
    // Turned a quarter turn, the box runs down the page from 400 to 600, and its words are at the top of that.
    await clickAt(page, 490, 550);
    expect(await selectedIds(page)).toEqual([]);
    await clickAt(page, 490, 415);
    expect(await selectedIds(page)).toEqual(['o4']);
  });

  test('picks a box that hugs its words up anywhere in it', async ({ page }) => {
    const box = (await element(page, 'o5').boundingBox())!;
    for (const across of [0.1, 0.5, 0.9]) {
      await page.keyboard.press('Escape');
      await page.mouse.click(box.x + box.width * across, box.y + box.height / 2);
      expect(await selectedIds(page), `${across} of the way across`).toEqual(['o5']);
    }
  });

  test('a double-click on the words types in the box, and one on the empty part does not', async ({ page }) => {
    await page.mouse.dblclick(...(await pointOnScreen(page, 390, 161)));
    await expect(page.locator('.op-text-editor')).toHaveCount(0);
    await page.mouse.dblclick(...(await pointOnScreen(page, 120, 161)));
    await expect(page.locator('.op-text-editor')).toHaveText('Label');
  });

  test('shows a selected text box at its full width, with handles that work as before', async ({ page }) => {
    await clickAt(page, 120, 161);
    const points = (await sheet(page).boundingBox())!.width / 612;
    // Its outline is the box's, all 306 points of it.
    expect((await element(page, 'o2').boundingBox())!.width / points).toBeCloseTo(306, 0);
    await expect(arrange(page).getByLabel('W', { exact: true })).toHaveValue('306');
    // Its right handle is at the right edge of the box, far from the word, and a drag of it sets the width.
    const handle = (await page.locator('[data-handle="right"]').boundingBox())!;
    const [edge] = await pointOnScreen(page, 406, 161);
    expect(handle.x + handle.width / 2).toBeCloseTo(edge, 0);
    await dragOnPage(page, [[406, 161], [300, 161]]);
    expect(await saved<TextObject>(page, 'o2')).toMatchObject({ x: 100, width: 200 });
  });
});

test.describe('a box dragged to select', () => {
  test('takes a text box that it touches the words of, and passes over one it touches only the empty part of', async ({ page }) => {
    // To the right of the button, inside the label's box.
    await dragOnPage(page, [[370, 110], [400, 200]]);
    expect(await selectedIds(page)).toEqual([]);
    await dragOnPage(page, [[90, 110], [130, 200]]);
    expect(await selectedIds(page)).toEqual(['o2']);
  });

  test('goes by the words of a box set to the right', async ({ page }) => {
    await dragOnPage(page, [[90, 290], [200, 330]]);
    expect(await selectedIds(page)).toEqual([]);
    await dragOnPage(page, [[380, 290], [420, 330]]);
    expect(await selectedIds(page)).toEqual(['o3']);
  });
});

test.describe('the Text tool', () => {
  test('types in a box when its words are clicked, and starts a new box when its empty part is', async ({ page }) => {
    await page.keyboard.press('t');
    await clickAt(page, 120, 161);
    await expect(page.locator('.op-text-editor')).toHaveText('Label');
    await page.keyboard.press('Escape');

    await page.keyboard.press('t');
    await clickAt(page, 380, 161);
    await expect(page.locator('.op-text-editor')).toHaveText('');
    await page.keyboard.type('Beside');
    await page.keyboard.press('Escape');
    await expect(page.locator('.op-object')).toHaveCount(6);
    // The new box begins where it was clicked, inside the box of the label, which is as it was.
    expect((await saved<TextObject>(page, 'o6')).x).toBeCloseTo(380, 0);
    expect(await saved<TextObject>(page, 'o2')).toMatchObject({ x: 100, width: 306, text: 'Label' });
  });

  test('puts short labels side by side on one line, each to be picked up by itself', async ({ page }) => {
    // An empty stretch of the page, a third of the way down.
    for (const [across, label] of [[100, 'One'], [200, 'Two'], [300, 'Three']] as const) {
      await page.keyboard.press('t');
      await clickAt(page, across, 250);
      await page.keyboard.type(label);
      await page.keyboard.press('Escape');
      await expect(page.locator('.op-text-editor')).toHaveCount(0);
    }
    await expect(page.locator('.op-object')).toHaveCount(8);
    const [one, two, three] = [await saved<TextObject>(page, 'o6'), await saved<TextObject>(page, 'o7'), await saved<TextObject>(page, 'o8')];
    expect([one.text, two.text, three.text]).toEqual(['One', 'Two', 'Three']);
    // On one line, each where it was clicked, and each still half the page wide: they overlap, and that is no matter.
    expect(new Set([one.y, two.y, three.y]).size).toBe(1);
    expect([one.x, two.x, three.x].map(Math.round)).toEqual([100, 200, 300]);
    expect([one.width, two.width, three.width]).toEqual([306, 306, 306]);

    for (const [across, id] of [[110, 'o6'], [210, 'o7'], [310, 'o8']] as const) {
      await page.keyboard.press('Escape');
      await clickAt(page, across, 250);
      expect(await selectedIds(page)).toEqual([id]);
    }
  });
});

test.describe('while teaching', () => {
  test('a button under the empty part of a text box is tapped', async ({ page }) => {
    await teach(page);
    await expect(element(page, 'o5')).toBeHidden();
    await clickAt(page, 300, 161);
    await expect(element(page, 'o5')).toBeVisible();
  });

  test('a drag on the empty part of a text box does not move it, and a drag on its words does', async ({ page }) => {
    await teach(page);
    const before = (await element(page, 'o2').boundingBox())!;
    // To the right of the button, inside the label's box: nothing is there to be dragged.
    await dragOnPage(page, [[380, 161], [380, 221]]);
    expect((await element(page, 'o2').boundingBox())!.y).toBeCloseTo(before.y, 1);
    expect(await saved<TextObject>(page, 'o2')).not.toHaveProperty('movedInClass');

    await dragOnPage(page, [[120, 161], [120, 221]]);
    expect((await saved<TextObject>(page, 'o2')).movedInClass).toEqual([0, 60]);
  });

  test('a drag that starts on what is under the empty part moves that, and leaves the text box', async ({ page }) => {
    await teach(page);
    await dragOnPage(page, [[300, 161], [300, 231]]);
    expect((await saved<ShapeObject>(page, 'o1')).movedInClass).toEqual([0, 70]);
    expect(await saved<TextObject>(page, 'o2')).not.toHaveProperty('movedInClass');
  });
});

test('what takes a press is the hold the page lays over the words, and nothing else of a text box', async ({ page }) => {
  // The box is the size it was, for whatever goes by its size. Its hold is as wide as its words, and as deep as the box.
  const box = (await element(page, 'o2').boundingBox())!;
  const hold = (await wordsOf(element(page, 'o2')).boundingBox())!;
  expect(hold.x).toBeCloseTo(box.x, 0);
  expect(hold.height).toBeCloseTo(box.height, 0);
  expect(hold.width).toBeLessThan(box.width / 4);
  // Set to the right, the hold is at the right of its box.
  const right = (await element(page, 'o3').boundingBox())!;
  const held = (await wordsOf(element(page, 'o3')).boundingBox())!;
  expect(held.x + held.width).toBeCloseTo(right.x + right.width, 0);
  expect(held.width).toBeLessThan(right.width / 4);
  // A typed width narrower than the words leaves the hold no wider than the box.
  await clickAt(page, 120, 161);
  await setField(arrange(page).getByLabel('W', { exact: true }), '20');
  const narrow = (await element(page, 'o2').boundingBox())!;
  expect((await wordsOf(element(page, 'o2')).boundingBox())!.width).toBeLessThanOrEqual(narrow.width + 0.5);
});
