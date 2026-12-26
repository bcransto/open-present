import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { strToU8 } from 'fflate';
import { addAsset, readLessonFile, writeLessonFile } from '../../src/format';
import type { AssetMap, ImageObject, Lesson, LessonFile, ShapeObject, TextObject } from '../../src/format';
import { quartersPng } from '../helpers/picture-files';
import {
  diskCalls,
  fakeDisk,
  folderAccessAfterReload,
  folderFiles,
  folderQuestions,
  holdNextRead,
  readIsHeld,
  readDiskFile,
  readFolderFile,
  releaseRead,
  removeFromFolder,
  setDisk,
  writeFolderFile,
} from './helpers/disk';
import { counter, layers, lessonName, library, openLessonFile, pointOnScreen, selectedIds, teach, undoButton } from './helpers/page';

/**
 * The library: a folder of saved objects, each a lesson file of one page.
 * Chrome's window for choosing a folder cannot be driven from a test, so a
 * stand-in chooses one in the browser's private file system. Listing,
 * reading, writing and deleting in it are the app's real code on real files.
 */

const FOLDER = 'OpenPresent Library';

/**
 * Two pages. On the first: a button `o1` that shows its hidden answer `o2`,
 * a box `o3` grouped with its words `o4`, and a picture `o5`. The second is
 * empty. Everything is in the top half of the page, which is all of a
 * portrait page that shows in the window without scrolling.
 */
async function shelfLesson(): Promise<LessonFile> {
  const assets: AssetMap = new Map();
  const quarters = await addAsset(assets, quartersPng(), 'png');
  const look = { fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
  const words = { fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  const lesson: Lesson = {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Shelf',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 100, y: 100, width: 120, height: 50, ...look, label: 'Reveal', onTap: { toggle: ['o2'] } },
          { id: 'o2', type: 'text', layer: 'middle', z: 1, x: 300, y: 110, width: 100, autoWidth: true, text: 'The answer', ...words, hidden: true },
          { id: 'o3', type: 'shape', layer: 'middle', z: 2, shape: 'rect', x: 100, y: 200, width: 120, height: 50, ...look, label: 'Box', group: 'g1' },
          { id: 'o4', type: 'text', layer: 'middle', z: 3, x: 240, y: 210, width: 100, autoWidth: true, text: 'Boxed words', ...words, group: 'g1' },
          { id: 'o5', type: 'image', layer: 'middle', z: 4, x: 100, y: 300, width: 80, height: 60, asset: quarters },
        ],
      },
      { id: 'p2', size: [612, 792], background: null, objects: [] },
    ],
  };
  return { lesson, assets };
}

const libraryButton = (page: Page): Locator => page.locator('header').getByRole('button', { name: 'Library', exact: true });
/** An item of the library, by its name: what is clicked or dragged to place it. */
const item = (page: Page, name: string): Locator => library(page).getByRole('button', { name, exact: true });
/** The names in the panel, in order, of items and of files that are none. */
const names = (page: Page): Promise<string[]> => library(page).locator('.item .name').allTextContents();
const notice = (page: Page): Locator => page.getByRole('alert');
/** The objects on the page in view, and not those in the panel's pictures. */
const onPage = (page: Page): Locator => page.locator('.op-page .op-object');

/** Has the window look at the folder again, as coming back to it from Finder does. */
const comeBack = (page: Page): Promise<void> => page.evaluate(() => void window.dispatchEvent(new Event('focus')));

/**
 * Selects objects by clicking them on the page: the first by a click, the
 * rest by Shift and a click. The layers are not there to select by while
 * the library has their place. A click on a member of a group selects it all.
 */
async function pick(page: Page, ...ids: string[]): Promise<void> {
  for (const [index, id] of ids.entries()) {
    await page.locator(`.op-page [data-object-id="${id}"]`).click({ modifiers: index === 0 ? [] : ['Shift'] });
  }
}

/** Turns to the second page, which is empty. With something selected the arrow keys would nudge it instead. */
async function secondPage(page: Page): Promise<void> {
  await page.keyboard.press('PageDown');
  await expect(counter(page)).toHaveText('2 / 2');
}

/** Opens the Library panel and chooses the stand-in folder for it. */
async function openLibrary(page: Page): Promise<void> {
  await setDisk(page, { folder: FOLDER });
  await libraryButton(page).click();
  await library(page).getByRole('button', { name: 'Choose Folder…' }).click();
  await expect(library(page).locator('.folder .name')).toHaveText(FOLDER);
}

/** Saves what is selected as an item of a name, and waits for it to be in the panel. */
async function saveSelection(page: Page, name: string): Promise<void> {
  await library(page).getByRole('button', { name: 'Save Selection…' }).click();
  await library(page).getByLabel('Name of the new item').fill(name);
  await page.keyboard.press('Enter');
  await expect(item(page, name)).toBeVisible();
}

/** The lesson an item's file holds. */
async function itemFile(page: Page, fileName: string) {
  return readLessonFile((await readFolderFile(page, FOLDER, fileName))!);
}

/** Saves the lesson in the window and reads back what was written. */
async function savedLesson(page: Page, name: string) {
  await page.keyboard.press('Escape');
  await setDisk(page, { saveAs: `${name}.op` });
  await page.keyboard.press('Meta+s');
  await expect(page.locator('header .state')).toHaveCount(0);
  return readLessonFile((await readDiskFile(page, `${name}.op`))!);
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Shelf', writeLessonFile(await shelfLesson()));
  await expect(onPage(page)).toHaveCount(5);
});

test.describe('the library’s folder', () => {
  test('is asked for when none has been chosen, and the panel takes the place of the layers until it is closed', async ({ page }) => {
    await libraryButton(page).click();
    await expect(layers(page)).toHaveCount(0);
    await expect(library(page)).toContainText('Each is a file in a folder on this Mac, which you choose once.');

    // The window closed without a choice leaves it so.
    await setDisk(page, { cancel: true });
    await library(page).getByRole('button', { name: 'Choose Folder…' }).click();
    await expect.poll(() => diskCalls(page)).toContainEqual({ window: 'folder' });
    await expect(library(page).getByRole('button', { name: 'Choose Folder…' })).toBeVisible();

    await setDisk(page, { cancel: false, folder: FOLDER });
    await library(page).getByRole('button', { name: 'Choose Folder…' }).click();
    await expect(library(page).locator('.folder .name')).toHaveText(FOLDER);
    await expect(library(page)).toContainText('Nothing here yet.');

    await libraryButton(page).click();
    await expect(library(page)).toHaveCount(0);
    await expect(layers(page)).toBeVisible();
  });

  test('is remembered when the window is opened again, and in another window', async ({ page, context }) => {
    await openLibrary(page);
    await page.reload();
    await libraryButton(page).click();
    await expect(library(page).locator('.folder .name')).toHaveText(FOLDER);
    expect(await diskCalls(page)).toEqual([]);

    const second = await context.newPage();
    await fakeDisk(second);
    await second.goto('./');
    await libraryButton(second).click();
    await expect(library(second).locator('.folder .name')).toHaveText(FOLDER);
  });

  test('has to be allowed again after Chrome is restarted, from a click, and says so plainly until it is', async ({ page }) => {
    await writeFolderFile(page, FOLDER, 'Arrow.op', await itemBytes());
    await openLibrary(page);
    await expect(item(page, 'Arrow')).toBeVisible();

    await folderAccessAfterReload(page, 'prompt');
    await page.reload();
    await libraryButton(page).click();
    await expect(library(page)).toContainText(`Chrome has to be allowed to use the folder “${FOLDER}” again.`);
    await expect(item(page, 'Arrow')).toHaveCount(0);
    // Nothing is asked until the button is pressed.
    expect(await folderQuestions(page)).toEqual([]);

    // Refused, it stays as it was, and says so.
    await setDisk(page, { folder: FOLDER, folderAnswer: 'denied' });
    await library(page).getByRole('button', { name: `Allow “${FOLDER}”` }).click();
    await expect(notice(page)).toContainText(`OpenPresent was not allowed to use the folder “${FOLDER}”.`);
    await expect(item(page, 'Arrow')).toHaveCount(0);

    // A folder that was refused is asked for again by choosing it in Chrome's own window, which allows it.
    await library(page).getByRole('button', { name: 'Choose Another Folder…' }).click();
    await expect(item(page, 'Arrow')).toBeVisible();
    expect(await folderQuestions(page)).toEqual([{ fromAClick: true }]);
  });

  test('is opened by Allow, asked from the click itself', async ({ page }) => {
    await writeFolderFile(page, FOLDER, 'Arrow.op', await itemBytes());
    await openLibrary(page);
    await folderAccessAfterReload(page, 'prompt');
    await page.reload();
    await libraryButton(page).click();
    await library(page).getByRole('button', { name: `Allow “${FOLDER}”` }).click();
    await expect(item(page, 'Arrow')).toBeVisible();
    expect(await folderQuestions(page)).toEqual([{ fromAClick: true }]);
  });

  test('says that it is being looked in while it is first read, and is not just empty', async ({ page }) => {
    await writeFolderFile(page, FOLDER, 'Arrow.op', await itemBytes());
    await openLibrary(page);
    await page.reload();
    await holdNextRead(page);
    await libraryButton(page).click();
    await expect.poll(() => readIsHeld(page)).toBe(true);
    await expect(library(page).getByRole('status')).toHaveText('Looking in the folder…');
    await expect(library(page).getByRole('button', { name: 'Choose Folder…' })).toHaveCount(0);
    await releaseRead(page);
    await expect(item(page, 'Arrow')).toBeVisible();
    await expect(library(page).getByRole('status')).toHaveCount(0);
  });

  test('says so when it has been moved or deleted, and another can be chosen', async ({ page }) => {
    await openLibrary(page);
    await removeFromFolder(page, FOLDER);
    await comeBack(page);
    await expect(library(page).getByRole('alert')).toHaveText(`The folder “${FOLDER}” could not be read. It may have been moved or deleted.`);

    await writeFolderFile(page, 'Second Library', 'Arrow.op', await itemBytes());
    await setDisk(page, { folder: 'Second Library' });
    await library(page).getByRole('button', { name: 'Choose Another Folder…' }).click();
    await expect(library(page).locator('.folder .name')).toHaveText('Second Library');
    await expect(item(page, 'Arrow')).toBeVisible();
  });

  test('is not offered while teaching', async ({ page }) => {
    await openLibrary(page);
    await teach(page);
    await expect(libraryButton(page)).toHaveCount(0);
    await expect(library(page)).toHaveCount(0);
  });
});

/** A library item made outside the app: a lesson of one page with a box on it. */
async function itemBytes(label = 'Made elsewhere'): Promise<Uint8Array> {
  const box: ShapeObject = { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 0, y: 0, width: 90, height: 40, fill: '#fdf0c4', stroke: '#c0392b', strokeWidth: 2, label };
  const lesson: Lesson = { format: 'openpresent', formatVersion: 2, title: label, pages: [{ id: 'p1', size: [91, 41], background: null, objects: [box] }] };
  return writeLessonFile({ lesson, assets: new Map() });
}

test.describe('saving to the library', () => {
  test('needs something selected, and saves it as a lesson file of one page, the size of what was saved', async ({ page }) => {
    await openLibrary(page);
    const save = library(page).getByRole('button', { name: 'Save Selection…' });
    await expect(save).toBeDisabled();

    await pick(page, 'o1', 'o2');
    await save.click();
    // It is named after the first thing in it, to be typed over.
    await expect(library(page).getByLabel('Name of the new item')).toHaveValue('Reveal');
    await page.keyboard.type('Reveal button');
    await page.keyboard.press('Enter');
    await expect(item(page, 'Reveal button')).toBeVisible();
    // Saving changes nothing in the lesson, and leaves the selection as it was.
    await expect(page.locator('header .state')).toHaveCount(0);
    expect(await selectedIds(page)).toEqual(['o1', 'o2']);

    expect(await folderFiles(page, FOLDER)).toEqual(['Reveal button.op']);
    const { lesson, warnings } = await itemFile(page, 'Reveal button.op');
    expect(warnings).toEqual([]);
    expect(lesson).toMatchObject({ formatVersion: 2, title: 'Reveal button' });
    expect(lesson.pages).toHaveLength(1);
    const [button, answer] = lesson.pages[0]!.objects as [ShapeObject, TextObject];
    expect(button).toMatchObject({ id: 'o1', x: 0, y: 0, label: 'Reveal', onTap: { toggle: ['o2'] } });
    expect(answer).toMatchObject({ id: 'o2', x: 200, y: 10, text: 'The answer', hidden: true });
    // As wide as the words reach from the button's left edge, and as tall as the button, to the whole point above with room to spare.
    expect(lesson.pages[0]!.size).toEqual([Math.ceil(200 + answer.width + 0.5), 51]);
  });

  test('keeps a line of words on one line on a page made to fit it', async ({ page }) => {
    await openLibrary(page);
    await pick(page, 'o2');
    await saveSelection(page, 'Answer');
    const { lesson } = await itemFile(page, 'Answer.op');
    const [words] = lesson.pages[0]!.objects as [TextObject];
    // One line of 18 point words is 22.5 points tall.
    expect(lesson.pages[0]!.size).toEqual([Math.ceil(words.width + 0.5), 23]);
    // Placed on a full page, where nothing could wrap it, it is the same width.
    await secondPage(page);
    await item(page, 'Answer').click();
    await expect(onPage(page)).toHaveCount(1);
    const placed = (await savedLesson(page, 'Shelf')).lesson.pages[1]!.objects[0] as TextObject;
    expect(placed.width).toBe(words.width);
  });

  test('takes a group whole, with its group, and a picture with its file', async ({ page }) => {
    await openLibrary(page);
    await pick(page, 'o3', 'o5');
    await saveSelection(page, 'Boxed');
    const { lesson, assets, warnings } = await itemFile(page, 'Boxed.op');
    expect(warnings).toEqual([]);
    const [box, words, picture] = lesson.pages[0]!.objects as [ShapeObject, TextObject, ImageObject];
    expect([box.group, words.group, picture.group]).toEqual(['g1', 'g1', undefined]);
    expect(picture).toMatchObject({ x: 0, y: 100, width: 80, height: 60 });
    expect([...assets.keys()]).toEqual([picture.asset]);
    expect(assets.get(picture.asset)).toEqual(quartersPng());
  });

  test('draws each item small in the panel, and none of what is drawn there is an object of the page', async ({ page }) => {
    await openLibrary(page);
    await pick(page, 'o3', 'o5');
    await saveSelection(page, 'Boxed');
    const picture = item(page, 'Boxed');
    await expect(picture.locator('.op-shape')).toHaveCount(1);
    await expect(picture.locator('.op-text')).toHaveText('Boxed words');
    await expect.poll(() => picture.locator('.op-image img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(page.locator('[data-object-id]')).toHaveCount(5);
  });

  test('keeps a flipped picture flipped: in the item’s file, in its small picture in the panel, and where it is placed', async ({ page }) => {
    await pick(page, 'o5');
    await page.getByRole('region', { name: 'Arrange' }).getByRole('button', { name: 'Flip left to right' }).click();
    await expect(page.locator('.op-page [data-object-id="o5"]')).toContainClass('is-mirrored-across');

    await openLibrary(page);
    await pick(page, 'o5');
    await saveSelection(page, 'Mirrored');
    const [saved] = (await itemFile(page, 'Mirrored.op')).lesson.pages[0]!.objects as [ImageObject];
    expect(saved).toMatchObject({ flipHorizontal: true });
    expect('flipVertical' in saved).toBe(false);
    // The panel draws the item with what draws a page, so its picture is mirrored the same way.
    await expect(item(page, 'Mirrored').locator('.op-image')).toContainClass('is-mirrored-across');
    await expect(item(page, 'Mirrored').locator('.op-image')).not.toContainClass('is-mirrored-down');

    await secondPage(page);
    await item(page, 'Mirrored').click();
    await expect(onPage(page)).toHaveCount(1);
    await expect(onPage(page)).toContainClass('is-mirrored-across');
    const [placed] = (await savedLesson(page, 'Shelf')).lesson.pages[1]!.objects as [ImageObject];
    expect(placed).toMatchObject({ type: 'image', flipHorizontal: true });
  });

  test('keeps a cropped picture cropped: in the item’s file, in its small picture in the panel, and where it is placed', async ({ page }) => {
    await onPage(page).and(page.locator('[data-object-id="o5"]')).dblclick();
    const handle = (await page.locator('.op-crop-handle[data-handle="right"]').boundingBox())!;
    const [x, y] = [handle.x + handle.width / 2, handle.y + handle.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 15, y, { steps: 3 });
    await page.mouse.up();
    // Opening the library is a press elsewhere, which keeps the crop.
    await openLibrary(page);
    await expect(page.locator('.op-page [data-object-id="o5"]')).toContainClass('is-cropped');
    await saveSelection(page, 'Cropped');
    const [saved] = (await itemFile(page, 'Cropped.op')).lesson.pages[0]!.objects as [ImageObject];
    expect(saved.crop).toMatchObject({ x: 0, y: 0, height: 1 });
    expect(saved.crop!.width).toBeLessThan(1);
    await expect(item(page, 'Cropped').locator('.op-image')).toContainClass('is-cropped');

    await secondPage(page);
    await item(page, 'Cropped').click();
    await expect(onPage(page)).toHaveCount(1);
    const [placed] = (await savedLesson(page, 'Shelf')).lesson.pages[1]!.objects as [ImageObject];
    expect(placed).toMatchObject({ type: 'image', width: saved.width, height: saved.height, crop: saved.crop });
  });

  test('gives the file a name a file can have', async ({ page }) => {
    await openLibrary(page);
    await pick(page, 'o3');
    await library(page).getByRole('button', { name: 'Save Selection…' }).click();
    await library(page).getByLabel('Name of the new item').fill('Halves: 1/2');
    await page.keyboard.press('Enter');
    await expect(item(page, 'Halves- 1-2')).toBeVisible();
    expect(await folderFiles(page, FOLDER)).toEqual(['Halves- 1-2.op']);
    expect((await itemFile(page, 'Halves- 1-2.op')).lesson.title).toBe('Halves- 1-2');
  });

  test('asks for a name when it is given none, and Esc gives up the naming and not the selection', async ({ page }) => {
    await openLibrary(page);
    await pick(page, 'o3');
    await library(page).getByRole('button', { name: 'Save Selection…' }).click();
    await library(page).getByLabel('Name of the new item').fill('   ');
    await page.keyboard.press('Enter');
    await expect(notice(page)).toHaveText(/Give the item a name\./);
    expect(await folderFiles(page, FOLDER)).toEqual([]);

    await page.keyboard.press('Escape');
    await expect(library(page).getByLabel('Name of the new item')).toHaveCount(0);
    // The box is in a group with its words, and a click on it selected both.
    expect(await selectedIds(page)).toEqual(['o3', 'o4']);
  });

  test('never writes over an item of the same name without asking first', async ({ page }) => {
    await openLibrary(page);
    await pick(page, 'o3');
    await saveSelection(page, 'Thing');
    const first = await readFolderFile(page, FOLDER, 'Thing.op');

    await pick(page, 'o5');
    const questions: string[] = [];
    page.once('dialog', (dialog) => {
      questions.push(dialog.message());
      void dialog.dismiss();
    });
    await library(page).getByRole('button', { name: 'Save Selection…' }).click();
    await library(page).getByLabel('Name of the new item').fill('thing');
    await page.keyboard.press('Enter');
    await expect.poll(() => questions).toEqual(['“Thing” is already in the library.\n\nReplace it?']);
    // Refused, the item is as it was, and the name is still there to change.
    expect(await readFolderFile(page, FOLDER, 'Thing.op')).toEqual(first);
    await expect(library(page).getByLabel('Name of the new item')).toHaveValue('thing');

    page.once('dialog', (dialog) => void dialog.accept());
    await page.keyboard.press('Enter');
    await expect(library(page).getByLabel('Name of the new item')).toHaveCount(0);
    expect(await folderFiles(page, FOLDER)).toEqual(['Thing.op']);
    const { lesson } = await itemFile(page, 'Thing.op');
    expect(lesson.title).toBe('Thing');
    expect(lesson.pages[0]!.objects.map((object) => object.type)).toEqual(['image']);
    await expect(item(page, 'Thing').locator('.op-image')).toHaveCount(1);
  });
});

test.describe('placing an item', () => {
  test.beforeEach(async ({ page }) => {
    await openLibrary(page);
    await pick(page, 'o1', 'o2');
    await saveSelection(page, 'Reveal button');
    await secondPage(page);
  });

  test('by a click lands where a paste would, as new objects, selected, in one step to undo', async ({ page }) => {
    await item(page, 'Reveal button').click();
    await expect(onPage(page)).toHaveCount(2);
    expect(await selectedIds(page)).toEqual(['o6', 'o7']);
    await expect(page.locator('.op-viewport')).toHaveAttribute('data-tool', 'select');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Paste/);

    // Again, and it is beside the first, as a second paste is.
    await item(page, 'Reveal button').click();
    await expect(onPage(page)).toHaveCount(4);

    const second = (await savedLesson(page, 'Shelf')).lesson.pages[1]!;
    const [button, answer, again] = second.objects as [ShapeObject, TextObject, ShapeObject];
    // The item's corner is its page's, so that is where its copy is on this one.
    expect(button).toMatchObject({ id: 'o6', x: 0, y: 0, onTap: { toggle: ['o7'] } });
    expect(answer).toMatchObject({ id: 'o7', x: 200, y: 10, hidden: true });
    expect(again).toMatchObject({ id: 'o8', x: 10, y: 10, onTap: { toggle: ['o9'] } });

    await undoButton(page).click();
    await expect(onPage(page)).toHaveCount(2);
    await undoButton(page).click();
    await expect(onPage(page)).toHaveCount(0);
  });

  test('by a drag onto the page lands with its middle where it is let go', async ({ page }) => {
    const from = (await item(page, 'Reveal button').boundingBox())!;
    // What the item holds covers from the button's left edge to the end of its answer, and is as tall as the button.
    const [, savedAnswer] = (await itemFile(page, 'Reveal button.op')).lesson.pages[0]!.objects as [ShapeObject, TextObject];
    const covered = [200 + savedAnswer.width, 50] as const;
    const to = await pointOnScreen(page, 300, 250);
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move((from.x + to[0]) / 2, (from.y + to[1]) / 2, { steps: 3 });
    await page.mouse.move(...to, { steps: 3 });
    // While it is carried, an outline of its size on the page is under the pointer, and nothing is on the page yet.
    const outline = (await page.locator('.carried-outline').boundingBox())!;
    expect(outline.x + outline.width / 2).toBeCloseTo(to[0], 0);
    expect(outline.y + outline.height / 2).toBeCloseTo(to[1], 0);
    await expect(onPage(page)).toHaveCount(0);
    await page.mouse.up();

    await expect(onPage(page)).toHaveCount(2);
    await expect(page.locator('.carried-outline')).toHaveCount(0);
    expect(await selectedIds(page)).toEqual(['o6', 'o7']);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Paste/);
    const [button, answer] = (await savedLesson(page, 'Shelf')).lesson.pages[1]!.objects as [ShapeObject, TextObject];
    expect(button.x).toBeCloseTo(300 - covered[0] / 2, 0);
    expect(button.y).toBeCloseTo(250 - covered[1] / 2, 0);
    // They keep their places among themselves, to the hundredth of a point each is put on.
    expect(answer.x - button.x).toBeCloseTo(200, 5);
    expect(answer.y - button.y).toBeCloseTo(10, 5);
    // One step, which the drag's own click did not add to.
    await undoButton(page).click();
    await expect(onPage(page)).toHaveCount(0);
  });

  test('is not placed by a drag that Esc drops, or one let go off the page', async ({ page }) => {
    const from = (await item(page, 'Reveal button').boundingBox())!;
    const start: [number, number] = [from.x + from.width / 2, from.y + from.height / 2];
    const to = await pointOnScreen(page, 300, 250);

    await page.mouse.move(...start);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 4 });
    await expect(page.locator('.carried-outline')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.carried-outline')).toHaveCount(0);
    await page.mouse.up();
    await expect(onPage(page)).toHaveCount(0);

    // Let go over the panel it came from.
    await page.mouse.move(...start);
    await page.mouse.down();
    await page.mouse.move(start[0] + 40, start[1] + 120, { steps: 4 });
    await page.mouse.up();
    await expect(page.locator('.carried-outline')).toHaveCount(0);
    await expect(onPage(page)).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('is not placed when a drag is dropped with Esc and the pointer is let go back on the item', async ({ page }) => {
    const from = (await item(page, 'Reveal button').boundingBox())!;
    const start: [number, number] = [from.x + from.width / 2, from.y + from.height / 2];
    await page.mouse.move(...start);
    await page.mouse.down();
    await page.mouse.move(start[0] + 30, start[1] + 10, { steps: 3 });
    await expect(page.locator('.carried-outline')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await page.mouse.move(...start, { steps: 3 });
    await page.mouse.up();
    await expect(page.locator('.carried-outline')).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
    await expect(onPage(page)).toHaveCount(0);
    // The next plain click places it, as ever.
    await item(page, 'Reveal button').click();
    await expect(onPage(page)).toHaveCount(2);
  });

  test('is not placed by a drag that a turn of the page overtakes', async ({ page }) => {
    const from = (await item(page, 'Reveal button').boundingBox())!;
    const to = await pointOnScreen(page, 300, 250);
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 4 });
    await expect(page.locator('.carried-outline')).toHaveCount(1);
    await page.keyboard.press('PageUp');
    await expect(counter(page)).toHaveText('1 / 2');
    await expect(page.locator('.carried-outline')).toHaveCount(0);
    await page.mouse.up();
    await expect(onPage(page)).toHaveCount(5);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('dragged onto a page that is zoomed and scrolled lands with its middle under the pointer', async ({ page }) => {
    const box: ShapeObject = { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 0, y: 0, width: 60, height: 40, fill: '#fdf0c4', stroke: null, strokeWidth: 0 };
    const lesson: Lesson = { format: 'openpresent', formatVersion: 2, title: 'Small box', pages: [{ id: 'p1', size: [61, 41], background: null, objects: [box] }] };
    await writeFolderFile(page, FOLDER, 'Small box.op', writeLessonFile({ lesson, assets: new Map() }));
    await comeBack(page);
    // Half as big again as fitted, and moved across and down.
    const zoom = page.getByRole('group', { name: 'Zoom' });
    await zoom.getByRole('button', { name: 'Zoom in' }).click();
    await zoom.getByRole('button', { name: 'Zoom in' }).click();
    await expect(zoom.locator('.percent')).toHaveText('150%');
    await page.locator('.op-viewport').evaluate((area) => area.scrollBy(40, 60));

    const from = (await item(page, 'Small box').boundingBox())!;
    const to = await pointOnScreen(page, 300, 250);
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 5 });
    await page.mouse.up();
    await expect(onPage(page)).toHaveCount(1);
    const [placed] = (await savedLesson(page, 'Shelf')).lesson.pages[1]!.objects as [ShapeObject];
    expect(Math.abs(placed.x - (300 - 30))).toBeLessThan(1);
    expect(Math.abs(placed.y - (250 - 20))).toBeLessThan(1);
  });

  test('made elsewhere with something hanging off its page is pictured as far as the page’s edge, as a page is while teaching', async ({ page }) => {
    // A small page, drawn a pixel to the point, with a red box that hangs over its right edge and its bottom.
    const box: ShapeObject = { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 40, y: 10, width: 200, height: 100, fill: '#c0392b', stroke: null, strokeWidth: 0 };
    const lesson: Lesson = { format: 'openpresent', formatVersion: 2, title: 'Hanging', pages: [{ id: 'p1', size: [60, 30], background: null, objects: [box] }] };
    await writeFolderFile(page, FOLDER, 'Hanging.op', writeLessonFile({ lesson, assets: new Map() }));
    await comeBack(page);
    const picture = (await item(page, 'Hanging').locator('.picture').boundingBox())!;
    expect([picture.width, picture.height]).toEqual([60, 30]);
    const spot = (x: number, y: number): Promise<Buffer> => page.screenshot({ clip: { x: Math.round(picture.x + x), y: Math.round(picture.y + y), width: 2, height: 2 } });
    const white = await spot(-8, 15);
    // The part of the box that is on its page is drawn, and no more of it: not to the right of the page, nor below it.
    expect((await spot(50, 20)).equals(white)).toBe(false);
    expect((await spot(68, 20)).equals(white)).toBe(true);
    expect((await spot(50, 36)).equals(white)).toBe(true);
  });

  test('made elsewhere on a big page is carried by what is on it, and that is what lands under the pointer', async ({ page }) => {
    // A lesson of one Letter page with one small box far from its corner, as someone might save from the app.
    const box: ShapeObject = { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 300, y: 500, width: 60, height: 40, fill: '#fdf0c4', stroke: null, strokeWidth: 0 };
    const lesson: Lesson = { format: 'openpresent', formatVersion: 2, title: 'Far box', pages: [{ id: 'p1', size: [612, 792], background: null, objects: [box] }] };
    await writeFolderFile(page, FOLDER, 'Far box.op', writeLessonFile({ lesson, assets: new Map() }));
    await comeBack(page);
    const from = (await item(page, 'Far box').boundingBox())!;
    const to = await pointOnScreen(page, 200, 150);
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 5 });
    // The outline is the size of the box, not of the page it was saved on.
    const outline = (await page.locator('.carried-outline').boundingBox())!;
    const [left, top] = await pointOnScreen(page, 0, 0);
    const [right, bottom] = await pointOnScreen(page, 60, 40);
    expect(outline.width).toBeCloseTo(right - left, 0);
    expect(outline.height).toBeCloseTo(bottom - top, 0);
    await page.mouse.up();
    await expect(onPage(page)).toHaveCount(1);
    const [placed] = (await savedLesson(page, 'Shelf')).lesson.pages[1]!.objects as [ShapeObject];
    expect(placed.x).toBeCloseTo(200 - 30, 0);
    expect(placed.y).toBeCloseTo(150 - 20, 0);
  });

  test('let go on the grey beside the page is placed, moved onto the page, as a picture dropped there is', async ({ page }) => {
    const from = (await item(page, 'Reveal button').boundingBox())!;
    const edge = await pointOnScreen(page, 0, 300);
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    // Just off the sheet's left edge, on the grey.
    await page.mouse.move(edge[0] - 6, edge[1], { steps: 5 });
    await page.mouse.up();
    await expect(onPage(page)).toHaveCount(2);
    const [button] = (await savedLesson(page, 'Shelf')).lesson.pages[1]!.objects as [ShapeObject];
    expect(button.x).toBe(0);
  });

  test('dropped by the edge is moved by as little as keeps the whole of it on the page', async ({ page }) => {
    const from = (await item(page, 'Reveal button').boundingBox())!;
    const to = await pointOnScreen(page, 5, 4);
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 5 });
    await page.mouse.up();
    await expect(onPage(page)).toHaveCount(2);
    const [button] = (await savedLesson(page, 'Shelf')).lesson.pages[1]!.objects as [ShapeObject];
    expect([button.x, button.y]).toEqual([0, 0]);
  });

  test('into another lesson brings its picture’s file', async ({ page }) => {
    await page.keyboard.press('PageUp');
    await expect(counter(page)).toHaveText('1 / 2');
    await pick(page, 'o5');
    await saveSelection(page, 'Quarters');

    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: 'New Lesson' }).click();
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    await item(page, 'Quarters').click();
    await expect(onPage(page)).toHaveCount(1);

    const { lesson, assets, warnings } = await savedLesson(page, 'Fresh');
    expect(warnings).toEqual([]);
    const [picture] = lesson.pages[0]!.objects as [ImageObject];
    expect(picture).toMatchObject({ id: 'o1', type: 'image', x: 0, y: 0, width: 80, height: 60 });
    expect(assets.get(picture.asset)).toEqual(quartersPng());
  });
});

test.describe('what the folder holds', () => {
  test('is looked at again when the window is come back to, and when the panel is opened', async ({ page }) => {
    await openLibrary(page);
    expect(await names(page)).toEqual([]);

    await writeFolderFile(page, FOLDER, 'From Finder.op', await itemBytes());
    await writeFolderFile(page, FOLDER, 'Another.op', await itemBytes());
    await comeBack(page);
    await expect.poll(() => names(page)).toEqual(['Another', 'From Finder']);

    await removeFromFolder(page, FOLDER, 'Another.op');
    await libraryButton(page).click();
    await expect(library(page)).toHaveCount(0);
    await libraryButton(page).click();
    await expect.poll(() => names(page)).toEqual(['From Finder']);
  });

  test('is shown as the latest look found it, when an earlier look finishes after a later one', async ({ page }) => {
    await writeFolderFile(page, FOLDER, 'Arrow.op', await itemBytes());
    await openLibrary(page);
    await expect.poll(() => names(page)).toEqual(['Arrow']);

    // The first look lists the folder, and is then kept waiting on its one file.
    await holdNextRead(page);
    await comeBack(page);
    await expect.poll(() => readIsHeld(page)).toBe(true);
    // Meanwhile a file is added, and a second look finds both.
    await writeFolderFile(page, FOLDER, 'Button.op', await itemBytes());
    await comeBack(page);
    await expect.poll(() => names(page)).toEqual(['Arrow', 'Button']);
    // The first look now finishes, with the one file it listed. It does not put the panel back.
    await releaseRead(page);
    await expect.poll(() => readIsHeld(page)).toBe(false);
    // Fixed wait (nothing): for the look that finished late to put the panel back, had it been going to. Later than this, it is passed over.
    await page.evaluate(() => new Promise((done) => setTimeout(done, 200)));
    expect(await names(page)).toEqual(['Arrow', 'Button']);
  });

  test('shows a lesson file that is no item with the reason, cannot place it, and passes over what is no lesson file', async ({ page }) => {
    await writeFolderFile(page, FOLDER, 'Broken.op', strToU8('not a zip'));
    await writeFolderFile(page, FOLDER, 'Whole lesson.op', writeLessonFile(await shelfLesson()));
    await writeFolderFile(page, FOLDER, 'notes.txt', strToU8('remember'));
    await writeFolderFile(page, FOLDER, 'Good.op', await itemBytes());
    await openLibrary(page);

    await expect.poll(() => names(page)).toEqual(['Broken', 'Good', 'Whole lesson']);
    const broken = library(page).locator('.item.unreadable').filter({ hasText: 'Broken' });
    await expect(broken).toContainText('This file is not an OpenPresent lesson (it is not a zip archive).');
    await expect(library(page).locator('.item.unreadable').filter({ hasText: 'Whole lesson' })).toContainText('It is a lesson of 2 pages. A library item has one.');
    await expect(broken.getByRole('button')).toHaveCount(0);

    await secondPage(page);
    await broken.click();
    await expect(onPage(page)).toHaveCount(0);
    await item(page, 'Good').click();
    await expect(onPage(page)).toHaveCount(1);
  });
});

test.describe('removing and renaming an item', () => {
  test.beforeEach(async ({ page }) => {
    await writeFolderFile(page, FOLDER, 'Arrow.op', await itemBytes('Arrow'));
    await writeFolderFile(page, FOLDER, 'Button.op', await itemBytes('Button'));
    await openLibrary(page);
    await expect.poll(() => names(page)).toEqual(['Arrow', 'Button']);
  });

  test('removing asks first, since the file is deleted, and deletes it only on a yes', async ({ page }) => {
    const questions: string[] = [];
    page.once('dialog', (dialog) => {
      questions.push(dialog.message());
      void dialog.dismiss();
    });
    await library(page).getByRole('button', { name: 'Remove Arrow' }).click();
    await expect.poll(() => questions).toEqual([
      `Remove “Arrow” from the library?\n\nIts file, Arrow.op, will be deleted from the folder “${FOLDER}”. It does not go to the Trash.`,
    ]);
    expect(await folderFiles(page, FOLDER)).toEqual(['Arrow.op', 'Button.op']);
    expect(await names(page)).toEqual(['Arrow', 'Button']);

    page.once('dialog', (dialog) => void dialog.accept());
    await library(page).getByRole('button', { name: 'Remove Arrow' }).click();
    await expect.poll(() => names(page)).toEqual(['Button']);
    expect(await folderFiles(page, FOLDER)).toEqual(['Button.op']);
  });

  test('renaming renames the file, and the same item is under its new name', async ({ page }) => {
    const before = await readFolderFile(page, FOLDER, 'Arrow.op');
    await library(page).getByRole('button', { name: 'Rename Arrow' }).click();
    await expect(library(page).getByLabel('New name for Arrow')).toHaveValue('Arrow');
    await page.keyboard.type('Pointer');
    await page.keyboard.press('Enter');
    await expect.poll(() => names(page)).toEqual(['Button', 'Pointer']);
    expect(await folderFiles(page, FOLDER)).toEqual(['Button.op', 'Pointer.op']);
    expect(await readFolderFile(page, FOLDER, 'Pointer.op')).toEqual(before);
  });

  test('renaming to a name another item has is refused, and Esc gives it up', async ({ page }) => {
    await library(page).getByRole('button', { name: 'Rename Arrow' }).click();
    await page.keyboard.type('button');
    await page.keyboard.press('Enter');
    await expect(notice(page)).toHaveText(/There is already an item called “Button” in the library\./);
    expect(await folderFiles(page, FOLDER)).toEqual(['Arrow.op', 'Button.op']);

    // The name is still there to be changed.
    await expect(library(page).getByLabel('New name for Arrow')).toHaveValue('button');
    await page.keyboard.press('Escape');
    await expect(library(page).getByLabel('New name for Arrow')).toHaveCount(0);
    expect(await names(page)).toEqual(['Arrow', 'Button']);
    expect(await folderFiles(page, FOLDER)).toEqual(['Arrow.op', 'Button.op']);
  });
});

/**
 * An emulated finger: the browser's own touch handling fed with made-up
 * input. It does not stand in for the classroom panel, which sends one
 * finger as a mouse.
 */
test.describe('placing an item with a finger', () => {
  test.use({ hasTouch: true });

  /**
   * Drags one finger between two points on screen, and has it come to rest
   * there before it lifts, as a finger that is putting something down does.
   *
   * The rest matters to the tap that follows. A finger that lifts while it
   * is still moving has flicked, and Chromium on Linux then makes no click
   * of a tap for about half a second afterwards, on anything: it takes the
   * tap for one that stops the flick. That was seen in a Linux Chromium on
   * 12 December 2026: after a lift at speed, a tap on this item, or on the
   * Undo button, brought pointerdown and pointerup and no click, until a
   * second had passed. With the finger at rest first, the click came at
   * once. On a Mac the click comes either way.
   */
  async function fingerDrag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
    const client = await page.context().newCDPSession(page);
    const at = (x: number, y: number) => [{ x: Math.round(x), y: Math.round(y) }];
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(...from) });
    for (let step = 1; step <= 10; step++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from[0] + ((to[0] - from[0]) * step) / 10, from[1] + ((to[1] - from[1]) * step) / 10) });
      // Fixed wait (pace): a finger moves a frame at a time.
      await page.waitForTimeout(16);
    }
    for (let still = 0; still < 12; still++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(...to) });
      // Fixed wait (pace): a finger holds still for a dozen frames before it lifts, so that it is not a flick.
      await page.waitForTimeout(16);
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await client.detach();
  }

  test('a drag carries it to the page and does not scroll the panel or the page, and a tap places it as a click does', async ({ page }) => {
    await writeFolderFile(page, FOLDER, 'Arrow.op', await itemBytes());
    await openLibrary(page);
    await secondPage(page);
    const from = (await item(page, 'Arrow').boundingBox())!;
    const to = await pointOnScreen(page, 300, 200);
    await fingerDrag(page, [from.x + from.width / 2, from.y + from.height / 2], to);

    await expect(onPage(page)).toHaveCount(1);
    expect(await page.locator('.op-viewport').evaluate((area) => area.scrollTop)).toBe(0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Paste/);
    // The box is 90 by 40, and its middle went under the finger.
    const placed = await page.locator('.op-page .op-object').evaluate((drawn: HTMLElement) => [parseFloat(drawn.style.left), parseFloat(drawn.style.top)]);
    expect(placed[0]).toBeCloseTo(300 - 45, 0);
    expect(placed[1]).toBeCloseTo(200 - 20, 0);

    // A tap straight after the drag is a tap like any other: what the last press became is forgotten at the next press.
    await item(page, 'Arrow').tap();
    await expect(onPage(page)).toHaveCount(2);
  });
});
