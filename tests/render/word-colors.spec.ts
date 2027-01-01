import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import type { Lesson, TextObject, TextRun } from '../../src/format';
import { readLessonFile, writeLessonFile } from '../../src/format';
import { colorDrawn, piecesOf, runsOf } from '../../src/model/runs';
import { colorControlOf, colored, marked, redone, replaced, selected, startDraft, undone } from '../../src/model/text-draft';
import type { TextDraft } from '../../src/model/text-draft';
import { numbersFrom } from '../helpers/numbers';
import { fakeDisk, readDiskFile, saveToDisk } from './helpers/disk';
import { clickPage, clipboardKey, editor, element, openLessonFile, sheet, teach, undoButton, wordsOf } from './helpers/page';

/**
 * Words inside a text box that have a color of their own: how they are
 * drawn wherever a box is drawn, and how a color is put on words in a box
 * that is being typed in. The rules are the model's, which the unit tests
 * hold. Here are the drawing, the control and the keyboard.
 */

const HEAT = 'https://example.com/heat';
const RED = '#c0392b';
const GREEN = '#1e7b34';

const WORDS = { fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
const text = (id: string, change: Partial<TextObject>): TextObject => ({ id, type: 'text', layer: 'middle', z: Number(id.slice(1)), x: 100, y: 60 * Number(id.slice(1)), width: 300, text: 'Read this page now', ...WORDS, ...change });
const lessonOf = (...objects: TextObject[]): Lesson => ({ format: 'openpresent', formatVersion: 2, title: 'Colors', pages: [{ id: 'p1', size: [612, 792], background: null, objects }] });
const color = (start: number, end: number, value = RED, more: Partial<TextRun> = {}): TextRun => ({ start, end, ...more, color: value });

async function open(page: Page, ...objects: TextObject[]): Promise<void> {
  await openLessonFile(page, 'Colors', writeLessonFile({ lesson: lessonOf(...objects), assets: new Map() }));
  await expect(element(page, objects[0]!.id)).toBeVisible();
}

/** The colors above, and the color of a link, as the browser reports them. */
const INK = 'rgb(28, 37, 48)';
const RED_DRAWN = 'rgb(192, 57, 43)';
const GREEN_DRAWN = 'rgb(30, 123, 52)';
const LINK_COLOR = 'rgb(11, 87, 208)';

/** How each stretch of a drawn box's words looks, in order: its words, and what the browser says of how they are drawn. */
const drawnIn = (box: Locator) =>
  box.evaluate((box) => {
    const pieces: Array<{ words: string; color: string; line: string; lineColor: string; weight: string }> = [];
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const style = getComputedStyle(node.parentElement!);
      pieces.push({ words: node.nodeValue!, color: style.color, line: style.textDecorationLine, lineColor: style.textDecorationColor, weight: style.fontWeight });
    }
    return pieces;
  });

const plain = { color: INK, line: 'none', lineColor: INK, weight: '400' };
const red = { color: RED_DRAWN, line: 'none', lineColor: RED_DRAWN, weight: '400' };

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
});

test.describe('a saved text box with a color on some of its words', () => {
  test('is drawn with those words in their color, and its other words in the color of the box', async ({ page }) => {
    await open(page, text('o1', { runs: [color(5, 9), color(10, 14, GREEN, { bold: true })] }));
    await expect(element(page, 'o1')).toHaveText('Read this page now');
    expect(await drawnIn(element(page, 'o1'))).toEqual([
      { ...plain, words: 'Read ' },
      { ...red, words: 'this' },
      { ...plain, words: ' ' },
      { color: GREEN_DRAWN, line: 'none', lineColor: GREEN_DRAWN, weight: '700', words: 'page' },
      { ...plain, words: ' now' },
    ]);
  });

  test('is the same while teaching', async ({ page }) => {
    await open(page, text('o1', { runs: [color(5, 9)] }));
    await teach(page);
    expect(await drawnIn(element(page, 'o1'))).toEqual([
      { ...plain, words: 'Read ' },
      { ...red, words: 'this' },
      { ...plain, words: ' page now' },
    ]);
  });

  test('draws linked words in the color the teacher gave them, still underlined, and other linked words in the color of a link', async ({ page }) => {
    await open(page, text('o1', { runs: [{ start: 0, end: 4, link: HEAT }, color(5, 9, RED, { link: HEAT })] }));
    expect(await drawnIn(element(page, 'o1'))).toEqual([
      { color: LINK_COLOR, line: 'underline', lineColor: LINK_COLOR, weight: '400', words: 'Read' },
      { ...plain, words: ' ' },
      { ...red, line: 'underline', words: 'this' },
      { ...plain, words: ' page now' },
    ]);
  });

  test('draws a color that runs over a line break on both lines, as one stretch', async ({ page }) => {
    await open(page, text('o1', { text: 'Read this\npage now', runs: [color(5, 14)] }));
    expect(await drawnIn(element(page, 'o1'))).toEqual([
      { ...plain, words: 'Read ' },
      { ...red, words: 'this\npage' },
      { ...plain, words: ' now' },
    ]);
  });

  test('draws two colors that touch as two stretches, each in an element that carries how it is drawn and nothing else', async ({ page }) => {
    await open(page, text('o1', { runs: [color(5, 9), color(9, 14, GREEN)] }));
    expect(await element(page, 'o1').evaluate((box) => [...box.querySelectorAll('.op-run')].map((run) => run.outerHTML))).toEqual([
      '<span class="op-run is-colored" style="color: rgb(192, 57, 43);">this</span>',
      '<span class="op-run is-colored" style="color: rgb(30, 123, 52);"> page</span>',
    ]);
  });
});

/** The keys that take the caret to the very start and the very end of a box's words differ between a Mac and the rest. */
const TO_START = process.platform === 'darwin' ? 'Meta+ArrowUp' : 'Control+Home';
/**
 * The app's own keys for Undo and Redo in a box, which are Command with Z on every machine: in the keymap
 * `cmd` is the Command key and never Control. Control with Z, on a machine that is not a Mac, is left to
 * Chrome. Its Undo reaches the box only when Chrome has something of its own to take back there, and its
 * Redo never does, since the box keeps every Undo of Chrome's from happening.
 */
const UNDO = 'Meta+z';
const REDO = 'Meta+Shift+z';
const TO_END = process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End';

/** Opens a saved box to be typed in, with the caret at the end of its words. */
async function reopen(page: Page, id: string): Promise<void> {
  await wordsOf(element(page, id)).dblclick();
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press(TO_END);
}

/** Finishes the box being typed in. */
async function finish(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
}

/** The words of a box and the color each stretch of them is seen in, with stretches of one color side by side as one. */
async function colorsSeen(box: Locator): Promise<Array<[words: string, color: string]>> {
  const seen: Array<[string, string]> = [];
  for (const { words, color } of await drawnIn(box)) {
    const last = seen.at(-1);
    if (last?.[1] === color) last[0] += words;
    else if (words !== '') seen.push([words, color]);
  }
  return seen;
}

test.describe('the box being typed in, when the browser leaves it other than the app drew it, with colors on its words', () => {
  const other = text('o1', { text: 'Title' });

  // Chrome empties such a box down to the element round its last words, and writes the look of the letter that went onto that element as a style.
  for (const [first, last, shown] of [
    [color(0, 4), { start: 5, end: 9, bold: true }, RED_DRAWN],
    [{ start: 0, end: 4, bold: true }, color(5, 9), INK],
    [color(0, 4), color(5, 9, GREEN), RED_DRAWN],
  ] as const) {
    test(`shows what is saved when all its words are deleted after a line break and others typed: ${JSON.stringify([first, last])}`, async ({ page }) => {
      await open(page, other, text('o2', { text: 'Read this', runs: [first, last] }));
      for (const emptied of ['Backspace', 'Delete', 'cut']) {
        await reopen(page, 'o2');
        await page.keyboard.press('Enter');
        await page.keyboard.press('ControlOrMeta+a');
        if (emptied === 'cut') await clipboardKey(page, 'x');
        else await page.keyboard.press(emptied);
        await page.keyboard.type('xyz');
        // The box emptied types on in the color of the first of the words that went, and shows no other.
        expect(await colorsSeen(editor(page)), emptied).toEqual([['xyz', shown]]);
        await finish(page);
        expect(await colorsSeen(element(page, 'o2')), emptied).toEqual([['xyz', shown]]);
        await undoButton(page).click();
      }
    });
  }

  test('is drawn again without anything written onto it that the app did not draw', async ({ page }) => {
    await open(page, other, text('o2', { runs: [color(0, 4), { start: 5, end: 9, bold: true }] }));
    await reopen(page, 'o2');
    const inside = (): Promise<string> => editor(page).evaluate((box) => box.innerHTML);
    const asDrawn = await inside();
    expect(asDrawn).toBe('<span class="op-run is-colored" style="color: rgb(192, 57, 43);">Read</span> <span class="op-run is-bold">this</span> page now');
    for (const written of ['more style', 'another color', 'no style', 'style on words with no color', 'title', 'an element of the browser’s own', 'the class of a color and no color'] as const) {
      await editor(page).evaluate((box, written) => {
        const [colored, bold] = [...box.querySelectorAll('span')] as [HTMLSpanElement, HTMLSpanElement];
        if (written === 'more style') colored.style.fontWeight = '700';
        if (written === 'another color') colored.style.color = 'rgb(30, 123, 52)';
        if (written === 'no style') colored.removeAttribute('style');
        if (written === 'style on words with no color') bold.style.color = 'rgb(192, 57, 43)';
        if (written === 'title') colored.title = 'Heat';
        if (written === 'an element of the browser’s own') box.lastChild!.replaceWith(Object.assign(document.createElement('span'), { style: 'color: rgb(192, 57, 43);', textContent: ' page now' }));
        if (written === 'the class of a color and no color') bold.className = 'op-run is-bold is-colored';
        box.dispatchEvent(new InputEvent('input', { bubbles: true }));
      }, written);
      expect(await inside(), written).toBe(asDrawn);
    }
  });
});

/** Selects letters of the box being typed in with the keys, from one place in its words to another. The same place twice puts the caret there. */
async function select(page: Page, from: number, to: number): Promise<void> {
  await page.keyboard.press(TO_START);
  for (let at = 0; at < from; at++) await page.keyboard.press('ArrowRight');
  for (let at = from; at < to; at++) await page.keyboard.press('Shift+ArrowRight');
}

const textControls = (page: Page): Locator => page.getByRole('region', { name: 'Text' });
const colors = (page: Page): Locator => textControls(page).getByRole('group', { name: 'Color' });
const swatch = (page: Page, name: string): Locator => colors(page).getByRole('button', { name, exact: true });
/** The names of the swatches shown as the color in use: one, or none. */
const pressed = (page: Page): Promise<string[]> => colors(page).locator('button[aria-pressed="true"]').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')!));
const mixedNote = (page: Page): Locator => textControls(page).getByText('More than one color');
/** The words selected in the page, as the browser has them. */
const selectedWords = (page: Page): Promise<string> => page.evaluate(() => getSelection()!.toString());

/**
 * Picks a color with Another color. Chrome's color window cannot be driven
 * from a test, so its field is given the keyboard, as a click gives it, is
 * handed a color, and tells the app it changed, as the window does when a
 * color is chosen in it.
 */
async function pickAnother(page: Page, color: string): Promise<void> {
  const field = colors(page).getByLabel('Another color');
  await field.focus();
  await field.evaluate((field: HTMLInputElement, color) => {
    field.value = color;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }, color);
}

/** What the lesson file holds of each text box once saved: its words, its color and the marks on its words. */
async function kept(page: Page): Promise<Array<Pick<TextObject, 'text' | 'color' | 'runs'>>> {
  await saveToDisk(page);
  const { lesson } = readLessonFile((await readDiskFile(page, 'Colors.op'))!);
  return (lesson.pages[0]!.objects as TextObject[]).map(({ text, color, runs }) => ({ text, color, ...(runs ? { runs } : {}) }));
}

test.describe('a color on words in the box being typed in', () => {
  // Every test begins in a lesson that has one box already, out of the way, so that it has a file to be saved to.
  const other = text('o1', { text: 'Title' });
  const BOX = WORDS.color;

  test('is put on the words selected by a swatch, which leaves the keyboard in the box and the words selected, and is saved on those words', async ({ page }) => {
    await open(page, other, text('o2', {}));
    await reopen(page, 'o2');
    await select(page, 5, 9);
    await swatch(page, 'Red').click();
    await expect(editor(page)).toBeFocused();
    expect(await selectedWords(page)).toBe('this');
    expect(await colorsSeen(editor(page))).toEqual([['Read ', INK], ['this', RED_DRAWN], [' page now', INK]]);
    expect(await pressed(page)).toEqual(['Red']);
    // Typed over, the new word is the color of the one it replaced.
    await page.keyboard.type('that');
    await finish(page);
    expect(await colorsSeen(element(page, 'o2'))).toEqual([['Read ', INK], ['that', RED_DRAWN], [' page now', INK]]);
    expect((await kept(page))[1]).toEqual({ text: 'Read that page now', color: BOX, runs: [color(5, 9)] });
  });

  test('is shown by the control against the color of its own box, whatever that is: words with none are the box’s color', async ({ page }) => {
    await open(page, other, text('o2', { color: GREEN, runs: [color(0, 4)] }));
    await reopen(page, 'o2');
    for (const [from, to, lit, mixed] of [
      [7, 7, ['Green'], false],
      [5, 9, ['Green'], false],
      [0, 4, ['Red'], false],
      [2, 7, [], true],
    ] as const) {
      await select(page, from, to);
      await expect.poll(async () => [await pressed(page), await mixedNote(page).isVisible()], `letters ${from} to ${to}`).toEqual([lit, mixed]);
    }
  });

  test('leaves the box as it is drawn while words are typed in it and beside it: the browser’s own writing of a color is the one looked for', async ({ page }) => {
    await open(page, other, text('o2', { runs: [color(0, 4), color(10, 14, '#1E7B34')] }));
    await reopen(page, 'o2');
    await editor(page).evaluate((box) => {
      (window as unknown as { __drawn: number }).__drawn = 0;
      new MutationObserver((changes) => {
        if (changes.some((change) => change.type === 'childList')) (window as unknown as { __drawn: number }).__drawn += 1;
      }).observe(box, { childList: true });
    });
    // From the last place to the first, so that each is where it was when the box was opened.
    for (const at of [12, 7, 2]) {
      await select(page, at, at);
      await page.keyboard.type('x');
    }
    expect(await colorsSeen(editor(page))).toEqual([['Rexad', RED_DRAWN], [' thxis ', INK], ['paxge', GREEN_DRAWN], [' now', INK]]);
    expect(await page.evaluate(() => (window as unknown as { __drawn: number }).__drawn)).toBe(0);
  });

  /**
   * Drops words on the box being typed in at a place in its words, dragged there with the mouse from
   * another document: a frame put on top of the window for the test, which hands over the words as a drag
   * from another window does. The drag itself is the browser's own, from the press to the drop. (Words
   * dragged from the app's own document are another thing: the browser will not drop those on what is
   * selected in that document.)
   */
  async function dropWords(page: Page, words: string, at: number): Promise<void> {
    const to = await editor(page).evaluate((box, at) => {
      const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      let left = at;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (left <= node.nodeValue!.length) {
          const range = document.createRange();
          range.setStart(node, left);
          const rect = range.getBoundingClientRect();
          return { x: rect.left, y: rect.top + rect.height / 2 };
        }
        left -= node.nodeValue!.length;
      }
      throw new Error(`The box has no letter ${at}.`);
    }, at);
    const from = await page.evaluate(async (words) => {
      const source = document.createElement('iframe');
      source.id = 'dragged-from';
      source.style.cssText = 'position: fixed; left: 0; top: 0; width: 80px; height: 40px; z-index: 99999; border: 0; background: #fff;';
      source.srcdoc = '<body style="margin: 0"><div draggable="true" style="padding: 10px">words</div>';
      await new Promise((loaded) => {
        source.addEventListener('load', loaded);
        document.body.append(source);
      });
      source.contentDocument!.querySelector('div')!.addEventListener('dragstart', (event) => {
        event.dataTransfer!.setData('text/plain', words);
        event.dataTransfer!.effectAllowed = 'copy';
      });
      return { x: 20, y: 20 };
    }, words);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
    await page.locator('#dragged-from').evaluate((source) => source.remove());
  }

  // The draft takes words put in place of a selection as a change to all of it, and would wrongly do so here if it
  // still believed "this" selected when the drop came: "XY" after "this" is "this" with something in its place. It
  // does not, because the browser puts the caret where the words are dropped before it says they are coming.
  for (const [where, at, seen, runs] of [
    ['at the end of the words selected', 9, [['Read ', INK], ['th', RED_DRAWN], ['isXY', GREEN_DRAWN], [' page now', INK]], [color(5, 7), color(7, 11, GREEN)]],
    ['among the words selected', 7, [['Read ', INK], ['thXY', RED_DRAWN], ['is', GREEN_DRAWN], [' page now', INK]], [color(5, 9), color(9, 11, GREEN)]],
    ['at the start of the words selected', 5, [['Read XY', INK], ['th', RED_DRAWN], ['is', GREEN_DRAWN], [' page now', INK]], [color(7, 9), color(9, 11, GREEN)]],
  ] as const) {
    test(`is kept by every letter when words are dragged in from elsewhere and dropped ${where}, and the words dropped are a step to undo`, async ({ page }) => {
      await open(page, other, text('o2', { runs: [color(5, 7), color(7, 9, GREEN)] }));
      await reopen(page, 'o2');
      await select(page, 5, 9);
      await dropWords(page, 'XY', at);
      expect(await colorsSeen(editor(page))).toEqual(seen);
      await page.keyboard.press(UNDO);
      expect(await colorsSeen(editor(page))).toEqual([['Read ', INK], ['th', RED_DRAWN], ['is', GREEN_DRAWN], [' page now', INK]]);
      await page.keyboard.press(REDO);
      expect(await colorsSeen(editor(page))).toEqual(seen);
      await finish(page);
      expect((await kept(page))[1]!.runs).toEqual(runs);
    });
  }

  test('with only a caret, is the color of what is typed next, and changes no word', async ({ page }) => {
    await open(page, other, text('o2', {}));
    await reopen(page, 'o2');
    await swatch(page, 'Green').click();
    await expect(editor(page)).toBeFocused();
    expect(await colorsSeen(editor(page))).toEqual([['Read this page now', INK]]);
    expect(await pressed(page)).toEqual(['Green']);
    await page.keyboard.type(', ok');
    expect(await colorsSeen(editor(page))).toEqual([['Read this page now', INK], [', ok', GREEN_DRAWN]]);
    await finish(page);
    expect((await kept(page))[1]).toEqual({ text: 'Read this page now, ok', color: BOX, runs: [color(18, 22, GREEN)] });
  });

  test('is put on words of a new box too, and a new box typed all in one color is a box of that color', async ({ page }) => {
    await open(page, other);
    await page.keyboard.press('t');
    await clickPage(page, 150, 400);
    await expect(editor(page)).toBeFocused();
    await swatch(page, 'Red').click();
    await page.keyboard.type('Hot');
    await swatch(page, 'Ink').click();
    await page.keyboard.type(' air');
    await finish(page);
    await page.keyboard.press('t');
    await clickPage(page, 150, 500);
    await swatch(page, 'Green').click();
    await page.keyboard.type('rises');
    await finish(page);
    const [, first, second] = await kept(page);
    expect(first).toEqual({ text: 'Hot air', color: BOX, runs: [color(0, 3)] });
    expect(second).toEqual({ text: 'rises', color: GREEN });
  });

  test('is not made the color that new boxes start with, as a mark put on words is not', async ({ page }) => {
    await open(page, other, text('o2', {}));
    await reopen(page, 'o2');
    await select(page, 5, 9);
    await swatch(page, 'Red').click();
    await finish(page);
    await page.keyboard.press('t');
    await clickPage(page, 150, 500);
    await page.keyboard.type('New');
    await finish(page);
    expect((await kept(page))[2]).toEqual({ text: 'New', color: BOX });
  });

  test('has its swatch shown for the caret and for the words selected, and says so when those are of more than one color', async ({ page }) => {
    await open(page, other, text('o2', { runs: [color(5, 9), { start: 10, end: 14, link: HEAT }] }));
    await reopen(page, 'o2');
    // The controls are told of a selection a moment after the key that moved it, so what they show is waited for.
    const shows = async (from: number, to: number, swatches: string[], mixed: boolean): Promise<void> => {
      await select(page, from, to);
      await expect.poll(async () => [await pressed(page), await mixedNote(page).isVisible()], `${from} to ${to}`).toEqual([swatches, mixed]);
    };
    await shows(7, 7, ['Red'], false);
    await shows(2, 2, ['Ink'], false);
    await shows(5, 9, ['Red'], false);
    await shows(0, 4, ['Ink'], false);
    // Grown by two letters, into the red word: nothing else that the controls show is different, and the color is.
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(async () => [await pressed(page), await mixedNote(page).isVisible()]).toEqual([[], true]);
    await shows(2, 7, [], true);
    await shows(7, 12, [], true);
    // Linked words with no color of their own are a link’s color, which is no swatch, and are one color.
    await shows(10, 14, [], false);
    await shows(12, 12, [], false);
    // The box selected and not open shows its own color, and nothing is said of its words.
    await finish(page);
    await wordsOf(element(page, 'o2')).click();
    await expect.poll(async () => [await pressed(page), await mixedNote(page).isVisible()]).toEqual([['Ink'], false]);
  });

  test('picked for every word of the box, is the color of the box once it is left and of no word, but for linked words, which keep it to be drawn in it', async ({ page }) => {
    await open(page, other, text('o2', { runs: [color(5, 9), { start: 10, end: 14, link: HEAT }] }));
    await reopen(page, 'o2');
    await page.keyboard.press('ControlOrMeta+a');
    await swatch(page, 'Green').click();
    expect(await colorsSeen(editor(page))).toEqual([['Read this page now', GREEN_DRAWN]]);
    await finish(page);
    expect(await colorsSeen(element(page, 'o2'))).toEqual([['Read this page now', GREEN_DRAWN]]);
    expect((await kept(page))[1]).toEqual({ text: 'Read this page now', color: GREEN, runs: [{ start: 10, end: 14, link: HEAT, color: GREEN }] });
  });

  test('is a step of the box’s own Undo when it is put on words, and Redo puts it back', async ({ page }) => {
    await open(page, other, text('o2', {}));
    await reopen(page, 'o2');
    await page.keyboard.type('!');
    await select(page, 5, 9);
    await swatch(page, 'Red').click();
    await page.keyboard.press(UNDO);
    expect(await colorsSeen(editor(page))).toEqual([['Read this page now!', INK]]);
    expect(await selectedWords(page)).toBe('this');
    await page.keyboard.press(REDO);
    expect(await colorsSeen(editor(page))).toEqual([['Read ', INK], ['this', RED_DRAWN], [' page now!', INK]]);
    await page.keyboard.press(UNDO);
    await page.keyboard.press(UNDO);
    expect(await colorsSeen(editor(page))).toEqual([['Read this page now', INK]]);
    // Once the box is left, the lesson's Undo takes back all that was done in it as one step.
    await page.keyboard.press(REDO);
    await page.keyboard.press(REDO);
    await finish(page);
    await undoButton(page).click();
    expect(await colorsSeen(element(page, 'o2'))).toEqual([['Read this page now', INK]]);
  });

  test('picked with Another color, a field that takes the keyboard, goes on the words that were selected and hands the keyboard back with them still selected', async ({ page }) => {
    await open(page, other, text('o2', {}));
    await reopen(page, 'o2');
    await select(page, 5, 9);
    await pickAnother(page, '#ab12cd');
    await expect(editor(page)).toBeFocused();
    expect(await selectedWords(page)).toBe('this');
    expect(await colorsSeen(editor(page))).toEqual([['Read ', INK], ['this', 'rgb(171, 18, 205)'], [' page now', INK]]);
    expect(await pressed(page)).toEqual([]);
    await expect(colors(page).getByLabel('Another color')).toHaveValue('#ab12cd');
    // With only a caret, it is the color of what is typed next, and the keyboard is back to type it.
    await select(page, 18, 18);
    await pickAnother(page, '#ab12cd');
    await page.keyboard.type('!');
    await finish(page);
    expect((await kept(page))[1]).toEqual({ text: 'Read this page now!', color: BOX, runs: [color(5, 9, '#ab12cd'), color(18, 19, '#ab12cd')] });
  });

  test('leaves a word chosen by a double-click chosen as the browser chose it, so that Shift with an arrow goes on from it as it would have', async ({ page }) => {
    await open(page, other, text('o2', {}));
    const grown = async (colored: boolean): Promise<string> => {
      await reopen(page, 'o2');
      await editor(page).dblclick({ position: { x: 60, y: 10 } });
      expect(await selectedWords(page)).toBe('this');
      if (colored) await swatch(page, 'Red').click();
      await page.keyboard.press('Shift+ArrowLeft');
      const words = await selectedWords(page);
      await finish(page);
      return words;
    };
    const asTheBrowserHasIt = await grown(false);
    expect(await grown(true)).toBe(asTheBrowserHasIt);
  });

  test('is left alone while a keyboard is part-way through composing a character, and the box is not drawn again under that keyboard', async ({ page }) => {
    await open(page, other, text('o2', {}));
    await reopen(page, 'o2');
    const chrome = await page.context().newCDPSession(page);
    await editor(page).evaluate((box) => {
      (window as unknown as { __drawn: number }).__drawn = 0;
      new MutationObserver((changes) => {
        if (changes.some((change) => change.type === 'childList')) (window as unknown as { __drawn: number }).__drawn += 1;
      }).observe(box, { childList: true });
    });
    await chrome.send('Input.imeSetComposition', { text: 'か', selectionStart: 1, selectionEnd: 1 });
    await swatch(page, 'Red').click();
    expect(await page.evaluate(() => (window as unknown as { __drawn: number }).__drawn)).toBe(0);
    await chrome.send('Input.insertText', { text: '漢' });
    expect(await colorsSeen(editor(page))).toEqual([['Read this page now漢', INK]]);
    // Once the character is committed, the swatch does its work.
    await swatch(page, 'Red').click();
    await page.keyboard.type('!');
    expect(await colorsSeen(editor(page))).toEqual([['Read this page now漢', INK], ['!', RED_DRAWN]]);
  });

  test('is put on words that reached the box with no word to the app, and keeps those words', async ({ page }) => {
    await open(page, other, text('o2', {}));
    await reopen(page, 'o2');
    await select(page, 0, 4);
    // Words put in by a script, as something added to the browser might: nothing tells the app of them.
    await editor(page).evaluate((box) => box.append(' today'));
    await swatch(page, 'Red').click();
    expect(await colorsSeen(editor(page))).toEqual([['Read', RED_DRAWN], [' this page now today', INK]]);
  });
});

test.describe('a color given to a text box that is selected and not open', () => {
  test('is the color of the whole box, and is taken off its words, as one step', async ({ page }) => {
    await open(page, text('o1', { runs: [color(0, 4), { start: 5, end: 9, bold: true, color: GREEN }, { start: 10, end: 14, link: HEAT, color: RED }] }));
    await wordsOf(element(page, 'o1')).click();
    await swatch(page, 'Green').click();
    // The linked word has no color of its own now, and is a link's color again.
    expect(await colorsSeen(element(page, 'o1'))).toEqual([['Read this ', GREEN_DRAWN], ['page', LINK_COLOR], [' now', GREEN_DRAWN]]);
    expect(await kept(page)).toEqual([{ text: 'Read this page now', color: GREEN, runs: [{ start: 5, end: 9, bold: true }, { start: 10, end: 14, link: HEAT }] }]);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Change Text/);
    await undoButton(page).click();
    expect(await colorsSeen(element(page, 'o1'))).toEqual([['Read', RED_DRAWN], [' ', INK], ['this', GREEN_DRAWN], [' ', INK], ['page', RED_DRAWN], [' now', INK]]);
  });
});

test.describe('any run of typing, selecting and coloring in a box', () => {
  const SWATCHES = [['Red', RED], ['Green', GREEN], ['Ink', WORDS.color]] as const;
  /** A color a lesson holds, as the browser reports it drawn: and a link's, for words that `colorDrawn` gives none. */
  const drawnAs = (held: string | null): string => (held === null ? LINK_COLOR : `rgb(${[1, 3, 5].map((at) => parseInt(held.slice(at, at + 2), 16)).join(', ')})`);
  /** The color each letter of some marked words is drawn in, in a box of a color, by the model's own rule. */
  const lettersBy = (words: string, runs: readonly TextRun[], boxColor: string): string[] => piecesOf(words, runs).flatMap(({ text, marks }) => Array.from({ length: text.length }, () => drawnAs(colorDrawn(marks, boxColor))));
  /** The color each letter of a drawn box is seen in. */
  const lettersSeen = async (box: Locator): Promise<string[]> => (await drawnIn(box)).flatMap(({ words, color }) => Array.from({ length: words.length }, () => color));

  test('leaves the open box, the draft the model keeps of it, and the box that is saved agreeing on the color of every letter', async ({ page }) => {
    test.slow();
    await open(page, text('o1', { text: 'Title' }));
    for (let seed = 1; seed <= 8; seed++) {
      const next = numbersFrom(seed);
      const upTo = (count: number): number => Math.floor(next() * count);
      const id = `o${seed + 1}`;
      // A box of its own for each seed, begun with a colored word and a linked one: made by a step of the lesson, and opened as a teacher opens one.
      const begun = text(id, { text: 'Read this', y: 60 + 40 * seed, runs: [color(0, 4), { start: 5, end: 9, link: HEAT }] });
      await openLessonFile(page, 'Colors', writeLessonFile({ lesson: lessonOf(text('o1', { text: 'Title', y: 20 }), begun), assets: new Map() }));
      await reopen(page, id);
      /** The same box as the model alone has it: every thing done to the box is done to this by the model's own functions. */
      let draft: TextDraft = startDraft(begun.text, runsOf(begun));

      for (let step = 0; step < 30; step++) {
        const note = `seed ${seed}, step ${step}`;
        const [from, to] = [Math.min(draft.selection.anchor, draft.selection.focus), Math.max(draft.selection.anchor, draft.selection.focus)];
        const what = upTo(10);
        if (what < 3) {
          const start = upTo(draft.words.length + 1);
          const end = Math.min(draft.words.length, start + upTo(4));
          // A selection that is already the one wanted is no move, to the model and to a teacher. The keys would
          // get there by way of the start of the words, and whether the box saw that on the way depends on the moment:
          // seen, it is a move, and a color waiting for what is typed next is dropped.
          if (start !== draft.selection.anchor || end !== draft.selection.focus) await select(page, start, end);
          draft = selected(draft, start, end);
        } else if (what < 5) {
          const letter = 'ab '[upTo(3)]!;
          await page.keyboard.type(letter);
          draft = replaced(draft, from, to, letter, 'typing');
        } else if (what < 6) {
          await page.keyboard.press('Backspace');
          draft = replaced(draft, to > from ? from : from - 1, to, '', 'deleting');
        } else if (what < 8) {
          const [name, value] = SWATCHES[upTo(SWATCHES.length)]!;
          await swatch(page, name).click();
          draft = colored(draft, value);
        } else if (what < 9) {
          await textControls(page).getByRole('button', { name: 'Bold', exact: true }).click();
          draft = marked(draft, 'bold');
        } else {
          const back = upTo(2) === 0;
          await page.keyboard.press(back ? UNDO : REDO);
          draft = back ? undone(draft) : redone(draft);
        }
        expect((await editor(page).evaluate((box) => box.textContent)) === draft.words, note).toBe(true);
        expect(await lettersSeen(editor(page)), note).toEqual(lettersBy(draft.words, draft.runs, WORDS.color));
        // And the control shows what the model says it should: the one swatch, or none.
        const shown = colorControlOf(draft, WORDS.color);
        const named = SWATCHES.find(([, value]) => value === shown.color)?.[0];
        await expect.poll(async () => [await pressed(page), await mixedNote(page).isVisible()], note).toEqual([named ? [named] : [], shown.mixed]);
      }
      // A box left with nothing to see is removed, which is another rule: it is given a letter, in whatever color is next.
      if (draft.words.trim() === '') {
        const [from, to] = [Math.min(draft.selection.anchor, draft.selection.focus), Math.max(draft.selection.anchor, draft.selection.focus)];
        await page.keyboard.type('x');
        draft = replaced(draft, from, to, 'x', 'typing');
      }
      const wanted = lettersBy(draft.words, draft.runs, WORDS.color);
      await finish(page);
      const words = draft.words.replace(/\n+$/, '');
      expect(await lettersSeen(element(page, id)), `seed ${seed}, the box left`).toEqual(wanted.slice(0, words.length));
      await saveToDisk(page);
      const saved = readLessonFile((await readDiskFile(page, 'Colors.op'))!).lesson.pages[0]!.objects.find((object) => object.id === id) as TextObject;
      expect(saved.text, `seed ${seed}, the words saved`).toBe(words);
      expect(lettersBy(saved.text, runsOf(saved), saved.color), `seed ${seed}, the box saved`).toEqual(wanted.slice(0, words.length));
    }
  });
});
