import { expect, test } from '@playwright/test';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { CLIP_TYPE, clipOf, readLessonFile, serializeClip, writeLessonFile } from '../../src/format';
import type { AssetMap, Lesson, LessonObject, ShapeObject, TextObject } from '../../src/format';
import { fakeDisk, readDiskFile, writeDiskFile, setDisk } from './helpers/disk';
import { counter, dragOnPage, lessonName, openLessonFile, pointOnScreen, selectRows, selectedIds, teach, undoButton } from './helpers/page';

/** No files: none of the objects these tests copy needs one. */
const noFiles: AssetMap = new Map();

/**
 * Copy, cut, paste and duplicate, with the keys, while preparing. What is
 * copied goes on the clipboard, so it reaches another page and another
 * window. The copies are new objects: a pasted button shows the answer that
 * was pasted with it.
 *
 * A browser run for a test keeps a clipboard of its own, apart from the
 * Mac's, so these tests neither read nor disturb what the person at the
 * keyboard has copied. Two windows of one test share it, as two windows of
 * Chrome share the Mac's.
 */

/**
 * Two pages. On the first: a button `o1` that shows its hidden answer `o2`,
 * a box `o3`, a locked box `o4`, and a line of words `o5`. The second is empty.
 * Everything is in the top half of the page, which is all of a portrait page
 * that shows in the window without scrolling.
 */
function clipLesson(): Lesson {
  const look = { fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
  const words = { fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Clips',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 100, y: 100, width: 120, height: 50, ...look, label: 'Reveal', onTap: { toggle: ['o2'] } },
          { id: 'o2', type: 'text', layer: 'middle', z: 1, x: 300, y: 110, width: 100, autoWidth: true, text: 'The answer', ...words, hidden: true },
          { id: 'o3', type: 'shape', layer: 'middle', z: 2, shape: 'rect', x: 100, y: 250, width: 120, height: 50, ...look, label: 'Other' },
          { id: 'o4', type: 'shape', layer: 'middle', z: 3, shape: 'rect', x: 300, y: 250, width: 120, height: 50, ...look, label: 'Locked', locked: true },
          { id: 'o5', type: 'text', layer: 'middle', z: 4, x: 100, y: 400, width: 100, autoWidth: true, text: 'Free words', ...words },
        ],
      },
      { id: 'p2', size: [612, 792], background: null, objects: [] },
    ],
  };
}

/**
 * Presses the key the browser copies, cuts or pastes with: Command on a Mac,
 * Control on the Linux machines that also run these tests. The app does not
 * look at the key. It acts on the clipboard event the browser raises for it.
 */
const clipboardKey = (page: Page, key: 'c' | 'x' | 'v'): Promise<void> => page.keyboard.press(`ControlOrMeta+${key}`);

const element = (page: Page, id: string): Locator => page.locator(`[data-object-id="${id}"]`);
const objects = (page: Page): Locator => page.locator('.op-object');
const notice = (page: Page): Locator => page.getByRole('alert');

/** Where an object is drawn from the lesson, in whole points. */
const placeOf = (page: Page, id: string): Promise<number[]> =>
  element(page, id).evaluate((drawn: HTMLElement) => [Math.round(parseFloat(drawn.style.left)), Math.round(parseFloat(drawn.style.top))]);

async function expectAt(page: Page, id: string, place: [number, number]): Promise<void> {
  await expect.poll(() => placeOf(page, id), id).toEqual(place);
}

async function clickAt(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.click(...(await pointOnScreen(page, x, y)));
}

/** Saves the lesson in the window and reads back what was written. */
async function saved(page: Page, name: string): Promise<Lesson> {
  await setDisk(page, { saveAs: `${name}.op` });
  await page.keyboard.press('Meta+s');
  await expect(page.locator('header .state')).toHaveCount(0);
  return readLessonFile((await readDiskFile(page, `${name}.op`))!).lesson;
}

/**
 * Puts text on the clipboard under a type, as some other page might: a page
 * that is not the app copies it.
 */
async function putOnClipboard(context: BrowserContext, type: string, text: string): Promise<void> {
  const other = await context.newPage();
  await other.setContent('<p>Somewhere else</p>');
  await other.evaluate(
    ([clipType, clipText]) => {
      window.addEventListener('copy', (event) => {
        event.clipboardData!.setData(clipType!, clipText!);
        event.preventDefault();
      });
    },
    [type, text],
  );
  await clipboardKey(other, 'c');
  await other.close();
}

/** Opens the app in another window of the same browser, with an empty lesson in it. */
async function secondWindow(context: BrowserContext): Promise<Page> {
  const second = await context.newPage();
  await fakeDisk(second);
  await second.goto('./');
  await expect(lessonName(second)).toHaveText('Untitled Lesson');
  return second;
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Clips', writeLessonFile({ lesson: clipLesson(), assets: new Map() }));
  await expect(objects(page)).toHaveCount(5);
});

test.describe('copy and paste', () => {
  test('within a page: the copies land ten points down and to the right, selected, and can be dragged at once', async ({ page }) => {
    await selectRows(page, 'Reveal', 'The answer');
    await clipboardKey(page, 'c');
    await expect(objects(page)).toHaveCount(5);
    await clipboardKey(page, 'v');

    await expect(objects(page)).toHaveCount(7);
    await expectAt(page, 'o6', [110, 110]);
    await expectAt(page, 'o7', [310, 120]);
    await expectAt(page, 'o1', [100, 100]);
    expect(await selectedIds(page)).toEqual(['o6', 'o7']);

    // Dragging one of them moves both, and the originals stay.
    await dragOnPage(page, [[150, 140], [250, 340]], { command: true });
    await expectAt(page, 'o6', [210, 310]);
    await expectAt(page, 'o7', [410, 320]);
    await expectAt(page, 'o1', [100, 100]);
    await expectAt(page, 'o2', [300, 110]);
  });

  test('a pasted button shows the answer pasted with it, and the original button still shows its own', async ({ page }) => {
    await selectRows(page, 'Reveal', 'The answer');
    await clipboardKey(page, 'c');
    await clipboardKey(page, 'v');
    await expect(objects(page)).toHaveCount(7);
    // Clear of the originals, so that each button can be tapped on its own.
    await dragOnPage(page, [[150, 140], [250, 340]], { command: true });
    await expectAt(page, 'o6', [210, 310]);

    await teach(page);
    await expect(element(page, 'o2')).toBeHidden();
    await expect(element(page, 'o7')).toBeHidden();
    await clickAt(page, 260, 335);
    await expect(element(page, 'o7')).toBeVisible();
    await expect(element(page, 'o2')).toBeHidden();
    await clickAt(page, 160, 125);
    await expect(element(page, 'o2')).toBeVisible();
  });

  test('a paste is one step to undo, however many objects it added', async ({ page }) => {
    await selectRows(page, 'Reveal', 'The answer', 'Other');
    await clipboardKey(page, 'c');
    await clipboardKey(page, 'v');
    await expect(objects(page)).toHaveCount(8);
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Paste (⌘Z)');

    await page.keyboard.press('Meta+z');
    await expect(objects(page)).toHaveCount(5);
    expect(await selectedIds(page)).toEqual([]);
    await page.keyboard.press('Shift+Meta+z');
    await expect(objects(page)).toHaveCount(8);
  });

  test('pasting again lands ten points further on each time', async ({ page }) => {
    await selectRows(page, 'Other');
    await clipboardKey(page, 'c');
    await clipboardKey(page, 'v');
    await clipboardKey(page, 'v');
    await clipboardKey(page, 'v');
    await expectAt(page, 'o6', [110, 260]);
    await expectAt(page, 'o7', [120, 270]);
    await expectAt(page, 'o8', [130, 280]);
    // The last one pasted is what is selected.
    expect(await selectedIds(page)).toEqual(['o8']);
  });

  test('to another page: the copies land in the same place, and are selected there', async ({ page }) => {
    await selectRows(page, 'Reveal', 'The answer', 'Free words');
    await clipboardKey(page, 'c');
    await page.keyboard.press('PageDown');
    await expect(counter(page)).toHaveText('2 / 2');
    await expect(objects(page)).toHaveCount(0);

    await clipboardKey(page, 'v');
    await expect(objects(page)).toHaveCount(3);
    await expectAt(page, 'o6', [100, 100]);
    await expectAt(page, 'o7', [300, 110]);
    await expectAt(page, 'o8', [100, 400]);
    expect(await selectedIds(page)).toEqual(['o6', 'o7', 'o8']);

    const lesson = await saved(page, 'Clips');
    const [button, answer, words] = lesson.pages[1]!.objects as [ShapeObject, TextObject, TextObject];
    expect(button).toMatchObject({ id: 'o6', label: 'Reveal', layer: 'middle', z: 0, onTap: { toggle: ['o7'] } });
    expect(answer).toMatchObject({ id: 'o7', text: 'The answer', z: 1, hidden: true });
    expect(words).toMatchObject({ id: 'o8', text: 'Free words', z: 2 });
    // The first page is as it was.
    expect(lesson.pages[0]).toEqual(clipLesson().pages[0]);
  });

  test('between two lessons: what is copied in one window is pasted in another, as objects of that lesson', async ({ page, context }) => {
    await selectRows(page, 'Reveal', 'The answer');
    await clipboardKey(page, 'c');

    const second = await secondWindow(context);
    await expect(objects(second)).toHaveCount(0);
    await clipboardKey(second, 'v');
    await expect(objects(second)).toHaveCount(2);
    // An empty lesson has given out no ids, so these are its first two.
    await expectAt(second, 'o1', [100, 100]);
    await expectAt(second, 'o2', [300, 110]);
    expect(await selectedIds(second)).toEqual(['o1', 'o2']);

    const lesson = await saved(second, 'Second');
    const [button, answer] = lesson.pages[0]!.objects as [ShapeObject, TextObject];
    expect(lesson.pages[0]!.objects).toHaveLength(2);
    expect(button).toEqual(clipLesson().pages[0]!.objects[0]);
    // The words are measured where they land, so the box's width is this window's own.
    expect(answer).toEqual({ ...clipLesson().pages[0]!.objects[1], width: answer.width });

    // While teaching the second lesson, its button shows its answer.
    await teach(second);
    await expect(element(second, 'o2')).toBeHidden();
    await clickAt(second, 160, 125);
    await expect(element(second, 'o2')).toBeVisible();
    // And the first window's lesson is untouched.
    await expect(objects(page)).toHaveCount(5);
  });

  test('a copy of a locked object is not locked, so it can be put where it is wanted', async ({ page }) => {
    await selectRows(page, 'Locked');
    await clipboardKey(page, 'c');
    await clipboardKey(page, 'v');
    await expectAt(page, 'o6', [310, 260]);
    expect(await selectedIds(page)).toEqual(['o6']);

    await dragOnPage(page, [[370, 290], [370, 390]], { command: true });
    await expectAt(page, 'o6', [310, 360]);
    await expectAt(page, 'o4', [300, 250]);
    const lesson = await saved(page, 'Clips');
    expect(lesson.pages[0]!.objects.find((object) => object.id === 'o4')).toMatchObject({ locked: true });
    expect(lesson.pages[0]!.objects.find((object) => object.id === 'o6')).not.toHaveProperty('locked');
  });

  test('with another tool in hand, a paste goes to the Select tool with the copies selected', async ({ page }) => {
    await selectRows(page, 'Other');
    await clipboardKey(page, 'c');
    await page.keyboard.press('b');
    await clipboardKey(page, 'v');
    await expect(objects(page)).toHaveCount(6);
    await expect(page.locator('.op-viewport')).toHaveAttribute('data-tool', 'select');
    expect(await selectedIds(page)).toEqual(['o6']);
  });
});

test.describe('cut', () => {
  test('removes what is selected, and a paste puts it back where it was, as two steps', async ({ page }) => {
    await selectRows(page, 'Reveal', 'The answer');
    await clipboardKey(page, 'x');
    await expect(objects(page)).toHaveCount(3);
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Cut (⌘Z)');

    await clipboardKey(page, 'v');
    await expect(objects(page)).toHaveCount(5);
    await expectAt(page, 'o6', [100, 100]);
    await expectAt(page, 'o7', [300, 110]);

    await page.keyboard.press('Meta+z');
    await expect(objects(page)).toHaveCount(3);
    await page.keyboard.press('Meta+z');
    await expect(objects(page)).toHaveCount(5);
    await expect(element(page, 'o1')).toBeVisible();
  });

  test('passes over a locked object: it stays on the page, and is not what a paste then adds', async ({ page }) => {
    await selectRows(page, 'Other', 'Locked');
    await clipboardKey(page, 'x');
    await expect(objects(page)).toHaveCount(4);
    await expect(element(page, 'o4')).toBeVisible();
    await expect(element(page, 'o3')).toHaveCount(0);

    await page.keyboard.press('PageDown');
    await clipboardKey(page, 'v');
    await expect(objects(page)).toHaveCount(1);
    await expectAt(page, 'o6', [100, 250]);
  });

  test('with only a locked object selected, changes nothing and leaves the clipboard as it was', async ({ page }) => {
    await selectRows(page, 'Free words');
    await clipboardKey(page, 'c');
    await selectRows(page, 'Locked');
    await clipboardKey(page, 'x');
    await expect(objects(page)).toHaveCount(5);
    await expect(undoButton(page)).toBeDisabled();

    // What was copied before is still what is pasted.
    await page.keyboard.press('PageDown');
    await clipboardKey(page, 'v');
    await expect(objects(page)).toHaveCount(1);
    await expect(element(page, 'o6')).toHaveText('Free words');
  });

  test('takes a locked object too while locks are ignored', async ({ page }) => {
    await page.getByRole('button', { name: 'Ignore Locks', exact: true }).click();
    await selectRows(page, 'Locked');
    await clipboardKey(page, 'x');
    await expect(objects(page)).toHaveCount(4);
    await expect(element(page, 'o4')).toHaveCount(0);
  });

  test('in a lesson that is open read-only, removes nothing, says why, and leaves the clipboard as it was', async ({ page, context }) => {
    const newer = { ...clipLesson(), formatVersion: 99 };
    await writeDiskFile(page, 'future.op', zipSync({ 'lesson.json': strToU8(JSON.stringify(newer)) }));
    await setDisk(page, { open: 'future.op' });
    await page.keyboard.press('Meta+o');
    await expect(notice(page)).toContainText('read-only');
    await notice(page).getByRole('button', { name: 'Dismiss' }).click();

    // Copying changes nothing, so a read-only lesson can be copied from.
    await selectRows(page, 'Free words');
    await clipboardKey(page, 'c');
    await selectRows(page, 'Other');
    await clipboardKey(page, 'x');
    await expect(notice(page)).toContainText('read-only');
    await expect(objects(page)).toHaveCount(5);

    const second = await secondWindow(context);
    await clipboardKey(second, 'v');
    await expect(objects(second)).toHaveCount(1);
    await expect(element(second, 'o1')).toHaveText('Free words');
  });
});

test.describe('duplicate', () => {
  test('adds a copy ten points down and to the right, selects it in place of the original, and is one step', async ({ page }) => {
    await selectRows(page, 'Reveal', 'The answer');
    await page.keyboard.press('Meta+d');
    await expect(objects(page)).toHaveCount(7);
    await expectAt(page, 'o6', [110, 110]);
    await expectAt(page, 'o7', [310, 120]);
    expect(await selectedIds(page)).toEqual(['o6', 'o7']);
    await expect(undoButton(page)).toHaveAttribute('title', 'Undo Duplicate (⌘Z)');

    // Again, and the copies are copied in their turn.
    await page.keyboard.press('Meta+d');
    await expectAt(page, 'o8', [120, 120]);
    expect(await selectedIds(page)).toEqual(['o8', 'o9']);

    await page.keyboard.press('Meta+z');
    await page.keyboard.press('Meta+z');
    await expect(objects(page)).toHaveCount(5);
  });

  test('does not touch the clipboard', async ({ page }) => {
    await selectRows(page, 'Free words');
    await clipboardKey(page, 'c');
    await selectRows(page, 'Other');
    await page.keyboard.press('Meta+d');
    await expect(objects(page)).toHaveCount(6);

    await page.keyboard.press('PageDown');
    await clipboardKey(page, 'v');
    await expect(objects(page)).toHaveCount(1);
    await expect(element(page, 'o7')).toHaveText('Free words');
  });
});

test.describe('the keys are the browser’s own', () => {
  test('while a text box is being typed in: they copy and paste its words, and no objects', async ({ page }) => {
    await selectRows(page, 'Other');
    await clipboardKey(page, 'c');

    // Type in a new box, copy its words and paste them after themselves.
    await page.keyboard.press('t');
    await clickAt(page, 100, 330);
    const editor = page.locator('.op-text-editor');
    await page.keyboard.type('abc');
    await page.keyboard.press('ControlOrMeta+a');
    await clipboardKey(page, 'c');
    await page.keyboard.press('ArrowRight');
    await clipboardKey(page, 'v');
    await expect(editor).toHaveText('abcabc');
    // Cut takes the words out of the box, and nothing off the page.
    await page.keyboard.press('ControlOrMeta+a');
    await clipboardKey(page, 'x');
    await expect(editor).toHaveText('');
    await clipboardKey(page, 'v');
    await expect(editor).toHaveText('abcabc');
    // Nothing was added to the page but the box being typed in.
    await expect(page.locator('.op-object:not(.op-text-editor)')).toHaveCount(5);

    await page.keyboard.press('Escape');
    await expect(editor).toHaveCount(0);
    await expect(objects(page)).toHaveCount(6);
    await expect(element(page, 'o6')).toHaveText('abcabc');

    // The clipboard now holds words, not objects: a paste on the page adds nothing, and says nothing.
    await page.keyboard.press('Escape');
    await clipboardKey(page, 'v');
    await expect(objects(page)).toHaveCount(6);
    await expect(notice(page)).toHaveCount(0);
  });

  test('in a field of the controls: a paste goes into the field', async ({ page, context }) => {
    await putOnClipboard(context, 'text/plain', '250');
    await selectRows(page, 'Other');
    const x = page.getByRole('region', { name: 'Arrange' }).getByLabel('X', { exact: true });
    await x.click();
    await page.keyboard.press('ControlOrMeta+a');
    await clipboardKey(page, 'v');
    await expect(x).toHaveValue('250');
    await expect(objects(page)).toHaveCount(5);
  });

  test('while teaching: nothing is pasted, cut or duplicated', async ({ page }) => {
    await selectRows(page, 'Other');
    await clipboardKey(page, 'c');
    await teach(page);
    await clipboardKey(page, 'v');
    await clipboardKey(page, 'x');
    await page.keyboard.press('Meta+d');
    // The answer starts hidden while teaching, and the other four are as they were.
    await expect(objects(page)).toHaveCount(5);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('with nothing selected: a copy leaves the clipboard as it was', async ({ page }) => {
    await selectRows(page, 'Free words');
    await clipboardKey(page, 'c');
    await page.keyboard.press('Escape');
    expect(await selectedIds(page)).toEqual([]);
    await clipboardKey(page, 'c');
    await clipboardKey(page, 'x');

    await clipboardKey(page, 'v');
    await expect(objects(page)).toHaveCount(6);
    await expect(element(page, 'o6')).toHaveText('Free words');
  });
});

test.describe('what is on the clipboard is checked before it reaches a page', () => {
  /** The first page's box `o3`, as a clip would hold it, to be damaged. */
  const box = (): LessonObject => clipLesson().pages[0]!.objects[2]!;
  /** The text of a clip that holds these objects, written without checking them. */
  const clipText = (held: unknown[], versions: { clip?: number; lesson?: number } = {}): string => {
    const clip = clipOf(clipLesson().pages[0]!, [], noFiles);
    return JSON.stringify({
      ...clip,
      formatVersion: versions.clip ?? clip.formatVersion,
      lesson: { ...clip.lesson, formatVersion: versions.lesson ?? clip.lesson.formatVersion, pages: [{ ...clip.lesson.pages[0]!, objects: held }] },
    });
  };

  test('pasting needs no permission to read the clipboard, and asks for none', async ({ page, context }) => {
    await context.clearPermissions();
    const state = await page.evaluate(async () => (await navigator.permissions.query({ name: 'clipboard-read' as PermissionName })).state);
    expect(state).not.toBe('granted');

    await selectRows(page, 'Other');
    await clipboardKey(page, 'c');
    await clipboardKey(page, 'v');
    await expect(objects(page)).toHaveCount(6);
  });

  test('anything that is not a clip is passed over without a word', async ({ page, context }) => {
    const nothingPasted = async (): Promise<void> => {
      await clipboardKey(page, 'v');
      await expect(notice(page)).toHaveCount(0);
      await expect(objects(page)).toHaveCount(5);
      await expect(undoButton(page)).toBeDisabled();
    };

    await putOnClipboard(context, 'text/plain', 'Just some words');
    await nothingPasted();
    // The text of a clip, but copied as plain text: it is not taken for one.
    await putOnClipboard(context, 'text/plain', serializeClip(clipOf(clipLesson().pages[0]!, [box()], noFiles)));
    await nothingPasted();
    await putOnClipboard(context, CLIP_TYPE, 'not a clip at all');
    await nothingPasted();
    await putOnClipboard(context, CLIP_TYPE, JSON.stringify(clipLesson()));
    await nothingPasted();
  });

  test('a clip holding what no lesson file may hold is refused whole', async ({ page, context }) => {
    const refused = async (text: string): Promise<void> => {
      await putOnClipboard(context, CLIP_TYPE, text);
      await clipboardKey(page, 'v');
      await expect(notice(page)).toHaveCount(0);
      await expect(objects(page)).toHaveCount(5);
      await expect(undoButton(page)).toBeDisabled();
    };

    // A good object beside a bad one does not get in either.
    await refused(clipText([box(), { ...box(), id: 'o9', width: -5 }]));
    await refused(clipText([{ ...box(), layer: 'nowhere' }]));
    await refused(clipText([{ ...box(), fill: 'red' }]));
    await refused(clipText([box(), box()]));
    await refused(clipText([{ type: 'shape' }]));
  });

  test('a clip from a newer version is refused, and a notice says so', async ({ page, context }) => {
    for (const versions of [{ clip: 2 }, { lesson: 99 }]) {
      await putOnClipboard(context, CLIP_TYPE, clipText([box()], versions));
      await clipboardKey(page, 'v');
      await expect(notice(page)).toHaveText(/copied in a newer version of OpenPresent/);
      await expect(objects(page)).toHaveCount(5);
      await notice(page).getByRole('button', { name: 'Dismiss' }).click();
    }
  });

  test('class ink and a kind of object from a newer version are left out of a paste, whatever the clip holds', async ({ page, context }) => {
    const classInk = { id: 'k1', type: 'ink', layer: 'class', z: 0, color: '#1c2530', width: 3, points: [[300, 500, 0.5], [340, 520, 0.5]] };
    const sticker = { id: 'o8', type: 'sticker', layer: 'middle', z: 5, glitter: true };
    await putOnClipboard(context, CLIP_TYPE, clipText([classInk, sticker, { ...box(), locked: true, movedInClass: [40, 40] }]));

    await page.keyboard.press('PageDown');
    await clipboardKey(page, 'v');
    await expect(objects(page)).toHaveCount(1);
    const lesson = await saved(page, 'Clips');
    // What comes in is an ordinary box: not locked, not moved in class, with an id of this lesson's.
    expect(lesson.pages[1]!.objects).toEqual([{ ...box(), id: 'o6', z: 0 }]);
  });
});
