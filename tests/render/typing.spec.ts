import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import type { Lesson, TextObject } from '../../src/format';
import { writeLessonFile } from '../../src/format';
import { fakeDisk, saveToDisk } from './helpers/disk';
import { boxes, clickPage, clipboardKey, editor, element, fitToText, lessonState, openLessonFile, pointOnScreen, sheet, teach, undoButton, wordsOf } from './helpers/page';

/**
 * Typing in a text box, key by key and press by press: what the teacher has
 * while a box is open, as against what is saved when it is left, which
 * `text-tool.spec.ts` holds.
 *
 * Every test here but those under "undoing in the box" was written against
 * the app as it was before the box being typed in was given a draft of its
 * own (phase 3, stage 8-0), seen to pass there, and passes unchanged after:
 * they pin what typing was. The keys that differ between a Mac and Linux are
 * named once, below.
 *
 * Undo in the box was Chrome's own until then, and is the draft's since,
 * by the app's keys, which are the same on Linux as on a Mac. On a Mac the
 * tests of it passed before as well, all but the one that asks as Chrome's
 * Edit menu does, since the draft groups typing into steps as Chrome was
 * measured to.
 *
 * What no test here can do: press and hold a key for the Mac's accent
 * popup, dictate, or open the Mac's emoji picker. Each is stood in for by
 * what Chrome can be told to do from outside: a composition that replaces
 * the letter before the caret, a composition that grows and is committed,
 * and text put in whole. Those are Chrome's own code from the moment the
 * text arrives, and not the Mac's from the key to that moment.
 */

const MAC = process.platform === 'darwin';
/** The keys that delete the word before the caret, and take the caret a word back: the Mac's, and Linux's. */
const WORD = MAC ? 'Alt' : 'Control';
const FONT_SIZE = 18;
const LINE = FONT_SIZE * 1.25;

/** The words in the box being typed in, as the box holds them. */
const typed = (page: Page): Promise<string> => editor(page).evaluate((box: HTMLElement) => box.innerText);

/**
 * Where the selection in the box being typed in starts and ends, counted in
 * characters of its words, anchor first. A line break the browser keeps as an
 * element counts as the one character it reads as.
 */
const selection = (page: Page): Promise<[number, number] | null> =>
  editor(page).evaluate((box) => {
    const chosen = getSelection();
    if (!chosen || chosen.rangeCount === 0 || !box.contains(chosen.anchorNode) || !box.contains(chosen.focusNode)) return null;
    const before = (node: Node, offset: number): number => {
      const range = document.createRange();
      range.selectNodeContents(box);
      range.setEnd(node, offset);
      return range.toString().length + range.cloneContents().querySelectorAll('br').length;
    };
    return [before(chosen.anchorNode!, chosen.anchorOffset), before(chosen.focusNode!, chosen.focusOffset)];
  });

/** A point on screen just inside the left edge of a character of the box being typed in, by its place in the words, and half way down it. */
const pointAtCharacter = (page: Page, index: number, across = 0.25): Promise<[number, number]> =>
  editor(page).evaluate(
    (box, [at, share]) => {
      const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      let left = at!;
      for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
        if (left < node.length) {
          const range = document.createRange();
          range.setStart(node, left);
          range.setEnd(node, left + 1);
          const rect = range.getBoundingClientRect();
          return [rect.left + rect.width * share!, rect.top + rect.height / 2] as [number, number];
        }
        left -= node.length;
      }
      throw new Error(`The box has no character ${at}.`);
    },
    [index, across],
  );

/** Puts words on the clipboard of the browser the test runs in, which is not the Mac's own. */
async function copyWords(context: BrowserContext, page: Page, words: string): Promise<void> {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate((text) => navigator.clipboard.writeText(text), words);
}

/** Starts a new box with the Text tool and types words in it. */
async function startBox(page: Page, words = '', at: [number, number] = [150, 150]): Promise<void> {
  await page.keyboard.press('t');
  await clickPage(page, ...at);
  await expect(editor(page)).toBeFocused();
  if (words !== '') await page.keyboard.type(words);
}

/** Finishes the box being typed in, and gives the words of the one box then on the page. */
async function finish(page: Page): Promise<string | null> {
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
  return boxes(page).evaluate((box) => box.textContent);
}

async function press(page: Page, ...keys: string[]): Promise<void> {
  for (const key of keys) await page.keyboard.press(key);
}

const WORDS = { fontSize: FONT_SIZE, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
const text = (id: string, change: Partial<TextObject>): TextObject => ({ id, type: 'text', layer: 'middle', z: Number(id.slice(1)), x: 100, y: 100, width: 200, text: 'Kinetic energy', ...WORDS, ...change });
const lessonOf = (...objects: TextObject[]): Lesson => ({ format: 'openpresent', formatVersion: 2, title: 'Typing', pages: [{ id: 'p1', size: [612, 792], background: null, objects }] });

async function open(page: Page, ...objects: TextObject[]): Promise<void> {
  await openLessonFile(page, 'Typing', writeLessonFile({ lesson: lessonOf(...objects), assets: new Map() }));
  await expect(element(page, objects[0]!.id)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
});

test.describe('the box being typed in', () => {
  test('is the element it has always been: plain text only, unchecked for spelling, and named for a reader of the screen', async ({ page }) => {
    await startBox(page);
    const attributes = await editor(page).evaluate((box) => Object.fromEntries(box.getAttributeNames().filter((name) => name !== 'style').map((name) => [name, box.getAttribute(name)])));
    expect(attributes).toEqual({
      class: 'op-object op-text op-text-editor',
      contenteditable: 'plaintext-only',
      spellcheck: 'false',
      role: 'textbox',
      'aria-multiline': 'true',
      'aria-label': 'Text box',
    });
    expect(await editor(page).evaluate((box) => box.childNodes.length)).toBe(0);
  });

  test('holds its words as plain text, with nothing put round them', async ({ page }) => {
    await startBox(page, 'Heat rises');
    expect(await editor(page).evaluate((box) => box.innerHTML)).toBe('Heat rises');
    await page.keyboard.press('Enter');
    await page.keyboard.type('and falls');
    // Chrome may keep them in several pieces. Each is plain text, and no element is among them.
    expect(await editor(page).evaluate((box) => [...box.childNodes].every((node) => node.nodeType === Node.TEXT_NODE))).toBe(true);
    expect(await typed(page)).toBe('Heat rises\nand falls');
  });
});

test.describe('keys in a text box', () => {
  test('letters, Enter, Backspace and Delete do what they do in any text', async ({ page }) => {
    await startBox(page, 'Heat');
    expect(await selection(page)).toEqual([4, 4]);
    await page.keyboard.press('Enter');
    await page.keyboard.type('rises');
    expect(await typed(page)).toBe('Heat\nrises');
    await press(page, 'Backspace', 'Backspace');
    expect(await typed(page)).toBe('Heat\nris');
    await press(page, 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'Delete');
    expect(await typed(page)).toBe('Hea\nris');
    expect(await selection(page)).toEqual([3, 3]);
    // The line break goes as a letter does, and the lines join.
    await page.keyboard.press('Delete');
    expect(await typed(page)).toBe('Hearis');
    expect(await finish(page)).toBe('Hearis');
  });

  test('Enter at the end starts a line that is there to type on, and is not kept if nothing is typed on it', async ({ page }) => {
    await startBox(page, 'Heat');
    const one = (await editor(page).boundingBox())!.height;
    await page.keyboard.press('Enter');
    expect((await editor(page).boundingBox())!.height).toBeCloseTo(one * 2, 0);
    await page.keyboard.press('Enter');
    expect((await editor(page).boundingBox())!.height).toBeCloseTo(one * 3, 0);
    expect(await finish(page)).toBe('Heat');
  });

  test('the word before the caret is deleted by Backspace with the key that goes by words', async ({ page }) => {
    await startBox(page, 'Heat rises quickly');
    await page.keyboard.press(`${WORD}+Backspace`);
    expect(await typed(page)).toBe('Heat rises ');
    await page.keyboard.press(`${WORD}+Backspace`);
    expect(await typed(page)).toBe('Heat ');
    expect(await selection(page)).toEqual([5, 5]);
  });

  test('Command and Backspace deletes back to the start of the line, on a Mac', async ({ page }) => {
    test.skip(!MAC, 'Chrome gives these keys this meaning on a Mac only.');
    await startBox(page, 'Heat');
    await page.keyboard.press('Enter');
    await page.keyboard.type('rises quickly');
    await press(page, 'ArrowLeft', 'ArrowLeft', 'Meta+Backspace');
    expect(await typed(page)).toBe('Heat\nly');
    expect(await selection(page)).toEqual([5, 5]);
  });

  test('an arrow with Shift selects, and what is typed takes the place of what is selected', async ({ page }) => {
    await startBox(page, 'Heat rises');
    await press(page, 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft');
    expect(await selection(page)).toEqual([10, 5]);
    await page.keyboard.type('falls');
    expect(await typed(page)).toBe('Heat falls');
    await page.keyboard.press(`${WORD}+Shift+ArrowLeft`);
    expect(await selection(page)).toEqual([10, 5]);
    await page.keyboard.press('Backspace');
    expect(await typed(page)).toBe('Heat ');
  });

  test('Select All selects the words of the box, and nothing else on the page', async ({ page }) => {
    await open(page, text('o1', { text: 'Potential energy', y: 300 }));
    await startBox(page, 'Heat rises');
    await page.keyboard.press('ControlOrMeta+a');
    expect(await selection(page)).toEqual([0, 10]);
    await expect(page.locator('.op-object.is-selected')).toHaveCount(0);
    await page.keyboard.type('Cold');
    expect(await typed(page)).toBe('Cold');
  });

  test('Tab takes the keyboard out of the box, and the box is still open with its words', async ({ page }) => {
    await startBox(page, 'Heat');
    await page.keyboard.press('Tab');
    await expect(editor(page)).toHaveCount(1);
    await expect(editor(page)).not.toBeFocused();
    expect(await typed(page)).toBe('Heat');
  });
});

test.describe('the pointer in a text box', () => {
  test('a click puts the caret between the letters it lands between', async ({ page }) => {
    await startBox(page, 'Heat rises');
    await page.mouse.click(...(await pointAtCharacter(page, 5)));
    expect(await selection(page)).toEqual([5, 5]);
    await page.keyboard.type('never ');
    expect(await typed(page)).toBe('Heat never rises');
  });

  test('a double-click selects a word, and a third click the line', async ({ page }) => {
    await startBox(page, 'Heat rises');
    await page.keyboard.press('Enter');
    await page.keyboard.type('and falls');
    const at = await pointAtCharacter(page, 7);
    await page.mouse.click(...at, { clickCount: 2 });
    expect(await selection(page)).toEqual([5, 10]);
    await page.mouse.click(...at, { clickCount: 3 });
    const [from, to] = (await selection(page))!;
    expect(from).toBe(0);
    // To the end of the line, or on to the start of the next with the line break taken in, as the browser has it.
    expect([10, 11]).toContain(to);
    await page.keyboard.type('Cold sinks');
    expect(await typed(page)).toBe(to === 11 ? 'Cold sinksand falls' : 'Cold sinks\nand falls');
  });

  test('a drag selects from where it was pressed to where it is let go', async ({ page }) => {
    await startBox(page, 'Heat rises');
    const from = await pointAtCharacter(page, 1);
    const to = await pointAtCharacter(page, 7);
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 5 });
    await page.mouse.up();
    expect(await selection(page)).toEqual([1, 7]);
    await page.keyboard.type('-');
    expect(await typed(page)).toBe('H-ses');
    await expect(editor(page)).toHaveCount(1);
  });
});

test.describe('the clipboard in a text box', () => {
  test('words copied in the box are pasted where the caret is, and the box they came from keeps them', async ({ page }) => {
    await startBox(page, 'Heat rises');
    await press(page, 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft');
    await clipboardKey(page, 'c');
    expect(await typed(page)).toBe('Heat rises');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type(' and ');
    await clipboardKey(page, 'v');
    expect(await typed(page)).toBe('Heat rises and rises');
    expect(await selection(page)).toEqual([20, 20]);
    // Nothing on the page was copied or pasted as an object.
    await expect(boxes(page)).toHaveCount(0);
  });

  test('words cut from the box are gone from it, and pasted back where the caret is', async ({ page }) => {
    await startBox(page, 'Heat rises');
    await press(page, 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft');
    await clipboardKey(page, 'x');
    expect(await typed(page)).toBe('Heat');
    await page.keyboard.press(MAC ? 'Meta+ArrowLeft' : 'Home');
    await clipboardKey(page, 'v');
    expect(await typed(page)).toBe(' risesHeat');
  });

  test('words of several lines are pasted as several lines', async ({ context, page }) => {
    await startBox(page, 'ab');
    await copyWords(context, page, 'one\ntwo\nthree');
    await page.keyboard.press('ArrowLeft');
    await clipboardKey(page, 'v');
    expect(await typed(page)).toBe('aone\ntwo\nthreeb');
    expect(await selection(page)).toEqual([14, 14]);
    expect(await finish(page)).toBe('aone\ntwo\nthreeb');
  });

  test('words copied elsewhere with their formatting are pasted as plain words', async ({ context, page }) => {
    await startBox(page, 'ab');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.evaluate(() =>
      navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob(['<b>bold</b> <i>slanted</i>'], { type: 'text/html' }),
          'text/plain': new Blob(['bold slanted'], { type: 'text/plain' }),
        }),
      ]),
    );
    await clipboardKey(page, 'v');
    expect(await typed(page)).toBe('abbold slanted');
    expect(await editor(page).evaluate((box) => box.querySelectorAll('*').length)).toBe(0);
  });

  test('line endings of other systems, tabs and runs of spaces are pasted as they are read', async ({ context, page }) => {
    await startBox(page);
    await copyWords(context, page, 'a\r\nb\tc  d');
    await clipboardKey(page, 'v');
    expect(await typed(page)).toBe('a\nb\tc  d');
    expect(await finish(page)).toBe('a\nb\tc  d');
  });

  test('words that end with a line break are pasted in the middle of a line with the break', async ({ context, page }) => {
    await startBox(page, 'ab');
    await copyWords(context, page, 'one\n');
    await page.keyboard.press('ArrowLeft');
    await clipboardKey(page, 'v');
    expect(await typed(page)).toBe('aone\nb');
    expect(await finish(page)).toBe('aone\nb');
  });

  /**
   * A fault, as it has been since the Text tool was built, and held here so that a change to it is seen. Chrome
   * puts the line after such words in an element of its own. On screen that is the next line down. Read back
   * for saving it is a line further down than that, so the saved box has a blank line the box typed in never
   * showed.
   */
  // Until stage 8a this pinned a fault: the box was saved with a blank line before the X that it had not shown,
  // four lines for the three seen. The box is now read as it shows, so what is saved is what was seen.
  test('words that end with a line break, pasted at the end of the box, are kept as the lines the box showed', async ({ context, page }) => {
    await startBox(page, 'ab');
    const oneLine = (await editor(page).boundingBox())!.height;
    await copyWords(context, page, 'one\ntwo\n');
    await clipboardKey(page, 'v');
    await page.keyboard.type('X');
    // Three lines are seen: "abone", "two" and "X".
    expect((await editor(page).boundingBox())!.height).toBeCloseTo(oneLine * 3, 0);
    expect(await finish(page)).toBe('abone\ntwo\nX');
    expect((await boxes(page).boundingBox())!.height).toBeCloseTo(oneLine * 3, 0);
  });

  test('words dragged in from elsewhere are dropped where the pointer is, and are then selected', async ({ context, page }) => {
    await startBox(page, 'Heat rises');
    // Chrome's own way in for a drop: no test can drag words in from another window with the mouse.
    const chrome = await context.newCDPSession(page);
    const [x, y] = await pointAtCharacter(page, 5, 0);
    const data = { items: [{ mimeType: 'text/plain', data: 'never ' }], dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await chrome.send('Input.dispatchDragEvent', { type, x, y, data });
    expect(await typed(page)).toBe('Heat never rises');
    expect(await selection(page)).toEqual([5, 11]);
    await expect(editor(page)).toHaveCount(1);
    expect(await finish(page)).toBe('Heat never rises');
  });
});

test.describe('characters that are more than one', () => {
  test('a face, a flag and a letter with its accent beside it each go in whole and are deleted whole', async ({ page }) => {
    await startBox(page);
    // As the Mac's picker of faces hands one over: whole, and not key by key.
    await page.keyboard.insertText('a🙂');
    expect(await typed(page)).toBe('a🙂');
    expect(await selection(page)).toEqual([3, 3]);
    await page.keyboard.press('ArrowLeft');
    expect(await selection(page)).toEqual([1, 1]);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.insertText('🇫🇷');
    expect(await selection(page)).toEqual([7, 7]);
    await page.keyboard.press('Backspace');
    expect(await typed(page)).toBe('a🙂');
    await page.keyboard.press('Backspace');
    expect(await typed(page)).toBe('a');
    await page.keyboard.insertText('🙂 𝛑r²');
    expect(await finish(page)).toBe('a🙂 𝛑r²');
  });
});

test.describe('a composition, as a keyboard that builds its characters makes one', () => {
  /** Chrome's own way in for a keyboard that composes: what is being composed is shown in the box, and then committed or given up. */
  const composing = async (page: Page) => {
    const chrome = await page.context().newCDPSession(page);
    return {
      show: (words: string, replace?: [number, number]) =>
        chrome.send('Input.imeSetComposition', { text: words, selectionStart: words.length, selectionEnd: words.length, ...(replace ? { replacementStart: replace[0], replacementEnd: replace[1] } : {}) }),
      commit: (words: string) => chrome.send('Input.insertText', { text: words }),
    };
  };

  test('is shown in the box as it grows and is there once it is committed', async ({ page }) => {
    await startBox(page, 'abcd');
    await press(page, 'ArrowLeft', 'ArrowLeft');
    const keyboard = await composing(page);
    await keyboard.show('k');
    await keyboard.show('ka');
    expect(await typed(page)).toBe('abkacd');
    await keyboard.commit('か');
    expect(await typed(page)).toBe('abかcd');
    expect(await selection(page)).toEqual([3, 3]);
    await page.keyboard.type('!');
    expect(await finish(page)).toBe('abか!cd');
  });

  test('that is given up leaves the words as they were', async ({ page }) => {
    await startBox(page, 'abcd');
    const keyboard = await composing(page);
    await keyboard.show('zz');
    expect(await typed(page)).toBe('abcdzz');
    await keyboard.show('');
    expect(await typed(page)).toBe('abcd');
    expect(await selection(page)).toEqual([4, 4]);
    expect(await finish(page)).toBe('abcd');
  });

  test('takes the place of the letter before the caret, as the accent chosen for a held key does', async ({ page }) => {
    await startBox(page, 'cafe');
    const keyboard = await composing(page);
    await keyboard.show('é', [3, 4]);
    await keyboard.commit('é');
    expect(await typed(page)).toBe('café');
    expect(await selection(page)).toEqual([4, 4]);
    expect(await finish(page)).toBe('café');
  });

  test('made of an accent and then its letter, as Option and a key make one, leaves the one letter', async ({ page }) => {
    await startBox(page, 'caf');
    const keyboard = await composing(page);
    await keyboard.show('´');
    expect(await typed(page)).toBe('caf´');
    await keyboard.commit('é');
    expect(await finish(page)).toBe('café');
  });

  test('left open when the box is finished is kept as it stood', async ({ page }) => {
    await startBox(page, 'ab');
    const keyboard = await composing(page);
    await keyboard.show('ka');
    await clickPage(page, 400, 500);
    await expect(boxes(page)).toHaveText('abka');
  });
});

test.describe('the box as it is typed in', () => {
  test('a new box wraps at its width and grows down a line at a time', async ({ page }) => {
    await startBox(page, 'word');
    const one = (await editor(page).boundingBox())!;
    await page.keyboard.type(' word'.repeat(30));
    const many = (await editor(page).boundingBox())!;
    expect(many.width).toBeCloseTo(one.width, 0);
    expect(many.height).toBeGreaterThan(one.height * 2.5);
    // The caret is at the end of the last line, and what is typed goes there.
    expect(await selection(page)).toEqual([154, 154]);
    const saved = await finish(page);
    expect(saved).toBe(`word${' word'.repeat(30)}`);
    expect((await boxes(page).boundingBox())!.height).toBeCloseTo(many.height, 0);
  });

  test('a box that hugs its words grows as they are typed, and is saved as wide as it was seen', async ({ page }) => {
    await startBox(page, 'Heat');
    await page.keyboard.press('Escape');
    await fitToText(page);
    const before = (await boxes(page).boundingBox())!.width;
    await wordsOf(boxes(page)).dblclick();
    await expect(editor(page)).toBeFocused();
    expect((await editor(page).boundingBox())!.width).toBeCloseTo(before, 0);
    await page.keyboard.press(MAC ? 'Meta+ArrowDown' : 'Control+End');
    await page.keyboard.type(' rises');
    const wider = (await editor(page).boundingBox())!.width;
    expect(wider).toBeGreaterThan(before * 1.5);
    await press(page, 'Backspace', 'Backspace', 'Backspace');
    const narrower = (await editor(page).boundingBox())!.width;
    expect(narrower).toBeLessThan(wider);
    expect(await finish(page)).toBe('Heat ri');
    expect((await boxes(page).boundingBox())!.width).toBeCloseTo(narrower, 0);
  });

  test('a box of a set width wraps there while it is typed in, and keeps its width', async ({ page }) => {
    await open(page, text('o1', { width: 120 }));
    await wordsOf(element(page, 'o1')).dblclick();
    await expect(editor(page)).toBeFocused();
    const before = (await editor(page).boundingBox())!;
    await page.keyboard.press(MAC ? 'Meta+ArrowDown' : 'Control+End');
    await page.keyboard.type(' is the energy of motion');
    const after = (await editor(page).boundingBox())!;
    expect(after.width).toBeCloseTo(before.width, 0);
    expect(after.height).toBeGreaterThan(before.height * 1.9);
    await page.keyboard.press('Escape');
    await expect(element(page, 'o1')).toHaveText('Kinetic energy is the energy of motion');
    expect(await element(page, 'o1').evaluate((box: HTMLElement) => box.style.width)).toBe('120px');
  });

  test('a turned box is typed in turned, with the caret where a click on its words puts it', async ({ page }) => {
    await open(page, text('o1', { rotation: 90, x: 300, width: 200 }));
    // Its words read down the page from its corner: a third of the way down them.
    await page.mouse.dblclick(...(await pointOnScreen(page, 300 - LINE / 2, 140)));
    await expect(editor(page)).toBeFocused();
    const turned = (await editor(page).boundingBox())!;
    expect(turned.height).toBeGreaterThan(turned.width);
    await page.mouse.click(...(await pointAtCharacter(page, 8, 0.5)));
    const [caret] = (await selection(page))!;
    expect([8, 9]).toContain(caret);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Thermal');
    await page.keyboard.press('Escape');
    await expect(element(page, 'o1')).toHaveText('Thermal');
  });

  test('zoomed in and scrolled, a click puts the caret between the letters it lands between, and typing goes there', async ({ page }) => {
    await open(page, text('o1', { x: 300, y: 400 }));
    const zoom = page.getByRole('group', { name: 'Zoom' });
    for (let presses = 0; presses < 12 && (await zoom.locator('.percent').textContent()) !== '200%'; presses++) await zoom.getByRole('button', { name: 'Zoom in' }).click();
    await expect(zoom.locator('.percent')).toHaveText('200%');
    await element(page, 'o1').scrollIntoViewIfNeeded();
    await wordsOf(element(page, 'o1')).dblclick();
    await expect(editor(page)).toBeFocused();
    await page.mouse.click(...(await pointAtCharacter(page, 8)));
    expect(await selection(page)).toEqual([8, 8]);
    await page.keyboard.type('and potential ');
    expect(await typed(page)).toBe('Kinetic and potential energy');
    // The box typed in is where the saved one is, at this zoom as at any.
    const typedIn = (await editor(page).boundingBox())!;
    await page.keyboard.press('Escape');
    const saved = (await element(page, 'o1').boundingBox())!;
    expect(saved.x).toBeCloseTo(typedIn.x, 0);
    expect(saved.y).toBeCloseTo(typedIn.y, 0);
    await expect(element(page, 'o1')).toHaveText('Kinetic and potential energy');
  });
});

// Since stage 8a, Bold and Italic pressed while a box is typed in are for the words selected in it, or for what is
// typed next, and no longer for the whole box: the two tests here that pressed them say so. Color, size and
// alignment are the whole box's still.
test.describe('the formatting of the box, changed while it is typed in', () => {
  const control = (page: Page, name: string) => page.getByRole('region', { name: 'Text' }).getByRole('button', { name, exact: true });

  test('keeps the words, the keyboard and what is selected', async ({ page }) => {
    await startBox(page, 'Heat rises');
    await press(page, 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft');
    for (const name of ['Bold', 'Italic', 'Red', 'Align center']) {
      await control(page, name).click();
      await expect(editor(page)).toBeFocused();
      expect(await selection(page), name).toEqual([10, 5]);
      expect(await typed(page), name).toBe('Heat rises');
    }
    await expect(editor(page).locator('.op-run')).toHaveText('rises');
    await expect(editor(page).locator('.op-run')).toHaveCSS('font-weight', '700');
    await expect(editor(page).locator('.op-run')).toHaveCSS('font-style', 'italic');
    await expect(editor(page)).toHaveCSS('font-weight', '400');
    await expect(editor(page)).toHaveCSS('text-align', 'center');
    await page.keyboard.type('falls');
    expect(await finish(page)).toBe('Heat falls');
  });

  test('by a size typed in its field keeps the box open with its words, to be typed in again after a click in it', async ({ page }) => {
    await startBox(page, 'Heat rises');
    const size = page.getByLabel('Size', { exact: true });
    await size.fill('36');
    await size.press('Enter');
    await expect(editor(page)).toHaveCSS('font-size', '36px');
    // The keyboard is given back to the page, and not to the box: a click in the box takes it there.
    await expect(editor(page)).not.toBeFocused();
    expect(await typed(page)).toBe('Heat rises');
    await page.mouse.click(...(await pointAtCharacter(page, 5)));
    await expect(editor(page)).toBeFocused();
    expect(await selection(page)).toEqual([5, 5]);
    await page.keyboard.type('never ');
    await page.keyboard.press('Escape');
    await expect(boxes(page)).toHaveText('Heat never rises');
    await expect(boxes(page)).toHaveCSS('font-size', '36px');
  });
});

test.describe('leaving a text box', () => {
  test('marks the lesson edited only if its words or its formatting changed', async ({ page }) => {
    await open(page, text('o1', {}));
    await saveToDisk(page);
    await expect(lessonState(page)).toHaveCount(0);

    await wordsOf(element(page, 'o1')).dblclick();
    await expect(editor(page)).toBeFocused();
    await press(page, 'ArrowLeft', 'ArrowRight');
    await page.keyboard.type('x');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await expect(editor(page)).toHaveCount(0);
    await expect(lessonState(page)).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();

    await wordsOf(element(page, 'o1')).dblclick();
    await page.keyboard.type('!');
    await page.keyboard.press('Escape');
    await expect(lessonState(page)).toHaveText('Edited');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Edit Text/);
  });

  test('with line breaks and nothing else typed at its end keeps the words without them, and is no change if that is all', async ({ page }) => {
    await open(page, text('o1', {}));
    await wordsOf(element(page, 'o1')).dblclick();
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press(MAC ? 'Meta+ArrowDown' : 'Control+End');
    await press(page, 'Enter', 'Enter');
    await page.keyboard.press('Escape');
    await expect(element(page, 'o1')).toHaveText('Kinetic energy');
    await expect(undoButton(page)).toBeDisabled();
  });

  test('all that was typed in one visit to a box is one step to undo, however it was typed', async ({ context, page }) => {
    await open(page, text('o1', {}));
    await wordsOf(element(page, 'o1')).dblclick();
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Heat');
    await page.keyboard.press('Enter');
    await copyWords(context, page, 'rises');
    await clipboardKey(page, 'v');
    await press(page, 'ArrowLeft', 'Backspace');
    await clickPage(page, 400, 600);
    await expect(element(page, 'o1')).toHaveText('Heat\nriss');
    await undoButton(page).click();
    await expect(element(page, 'o1')).toHaveText('Kinetic energy');
    await expect(undoButton(page)).toBeDisabled();
  });

  test('by Save keeps what was typed and writes it', async ({ page }) => {
    await open(page, text('o1', {}));
    await wordsOf(element(page, 'o1')).dblclick();
    await page.keyboard.type('!');
    await saveToDisk(page);
    await expect(editor(page)).toHaveCount(0);
    await expect(lessonState(page)).toHaveCount(0);
  });
});

test.describe('undoing in the box', () => {
  /** The words in the box after each press of Undo, until a press changes nothing: the newest first. */
  async function wordsBack(page: Page): Promise<string[]> {
    const seen = [await typed(page)];
    for (let presses = 0; presses < 12; presses++) {
      await page.keyboard.press('Meta+z');
      const now = await typed(page);
      if (now === seen.at(-1)) break;
      seen.push(now);
    }
    return seen;
  }

  /** Has the box told that Undo or Redo was asked for some other way than by the app's keys, as Chrome's Edit menu asks. */
  const asked = (page: Page, what: 'historyUndo' | 'historyRedo'): Promise<boolean> =>
    editor(page).evaluate((box, inputType) => box.dispatchEvent(new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true })), what);

  test('takes back a run of typing, line breaks and all, in one step, and Redo puts it back', async ({ page }) => {
    await startBox(page, 'Heat');
    await page.keyboard.press('Enter');
    await page.keyboard.type('rises');
    await page.keyboard.press('Meta+z');
    expect(await typed(page)).toBe('');
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press('Meta+Shift+z');
    expect(await typed(page)).toBe('Heat\nrises');
    expect(await selection(page)).toEqual([10, 10]);
    await page.keyboard.type('!');
    expect(await finish(page)).toBe('Heat\nrises!');
  });

  test('goes back to where the caret was moved, and to where deleting began, and takes a paste back by itself', async ({ context, page }) => {
    await startBox(page, 'Heat');
    await press(page, 'ArrowLeft', 'ArrowRight');
    await page.keyboard.type(' rises');
    await press(page, 'Backspace', 'Backspace');
    await page.keyboard.type('ng');
    await copyWords(context, page, ' up');
    await clipboardKey(page, 'v');
    await page.keyboard.type('!');
    expect(await wordsBack(page)).toEqual(['Heat risng up!', 'Heat risng up', 'Heat risng', 'Heat rises', 'Heat', '']);
  });

  test('puts back what was selected before it was typed over, and Redo leaves the caret after what was typed', async ({ page }) => {
    await startBox(page, 'Heat rises');
    await press(page, 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft');
    await page.keyboard.type('up');
    await page.keyboard.press('Meta+z');
    expect(await typed(page)).toBe('Heat rises');
    expect(await selection(page)).toEqual([10, 5]);
    await page.keyboard.press('Meta+Shift+z');
    expect(await typed(page)).toBe('Heat up');
    expect(await selection(page)).toEqual([7, 7]);
  });

  test('goes back to a box whose last line is empty, and typing then goes on that line as it did', async ({ page }) => {
    await startBox(page, 'Heat');
    await page.keyboard.press('Enter');
    const twoLines = (await editor(page).boundingBox())!.height;
    await press(page, 'ArrowLeft', 'ArrowRight');
    await page.keyboard.type('rises');
    await page.keyboard.press('Meta+z');
    expect((await editor(page).boundingBox())!.height).toBeCloseTo(twoLines, 0);
    expect(await selection(page)).toEqual([5, 5]);
    await page.keyboard.type('falls');
    expect(await typed(page)).toBe('Heat\nfalls');
    expect((await editor(page).boundingBox())!.height).toBeCloseTo(twoLines, 0);
    expect(await finish(page)).toBe('Heat\nfalls');
  });

  test('goes back through a box emptied by deleting, and an emptied box is typed in as an empty one is', async ({ page }) => {
    await startBox(page, 'x');
    const oneLine = (await editor(page).boundingBox())!.height;
    await page.keyboard.press('Backspace');
    await page.keyboard.type('y');
    await page.keyboard.press('Meta+z');
    expect(await typed(page)).toBe('x');
    await page.keyboard.press('Meta+z');
    expect((await typed(page)).trim()).toBe('');
    expect((await editor(page).boundingBox())!.height).toBeCloseTo(oneLine, 0);
    await page.keyboard.type('z');
    expect(await typed(page)).toBe('z');
    await press(page, 'Meta+z', 'Meta+Shift+z', 'Meta+Shift+z');
    expect(await finish(page)).toBe('z');
  });

  test('goes back to where a click moved the caret, when what came next came with no key, as a face from the picker does', async ({ page }) => {
    await startBox(page, 'Heat');
    await page.mouse.click(...(await pointAtCharacter(page, 2)));
    await page.keyboard.insertText('🙂');
    expect(await typed(page)).toBe('He🙂at');
    await page.keyboard.press('Meta+z');
    expect(await typed(page)).toBe('Heat');
    expect(await selection(page)).toEqual([2, 2]);
  });

  test('in a box opened by a click on its words goes back to the words and the caret as the click left them', async ({ page }) => {
    await open(page, text('o1', {}));
    await page.keyboard.press('t');
    await wordsOf(element(page, 'o1')).click();
    await expect(editor(page)).toBeFocused();
    const [clicked] = (await selection(page))!;
    expect(clicked).toBeLessThan(14);
    await page.keyboard.type('abc');
    await page.keyboard.press('Meta+z');
    expect(await typed(page)).toBe('Kinetic energy');
    expect(await selection(page)).toEqual([clicked, clicked]);
  });

  test('begins a new step where the caret was clicked away and clicked back to where it was', async ({ page }) => {
    await startBox(page, 'Heat');
    await page.mouse.click(...(await pointAtCharacter(page, 1)));
    await page.mouse.click(...(await pointAtCharacter(page, 3, 0.9)));
    expect(await selection(page)).toEqual([4, 4]);
    await page.keyboard.type(' rises');
    await page.keyboard.press('Meta+z');
    expect(await typed(page)).toBe('Heat');
  });

  test('goes back to where a click moved the caret, when a composing keyboard began there with no key told of', async ({ page }) => {
    await startBox(page, 'Heat');
    await page.mouse.click(...(await pointAtCharacter(page, 2)));
    const chrome = await page.context().newCDPSession(page);
    await chrome.send('Input.imeSetComposition', { text: 'ka', selectionStart: 2, selectionEnd: 2 });
    await chrome.send('Input.insertText', { text: 'か' });
    expect(await typed(page)).toBe('Heかat');
    await page.keyboard.press('Meta+z');
    expect(await typed(page)).toBe('Heat');
    expect(await selection(page)).toEqual([2, 2]);
  });

  test('takes back one word at a time where words were deleted whole, and single letters deleted after with the last', async ({ page }) => {
    await startBox(page, 'one two three');
    await press(page, `${WORD}+Backspace`, `${WORD}+Backspace`, 'Backspace');
    expect(await wordsBack(page)).toEqual(['one', 'one two ', 'one two three', '']);
  });

  test('leaves nothing to redo once something else is typed', async ({ page }) => {
    await startBox(page, 'Heat');
    await page.keyboard.press('Meta+z');
    await page.keyboard.type('Cold');
    await page.keyboard.press('Meta+Shift+z');
    expect(await typed(page)).toBe('Cold');
  });

  test('goes back no further than the words the box was opened with, and leaves the lesson alone', async ({ page }) => {
    await open(page, text('o1', {}), text('o2', { y: 300, text: 'Potential energy' }));
    await wordsOf(element(page, 'o2')).dblclick();
    await page.keyboard.press(MAC ? 'Meta+ArrowDown' : 'Control+End');
    await page.keyboard.type('!');
    await page.keyboard.press('Escape');
    await wordsOf(element(page, 'o1')).dblclick();
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type('?');
    await press(page, 'Meta+z', 'Meta+z', 'Meta+z');
    expect(await typed(page)).toBe('Kinetic energy');
    await expect(element(page, 'o2')).toHaveText('Potential energy!');
    // Left as it was opened, the box is no change to the lesson.
    await page.keyboard.press('Escape');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Edit Text/);
    await undoButton(page).click();
    await expect(element(page, 'o2')).toHaveText('Potential energy');
    await expect(undoButton(page)).toBeDisabled();
  });

  // Until stage 8c the whole box's change here was its color. In a box being typed in, a color is now for words, so it is the setting of its lines.
  test('still works after a mark is set for what is typed next, and after the whole box’s lines are set another way, neither a step of its own', async ({ page }) => {
    await startBox(page, 'Heat');
    await page.getByRole('region', { name: 'Text' }).getByRole('button', { name: 'Bold', exact: true }).click();
    await page.getByRole('region', { name: 'Text' }).getByRole('button', { name: 'Align center', exact: true }).click();
    await page.keyboard.type(' rises');
    await expect(editor(page).locator('.op-run')).toHaveText(' rises');
    await page.keyboard.press('Meta+z');
    expect(await typed(page)).toBe('');
    await expect(editor(page)).toHaveCSS('text-align', 'center');
    await page.keyboard.press('Meta+Shift+z');
    await expect(editor(page).locator('.op-run')).toHaveCSS('font-weight', '700');
    expect(await finish(page)).toBe('Heat rises');
  });

  test('what is saved on leaving is what Undo and Redo left in the box', async ({ page }) => {
    await open(page, text('o1', {}));
    await wordsOf(element(page, 'o1')).dblclick();
    await page.keyboard.press(MAC ? 'Meta+ArrowDown' : 'Control+End');
    await page.keyboard.type(' is');
    await press(page, 'ArrowLeft', 'ArrowRight');
    await page.keyboard.type(' motion');
    await page.keyboard.press('Meta+z');
    await clickPage(page, 400, 600);
    await expect(element(page, 'o1')).toHaveText('Kinetic energy is');
    await undoButton(page).click();
    await expect(element(page, 'o1')).toHaveText('Kinetic energy');
  });

  test('with the keyboard out of the box and in nothing, as a click on a bar leaves it, is still the box’s, and Redo with it', async ({ page }) => {
    await startBox(page, 'Heat');
    await press(page, 'ArrowLeft', 'ArrowRight');
    await page.keyboard.type(' rises');
    // A bare part of the top bar: the box stays open, and the keyboard is with nothing.
    await page.locator('header.bar').click({ position: { x: 4, y: 4 } });
    await expect(editor(page)).toHaveCount(1);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    await page.keyboard.press('Meta+z');
    expect(await typed(page)).toBe('Heat');
    await page.keyboard.press('Meta+Shift+z');
    expect(await typed(page)).toBe('Heat rises');
    await page.keyboard.press('Meta+z');
    await page.keyboard.press('Meta+z');
    expect(await typed(page)).toBe('');
    await page.keyboard.press('Meta+Shift+z');
    // Nothing else in the lesson was undone or redone, and the box is as it was left.
    await expect(editor(page)).toHaveCount(1);
    await clickPage(page, 400, 500);
    await expect(boxes(page)).toHaveText('Heat');
  });

  test('in the size field with nothing typed in the field, does nothing to the box, by the app’s keys or the browser’s', async ({ page }) => {
    await startBox(page, 'Heat');
    await press(page, 'ArrowLeft', 'ArrowRight');
    await page.keyboard.type(' rises');
    const size = page.getByLabel('Size', { exact: true });
    await size.click();
    // A field's Undo is the field's own. It has nothing to take back, and does not reach into the box for something.
    for (const keys of ['Meta+z', 'ControlOrMeta+z', 'Meta+Shift+z', 'ControlOrMeta+Shift+z']) {
      await size.press(keys);
      expect(await typed(page), keys).toBe('Heat rises');
    }
    // Asked for as the browser's Edit menu asks, with the keyboard in the field: kept from the browser, and not the box's either.
    expect(await asked(page, 'historyUndo')).toBe(false);
    expect(await typed(page)).toBe('Heat rises');
    // Back in the box its steps are all there.
    await editor(page).click();
    expect(await wordsBack(page)).toEqual(['Heat rises', 'Heat', '']);
  });

  test('in the size field, of what was typed in the field, is the field’s own and leaves the box alone', async ({ page }) => {
    await startBox(page, 'Heat');
    const size = page.getByLabel('Size', { exact: true });
    await size.click();
    await size.press('ControlOrMeta+a');
    await page.keyboard.type('36');
    await expect(size).toHaveValue('36');
    // The browser's own keys for it, which are the field's: Command on a Mac, Control on Linux.
    await size.press('ControlOrMeta+z');
    await expect(size).not.toHaveValue('36');
    expect(await typed(page)).toBe('Heat');
    await expect(editor(page)).toHaveCount(1);
  });

  test('asked for by the browser’s own Undo and Redo, as its Edit menu asks, is the box’s too', async ({ page }) => {
    await startBox(page, 'Heat');
    await press(page, 'ArrowLeft', 'ArrowRight');
    await page.keyboard.type(' rises');
    // False says the box took the asking for itself, and kept the browser from answering it.
    expect(await asked(page, 'historyUndo')).toBe(false);
    expect(await typed(page)).toBe('Heat');
    expect(await selection(page)).toEqual([4, 4]);
    expect(await asked(page, 'historyRedo')).toBe(false);
    expect(await typed(page)).toBe('Heat rises');
    // And the keys go on from there, by the same steps.
    expect(await wordsBack(page)).toEqual(['Heat rises', 'Heat', '']);
  });

  test('asked for as the Edit menu asks while a composition is open, does nothing, and the box is followed as before once it is committed', async ({ page }) => {
    await startBox(page, 'First.');
    await press(page, 'ArrowLeft', 'ArrowRight');
    await page.keyboard.type(' Second');
    const chrome = await page.context().newCDPSession(page);
    await chrome.send('Input.imeSetComposition', { text: 'ka', selectionStart: 2, selectionEnd: 2 });
    // Kept from the browser, and not answered: the box is the composing keyboard's until it has done.
    expect(await asked(page, 'historyUndo')).toBe(false);
    expect(await asked(page, 'historyRedo')).toBe(false);
    expect(await typed(page)).toBe('First. Secondka');
    await chrome.send('Input.insertText', { text: 'か' });
    await press(page, 'ArrowLeft', 'ArrowRight');
    await page.keyboard.type(' A new paragraph.');
    expect(await asked(page, 'historyUndo')).toBe(false);
    expect(await typed(page)).toBe('First. Secondか');
    expect(await asked(page, 'historyRedo')).toBe(false);
    expect(await asked(page, 'historyRedo')).toBe(false);
    expect(await typed(page)).toBe('First. Secondか A new paragraph.');
    expect(await finish(page)).toBe('First. Secondか A new paragraph.');
  });

  test('goes on by the same steps after a composition that the browser never said was over', async ({ page }) => {
    await startBox(page, 'Heat');
    // A composition begun and never ended, as far as the box is told.
    await editor(page).evaluate((box) => box.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })));
    await page.keyboard.type(' rises');
    await press(page, 'ArrowLeft', 'ArrowRight');
    await page.keyboard.type('!');
    expect(await wordsBack(page)).toEqual(['Heat rises!', 'Heat rises', '']);
  });

  test('takes back what a composing keyboard committed with the typing before it, and what was typed after by itself', async ({ page }) => {
    await startBox(page, 'ab');
    const chrome = await page.context().newCDPSession(page);
    await chrome.send('Input.imeSetComposition', { text: 'ka', selectionStart: 2, selectionEnd: 2 });
    await chrome.send('Input.insertText', { text: 'か' });
    await page.keyboard.type('cd');
    expect(await wordsBack(page)).toEqual(['abかcd', 'abか', '']);
  });
});

test.describe('a box changed without the box being told, as a script or an extension of the browser changes one', () => {
  /** Changes the words in the box from outside, with no word to the box that they changed: a letter put in, or one taken out. */
  const changedUnseen = (page: Page, where: number, takeOut: boolean): Promise<void> =>
    editor(page).evaluate(
      (box, [at, out]) => {
        const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
        const nodes: Text[] = [];
        for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) nodes.push(node);
        const node = nodes[at % Math.max(nodes.length, 1)];
        if (!node) box.append('Q');
        else if (out && node.length > 0) node.deleteData(at % node.length, 1);
        else node.insertData(at % (node.length + 1), 'Q');
      },
      [where, takeOut] as const,
    );

  test('keeps the change through Undo and Redo, as a step of its own', async ({ page }) => {
    await startBox(page, 'Heat');
    await editor(page).evaluate((box) => (box.firstChild as Text).appendData(' rises'));
    await page.keyboard.press('Meta+z');
    expect(await typed(page)).toBe('Heat');
    await page.keyboard.press('Meta+Shift+z');
    expect(await typed(page)).toBe('Heat rises');
    await page.keyboard.press('Meta+z');
    await page.keyboard.press('Meta+z');
    expect(await typed(page)).toBe('');
    await page.keyboard.press('Meta+Shift+z');
    await page.keyboard.press('Meta+Shift+z');
    expect(await finish(page)).toBe('Heat rises');
  });

  for (const seed of [1, 2, 3, 4, 5, 6]) {
    test(`at any point among typing, keeps every word through Undo and Redo, and saves what the box shows (seed ${seed})`, async ({ page }) => {
      let state = seed;
      const next = (below: number): number => (state = (state * 48271) % 2147483647) % below;
      await startBox(page);
      for (let step = 0; step < 30; step++) {
        const what = next(8);
        if (what < 2) await page.keyboard.type('abcdefgh'.slice(next(4), 5 + next(3)));
        else if (what === 2) await page.keyboard.press('Enter');
        else if (what === 3) await page.keyboard.press('Backspace');
        else if (what === 4) await press(page, ...Array.from({ length: 1 + next(3) }, () => 'ArrowLeft'));
        else await changedUnseen(page, next(1000), what === 5);
        const words = await typed(page);
        // Undo draws the box from the draft, and Redo draws it again. Neither may know less than the box held.
        await page.keyboard.press('Meta+z');
        await page.keyboard.press('Meta+Shift+z');
        expect(await typed(page), `seed ${seed}, step ${step}`).toBe(words);
      }
      await editor(page).evaluate((box) => box.append('Z'));
      const words = await typed(page);
      expect(await finish(page)).toBe(words);
    });
  }
});

test.describe('while teaching', () => {
  test('no text box is typed in: the Text tool’s key does nothing, and a double-click on words opens nothing', async ({ page }) => {
    await open(page, text('o1', {}));
    await teach(page);
    await page.keyboard.press('t');
    await clickPage(page, 300, 300);
    await expect(editor(page)).toHaveCount(0);
    await wordsOf(element(page, 'o1')).dblclick();
    await expect(editor(page)).toHaveCount(0);
    await expect(page.locator('[contenteditable]')).toHaveCount(0);
  });
});
