import { expect, test } from '@playwright/test';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import type { Lesson, TextObject, TextRun } from '../../src/format';
import { readLessonFile, writeLessonFile } from '../../src/format';
import { fakeDisk, readDiskFile, saveToDisk } from './helpers/disk';
import { boxes, clickPage, clipboardKey, editor, element, openLessonFile, sheet, teach, undoButton, wordsOf } from './helpers/page';

/**
 * Words inside a text box that are bold, italic, underlined, or set below or
 * above the line: how they are drawn wherever a box is drawn, and how they
 * are made and changed in a box that is being typed in.
 */

const FONT_SIZE = 18;
const LINE = FONT_SIZE * 1.25;
const WORDS = { fontSize: FONT_SIZE, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
const text = (id: string, change: Partial<TextObject>): TextObject => ({ id, type: 'text', layer: 'middle', z: Number(id.slice(1)), x: 100, y: 60 * Number(id.slice(1)), width: 300, text: 'Heat rises', ...WORDS, ...change });
const lessonOf = (...objects: TextObject[]): Lesson => ({ format: 'openpresent', formatVersion: 2, title: 'Marks', pages: [{ id: 'p1', size: [612, 792], background: null, objects }] });

async function open(page: Page, ...objects: TextObject[]): Promise<void> {
  await openLessonFile(page, 'Marks', writeLessonFile({ lesson: lessonOf(...objects), assets: new Map() }));
  await expect(element(page, objects[0]!.id)).toBeVisible();
}

const bold = (start: number, end: number): TextRun => ({ start, end, bold: true });

/** How each stretch of a drawn box's words looks, in order: its words, and what the browser says of how they are drawn. */
const drawn = (page: Page, id: string) => drawnIn(element(page, id));
const drawnIn = (box: Locator) =>
  box.evaluate((box) => {
    const pieces: Array<{ words: string; weight: string; slant: string; line: string; raised: string; size: string }> = [];
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const style = getComputedStyle(node.parentElement!);
      pieces.push({ words: node.nodeValue!, weight: style.fontWeight, slant: style.fontStyle, line: style.textDecorationLine, raised: style.verticalAlign, size: style.fontSize });
    }
    return pieces;
  });

const plain = { weight: '400', slant: 'normal', line: 'none', raised: 'baseline', size: `${FONT_SIZE}px` };

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
});

test.describe('a saved text box with marks on its words', () => {
  test('is drawn with each stretch as it is marked, and its words read as they did', async ({ page }) => {
    await open(page, text('o1', { text: 'Heat rises H2O x2', runs: [bold(0, 4), { start: 5, end: 10, italic: true, underline: true }, { start: 12, end: 13, shift: 'sub' }, { start: 16, end: 17, shift: 'super' }] }));
    await expect(element(page, 'o1')).toHaveText('Heat rises H2O x2');
    // Rounded as Chrome reports it: the product itself is a hair over, as halves and tenths are in a computer.
    const small = { size: `${Math.round(FONT_SIZE * 0.65 * 1000) / 1000}px` };
    expect(await drawn(page, 'o1')).toEqual([
      { ...plain, words: 'Heat', weight: '700' },
      { ...plain, words: ' ' },
      { ...plain, words: 'rises', slant: 'italic', line: 'underline' },
      { ...plain, words: ' H' },
      { ...plain, ...small, words: '2', raised: 'sub' },
      { ...plain, words: 'O x' },
      { ...plain, ...small, words: '2', raised: 'super' },
    ]);
  });

  test('is the same while teaching', async ({ page }) => {
    await open(page, text('o1', { runs: [bold(0, 4)] }));
    await teach(page);
    expect(await drawn(page, 'o1')).toEqual([{ ...plain, words: 'Heat', weight: '700' }, { ...plain, words: ' rises' }]);
  });

  test('is bold throughout when the box is, whatever its words say, and a word of it can be italic besides', async ({ page }) => {
    await open(page, text('o1', { bold: true, runs: [{ start: 5, end: 10, italic: true }] }));
    expect(await drawn(page, 'o1')).toEqual([{ ...plain, words: 'Heat ', weight: '700' }, { ...plain, words: 'rises', weight: '700', slant: 'italic' }]);
  });

  test('is as tall with letters below and above the line as without: they do not move its lines apart', async ({ page }) => {
    await open(
      page,
      text('o1', { text: 'H2O and x2\nH2O and x2\nH2O and x2' }),
      text('o2', { text: 'H2O and x2\nH2O and x2\nH2O and x2', runs: [{ start: 1, end: 2, shift: 'sub' }, { start: 9, end: 10, shift: 'super' }, { start: 12, end: 13, shift: 'sub' }, { start: 20, end: 21, shift: 'super' }] }),
    );
    // In the page's own points, whatever size the page is shown at, and to the whole point, as the browser gives it.
    const height = (id: string): Promise<number> => element(page, id).evaluate((box) => (box as HTMLElement).offsetHeight);
    expect(await height('o1')).toBe(Math.round(LINE * 3));
    expect(await height('o2')).toBe(await height('o1'));
  });

  test('that hugs its words is as wide as they are drawn, bold words and all, and is held by all of them', async ({ page }) => {
    await open(page, text('o1', { autoWidth: true, text: 'Heat rises fast' }), text('o2', { autoWidth: true, text: 'Heat rises fast', runs: [bold(0, 15)] }), text('o3', { autoWidth: true, text: 'Heat rises fast', bold: true }));
    const width = async (id: string): Promise<number> => (await element(page, id).boundingBox())!.width;
    // Every letter bold by its words is as wide as every letter bold by its box, and wider than plain.
    expect(await width('o2')).toBeCloseTo(await width('o3'), 1);
    expect(await width('o2')).toBeGreaterThan((await width('o1')) + 3);
    const held = async (id: string): Promise<number> => (await element(page, id).locator('.op-text-hold').boundingBox())!.width;
    expect(await held('o2')).toBeCloseTo(await width('o2'), 0);
  });

  test('is drawn again when its marks change and its words do not', async ({ page }) => {
    await open(page, text('o1', { runs: [bold(0, 4)] }));
    await element(page, 'o1').locator('.op-text-hold').click();
    await page.getByRole('region', { name: 'Text' }).getByRole('button', { name: 'Bold', exact: true }).click();
    expect(await drawn(page, 'o1')).toEqual([{ ...plain, words: 'Heat rises', weight: '700' }]);
    await page.getByRole('button', { name: 'Undo' }).click();
    expect(await drawn(page, 'o1')).toEqual([{ ...plain, words: 'Heat', weight: '700' }, { ...plain, words: ' rises' }]);
  });
});

/**
 * The words of a box as they are seen, written in one line: each stretch
 * that is marked has its marks before it, `b` bold, `i` italic, `u`
 * underlined, `_` below the line and `^` above it, and stretches are parted
 * by `|`. "Heat" bold and then " rises" is `b:Heat| rises`.
 */
async function seen(box: Locator): Promise<string> {
  const stretches: Array<{ marks: string; words: string }> = [];
  for (const piece of await drawnIn(box)) {
    const marks = `${piece.weight === '700' ? 'b' : ''}${piece.slant === 'italic' ? 'i' : ''}${piece.line === 'underline' ? 'u' : ''}${piece.raised === 'sub' ? '_' : ''}${piece.raised === 'super' ? '^' : ''}`;
    const last = stretches.at(-1);
    if (last?.marks === marks) last.words += piece.words;
    else stretches.push({ marks, words: piece.words });
  }
  return stretches.map(({ marks, words }) => (marks === '' ? words : `${marks}:${words}`)).join('|');
}

const MAC = process.platform === 'darwin';
const control = (page: Page, name: string): Locator => page.getByRole('region', { name: 'Text' }).getByRole('button', { name, exact: true });

/** Starts a new box with the Text tool and types words in it. */
async function startBox(page: Page, words = ''): Promise<void> {
  await page.keyboard.press('t');
  await clickPage(page, 150, 400);
  await expect(editor(page)).toBeFocused();
  if (words !== '') await page.keyboard.type(words);
}

/** Opens a saved box to be typed in, with the caret at the end of its words. */
async function reopen(page: Page, id: string): Promise<void> {
  await wordsOf(element(page, id)).dblclick();
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press(MAC ? 'Meta+ArrowDown' : 'Control+End');
}

/** Selects letters of the box being typed in with the keys, from one place in its words to another. */
async function select(page: Page, from: number, to: number): Promise<void> {
  await page.keyboard.press(MAC ? 'Meta+ArrowUp' : 'Control+Home');
  for (let at = 0; at < from; at++) await page.keyboard.press('ArrowRight');
  for (let at = from; at < to; at++) await page.keyboard.press('Shift+ArrowRight');
}

/** Finishes the box being typed in. */
async function finish(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
}

/** What the lesson file holds of each text box once saved: its words, whether the box is bold or italic, and the marks on its words. */
async function kept(page: Page): Promise<Array<Pick<TextObject, 'text' | 'bold' | 'italic' | 'runs'>>> {
  await saveToDisk(page);
  const { lesson } = readLessonFile((await readDiskFile(page, 'Marks.op'))!);
  return (lesson.pages[0]!.objects as TextObject[]).map(({ text, bold, italic, runs }) => ({ text, bold, italic, ...(runs ? { runs } : {}) }));
}

async function copyWords(context: BrowserContext, page: Page, words: string): Promise<void> {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate((text) => navigator.clipboard.writeText(text), words);
}

test.describe('marks on words in the box being typed in', () => {
  // Every test begins in a lesson that has one box already, out of the way, so that it has a file to be saved to.
  const other = text('o1', { text: 'Title' });
  const heat = (change: Partial<TextObject> = {}): TextObject => text('o2', { text: 'Heat rises', ...change });

  test('are put on the words selected by a button, and taken off by it, with the keyboard and the selection left where they were', async ({ page }) => {
    await open(page, other, heat());
    await reopen(page, 'o2');
    await select(page, 0, 4);
    await control(page, 'Bold').click();
    await expect(editor(page)).toBeFocused();
    expect(await seen(editor(page))).toBe('b:Heat| rises');
    await expect(control(page, 'Bold')).toHaveAttribute('aria-pressed', 'true');
    await control(page, 'Italic').click();
    await control(page, 'Underline').click();
    expect(await seen(editor(page))).toBe('biu:Heat| rises');
    // What is typed takes the place of what is still selected, and has its marks.
    await control(page, 'Bold').click();
    expect(await seen(editor(page))).toBe('iu:Heat| rises');
    await page.keyboard.type('Air');
    expect(await seen(editor(page))).toBe('iu:Air| rises');
  });

  test('are put on and taken off by their keys: Command with B, I and U, with a comma for below the line and a full stop for above', async ({ page }) => {
    await open(page, other, heat());
    await reopen(page, 'o2');
    await select(page, 5, 10);
    for (const [key, shown] of [['b', 'Heat |b:rises'], ['i', 'Heat |bi:rises'], ['u', 'Heat |biu:rises'], ['b', 'Heat |iu:rises'], ['i', 'Heat |u:rises'], ['u', 'Heat rises'], [',', 'Heat |_:rises'], ['.', 'Heat |^:rises'], ['.', 'Heat rises']] as const) {
      await page.keyboard.press(`Meta+${key}`);
      expect(await seen(editor(page)), key).toBe(shown);
    }
    expect(await editor(page).evaluate((box: HTMLElement) => box.innerText)).toBe('Heat rises');
  });

  test('pressed with only a caret, are those of what is typed next, until pressed again', async ({ page }) => {
    await open(page, other);
    await startBox(page, 'Heat ');
    await page.keyboard.press('Meta+b');
    await expect(control(page, 'Bold')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.type('rises');
    await control(page, 'Bold').click();
    await expect(control(page, 'Bold')).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.type(' up');
    expect(await seen(editor(page))).toBe('Heat |b:rises| up');
    await finish(page);
    expect((await kept(page))[1]).toEqual({ text: 'Heat rises up', bold: false, italic: false, runs: [{ start: 5, end: 10, bold: true }] });
  });

  test('below the line go on being typed until the button is pressed again, and one above the line takes the place of one below', async ({ page }) => {
    await open(page, other);
    await startBox(page, 'H');
    await control(page, 'Subscript').click();
    await page.keyboard.type('2x');
    // A slip, put right: what is typed next is still below the line.
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('2');
    await expect(control(page, 'Subscript')).toHaveAttribute('aria-pressed', 'true');
    await control(page, 'Subscript').click();
    await page.keyboard.type('O x');
    await control(page, 'Superscript').click();
    await page.keyboard.type('2');
    expect(await seen(editor(page))).toBe('H|_:2|O x|^:2');
    // The same letter is never both: made the one, it is no longer the other.
    await select(page, 1, 2);
    await control(page, 'Superscript').click();
    expect(await seen(editor(page))).toBe('H|^:2|O x|^:2');
    await expect(control(page, 'Subscript')).toHaveAttribute('aria-pressed', 'false');
    await finish(page);
    expect((await kept(page))[1]!.runs).toEqual([{ start: 1, end: 2, shift: 'super' }, { start: 5, end: 6, shift: 'super' }]);
  });

  test('are shown by their buttons for where the caret is, and for words selected only if all of them have the mark', async ({ page }) => {
    await open(page, other, heat({ runs: [bold(0, 4)] }));
    await reopen(page, 'o2');
    await expect(control(page, 'Bold')).toHaveAttribute('aria-pressed', 'false');
    await select(page, 2, 2);
    await expect(control(page, 'Bold')).toHaveAttribute('aria-pressed', 'true');
    await select(page, 1, 3);
    await expect(control(page, 'Bold')).toHaveAttribute('aria-pressed', 'true');
    await select(page, 2, 7);
    await expect(control(page, 'Bold')).toHaveAttribute('aria-pressed', 'false');
    // Put on words of which only some had it, it is put on all of them.
    await control(page, 'Bold').click();
    expect(await seen(editor(page))).toBe('b:Heat ri|ses');
  });

  test('are given to new letters as the letter before them has them, at the end of marked words and at their start', async ({ page }) => {
    await open(page, other, heat({ runs: [{ start: 5, end: 10, bold: true }] }));
    await reopen(page, 'o2');
    await page.keyboard.type('!');
    await select(page, 5, 5);
    await page.keyboard.type('and ');
    await select(page, 0, 0);
    await page.keyboard.type('So ');
    expect(await seen(editor(page))).toBe('So Heat and |b:rises!');
  });

  test('go on across a line break made with Enter inside marked words', async ({ page }) => {
    await open(page, other, heat({ runs: [bold(0, 10)] }));
    await reopen(page, 'o2');
    await select(page, 4, 5);
    await page.keyboard.press('Enter');
    expect(await seen(editor(page))).toBe('b:Heat\nrises');
    await finish(page);
    expect((await kept(page))[1]).toEqual({ text: 'Heat\nrises', bold: true, italic: false });
  });

  test('are given to pasted words as the letter before the caret has them, whatever the words had where they were copied', async ({ context, page }) => {
    await open(page, other, heat({ runs: [bold(0, 4)] }));
    await reopen(page, 'o2');
    await copyWords(context, page, 'ed air');
    await select(page, 4, 4);
    await clipboardKey(page, 'v');
    expect(await seen(editor(page))).toBe('b:Heated air| rises');
    await page.keyboard.press(MAC ? 'Meta+ArrowDown' : 'Control+End');
    await clipboardKey(page, 'v');
    expect(await seen(editor(page))).toBe('b:Heated air| risesed air');
  });

  test('stay on the letters left when words are cut from across them, deleted whole, or typed over', async ({ page }) => {
    await open(page, other, heat({ runs: [bold(0, 4), { start: 5, end: 10, italic: true }] }));
    await reopen(page, 'o2');
    await select(page, 2, 7);
    await clipboardKey(page, 'x');
    expect(await seen(editor(page))).toBe('b:He|i:ses');
    // The bold letters deleted whole: what is typed there is as the letter before, and at the very start as the first.
    await select(page, 0, 2);
    await page.keyboard.press('Backspace');
    await page.keyboard.type('Ri');
    expect(await seen(editor(page))).toBe('i:Rises');
    // What was cut, pasted back, is as the letter before the caret, whatever it was when it was cut.
    await clipboardKey(page, 'v');
    expect(await seen(editor(page))).toBe('i:Riat rises');
    // All selected and typed over: the words typed are as the first letter was.
    await page.keyboard.press(MAC ? 'Meta+a' : 'Control+a');
    await page.keyboard.type('Cold');
    expect(await seen(editor(page))).toBe('i:Cold');
  });

  test('are right once a keyboard that composes its characters has committed them inside marked words, and the box is not drawn again under it', async ({ page }) => {
    await open(page, other, heat({ runs: [bold(0, 4)] }));
    await reopen(page, 'o2');
    await select(page, 2, 2);
    const chrome = await page.context().newCDPSession(page);
    await editor(page).evaluate((box) => {
      (window as unknown as { __drawn: number }).__drawn = 0;
      new MutationObserver((changes) => {
        if (changes.some((change) => change.type === 'childList')) (window as unknown as { __drawn: number }).__drawn += 1;
      }).observe(box, { childList: true });
    });
    await chrome.send('Input.imeSetComposition', { text: 'か', selectionStart: 1, selectionEnd: 1 });
    await chrome.send('Input.imeSetComposition', { text: 'かん', selectionStart: 2, selectionEnd: 2 });
    expect(await page.evaluate(() => (window as unknown as { __drawn: number }).__drawn)).toBe(0);
    await chrome.send('Input.insertText', { text: '漢' });
    expect(await seen(editor(page))).toBe('b:He漢at| rises');
    await page.keyboard.type('!');
    expect(await seen(editor(page))).toBe('b:He漢!at| rises');
  });

  test('are taken back and put back by Undo and Redo in the box, a mark put on words being a step of its own', async ({ page }) => {
    await open(page, other);
    await startBox(page, 'Heat rises');
    await select(page, 0, 4);
    await page.keyboard.press('Meta+b');
    await page.keyboard.press('Meta+i');
    await page.keyboard.press(MAC ? 'Meta+ArrowDown' : 'Control+End');
    await page.keyboard.type(' up');
    const back: string[] = [];
    for (let presses = 0; presses < 4; presses++) {
      await page.keyboard.press('Meta+z');
      back.push(await seen(editor(page)));
    }
    expect(back).toEqual(['bi:Heat| rises', 'b:Heat| rises', 'Heat rises', '']);
    await page.keyboard.press('Meta+Shift+z');
    await page.keyboard.press('Meta+Shift+z');
    expect(await seen(editor(page))).toBe('b:Heat| rises');
    // What was selected when the mark was put on is selected again, so the next mark goes on the same words.
    await page.keyboard.press('Meta+u');
    expect(await seen(editor(page))).toBe('bu:Heat| rises');
    await page.keyboard.press('Meta+z');
    await page.keyboard.type('Cold');
    expect(await seen(editor(page))).toBe('b:Cold| rises');
  });

  test('are saved as the box showed them, and a box left and opened again shows the same', async ({ page }) => {
    await open(page, other);
    await startBox(page, 'H2O and x2 are 🔥');
    for (const [from, to, key] of [[1, 2, ','], [9, 10, '.'], [0, 3, 'b'], [4, 7, 'u'], [15, 17, 'i']] as const) {
      await select(page, from, from);
      // A face takes two places in the words and one press of an arrow.
      for (let at = from; at < to; at += from === 15 ? 2 : 1) await page.keyboard.press('Shift+ArrowRight');
      await page.keyboard.press(`Meta+${key}`);
    }
    const shown = await seen(editor(page));
    expect(shown).toBe('b:H|b_:2|b:O| |u:and| x|^:2| are |i:🔥');
    await finish(page);
    expect(await seen(boxes(page).nth(1))).toBe(shown);
    expect((await kept(page))[1]).toEqual({
      text: 'H2O and x2 are 🔥',
      bold: false,
      italic: false,
      runs: [
        { start: 0, end: 1, bold: true },
        { start: 1, end: 2, bold: true, shift: 'sub' },
        { start: 2, end: 3, bold: true },
        { start: 4, end: 7, underline: true },
        { start: 9, end: 10, shift: 'super' },
        { start: 15, end: 17, italic: true },
      ],
    });
    await boxes(page).nth(1).locator('.op-text-hold').dblclick();
    await expect(editor(page)).toBeFocused();
    expect(await seen(editor(page))).toBe(shown);
    // Left with nothing changed, it is no change to the lesson.
    await finish(page);
    await expect(page.locator('header .state')).toHaveCount(0);
  });

  test('that come to be on every letter of a box are saved as the box’s own, and a bold box with a word made plain is saved as its other words bold', async ({ page }) => {
    await open(page, other, heat(), text('o3', { text: 'Cold sinks', bold: true }));
    await reopen(page, 'o2');
    await page.keyboard.press(MAC ? 'Meta+a' : 'Control+a');
    await page.keyboard.press('Meta+b');
    await finish(page);
    await reopen(page, 'o3');
    expect(await seen(editor(page))).toBe('b:Cold sinks');
    await select(page, 5, 10);
    await page.keyboard.press('Meta+b');
    expect(await seen(editor(page))).toBe('b:Cold |sinks');
    await finish(page);
    expect((await kept(page)).slice(1)).toEqual([
      { text: 'Heat rises', bold: true, italic: false },
      { text: 'Cold sinks', bold: false, italic: false, runs: [{ start: 0, end: 5, bold: true }] },
    ]);
  });

  test('typed in a new box are bold from the first letter when Bold was pressed before the box was begun, and the box is saved bold', async ({ page }) => {
    await open(page, other);
    await page.keyboard.press('t');
    await control(page, 'Bold').click();
    await clickPage(page, 150, 400);
    await expect(control(page, 'Bold')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.type('Heat');
    // Typed, taken back and typed again, it is bold still.
    await page.keyboard.press('Meta+z');
    await page.keyboard.type('Cold');
    expect(await seen(editor(page))).toBe('b:Cold');
    await finish(page);
    expect((await kept(page))[1]).toEqual({ text: 'Cold', bold: true, italic: false });
  });
});

test.describe('the box being typed in, when the browser leaves it other than the app drew it', () => {
  const other = text('o1', { text: 'Title' });
  const SELECT_ALL = MAC ? 'Meta+a' : 'Control+a';
  const inside = (page: Page): Promise<string> => editor(page).evaluate((box) => box.innerHTML);

  // Chrome empties such a box down to the element round its last words, and writes the look of the letter that went onto that element.
  for (const [first, last, shown] of [
    [{ bold: true }, { underline: true }, 'b:xyz'],
    [{ italic: true }, { bold: true }, 'i:xyz'],
    [{ underline: true }, { bold: true }, 'u:xyz'],
    [{ shift: 'sub' }, { bold: true }, '_:xyz'],
  ] as const) {
    test(`shows what is saved when all its words are deleted after a line break and others typed: ${shown}`, async ({ page }) => {
      await open(page, other, text('o2', { runs: [{ start: 0, end: 4, ...first }, { start: 5, end: 10, ...last }] }));
      for (const emptied of ['Backspace', 'Delete', 'cut']) {
        await reopen(page, 'o2');
        await page.keyboard.press('Enter');
        await page.keyboard.press(SELECT_ALL);
        if (emptied === 'cut') await clipboardKey(page, 'x');
        else await page.keyboard.press(emptied);
        await page.keyboard.type('xyz');
        // The box emptied types on in the marks of the first of the words that went, and shows no other.
        expect(await seen(editor(page)), emptied).toBe(shown);
        await finish(page);
        expect(await seen(element(page, 'o2')), emptied).toBe(shown);
        await undoButton(page).click();
      }
    });
  }

  test('types on in the marks of the first of the words that went, when it is emptied after a line break that had other marks', async ({ page }) => {
    await open(page, other, text('o2', { runs: [bold(0, 4)] }));
    await reopen(page, 'o2');
    await page.keyboard.press('Enter');
    await page.keyboard.press(SELECT_ALL);
    await page.keyboard.press('Backspace');
    await expect(control(page, 'Bold')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.type('xy');
    expect(await seen(editor(page))).toBe('b:xy');
    await finish(page);
    expect((await kept(page))[1]).toEqual({ text: 'xy', bold: true, italic: false });
  });

  test('holds nothing once it is emptied, as a box just begun holds nothing', async ({ page }) => {
    await open(page, other, text('o2', { runs: [bold(0, 4)] }));
    await reopen(page, 'o2');
    // Chrome leaves a line break of its own in a box it has emptied, which is no word of the box's.
    for (let letter = 0; letter < 10; letter++) await page.keyboard.press('Backspace');
    expect(await inside(page)).toBe('');
  });

  test('is drawn again without anything written onto it that the app did not draw', async ({ page }) => {
    await open(page, other, text('o2', { runs: [bold(0, 4)] }));
    await reopen(page, 'o2');
    const asDrawn = await inside(page);
    for (const written of ['style', 'title', 'element', 'empty'] as const) {
      await editor(page).evaluate((box, written) => {
        const marked = box.querySelector('span')!;
        if (written === 'style') marked.style.fontStyle = 'italic';
        if (written === 'title') marked.title = 'Heat';
        if (written === 'element') marked.innerHTML = '<b>Heat</b>';
        if (written === 'empty') box.append(document.createElement('span'));
        box.dispatchEvent(new InputEvent('input', { bubbles: true }));
      }, written);
      expect(await inside(page), written).toBe(asDrawn);
    }
  });


  test('reads a line the browser begins as an element as a line break, where the words before it do not end with one', async ({ page }) => {
    await open(page, other, text('o2', { text: 'ab' }));
    await reopen(page, 'o2');
    await editor(page).evaluate((box) => {
      const line = document.createElement('div');
      line.textContent = 'two';
      box.append(line);
      box.dispatchEvent(new InputEvent('input', { bubbles: true }));
    });
    expect(await inside(page)).toBe('ab\ntwo');
    await finish(page);
    expect((await kept(page))[1]!.text).toBe('ab\ntwo');
  });

  test('has a mark put on words that reached it with no word to the app, and keeps the words', async ({ page }) => {
    await open(page, other, text('o2', { text: 'Heat' }));
    await reopen(page, 'o2');
    // Changed as a script or something added to the browser changes it: the app is not told.
    await editor(page).evaluate((box) => {
      box.firstChild!.textContent = 'Heat rises';
      getSelection()!.setBaseAndExtent(box.firstChild!, 5, box.firstChild!, 10);
    });
    await control(page, 'Bold').click();
    expect(await seen(editor(page))).toBe('Heat |b:rises');
  });

  test('saves no mark past the end of its words, when marked line breaks at the end are left off', async ({ page }) => {
    await open(page, other);
    await startBox(page, 'Hi');
    await page.keyboard.press('Meta+u');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await finish(page);
    expect((await kept(page))[1]).toEqual({ text: 'Hi', bold: false, italic: false });
  });

  test('keeps a selection as the browser had it when a mark is put on it: the next arrow with Shift moves the end it would have moved', async ({ page }) => {
    await open(page, other, text('o2', { text: 'Heat rises fast' }));
    const chosen = (): Promise<string> => page.evaluate(() => getSelection()!.toString());
    // What Chrome itself does with a word chosen by a double-click and with all the words, when the box is not drawn again.
    const after = async (choose: () => Promise<void>, arrow: string, mark: boolean): Promise<string> => {
      await reopen(page, 'o2');
      await choose();
      if (mark) await page.keyboard.press('Meta+i');
      await page.keyboard.press(arrow);
      const words = await chosen();
      await page.keyboard.press('Escape');
      await expect(editor(page)).toHaveCount(0);
      if (mark) await undoButton(page).click();
      return words;
    };
    const word = async (): Promise<void> => {
      const box = (await editor(page).boundingBox())!;
      await page.mouse.dblclick(box.x + box.width * 0.2, box.y + box.height / 2);
      expect(await chosen()).toBe('rises');
    };
    const all = (): Promise<void> => page.keyboard.press(SELECT_ALL);
    const backward = async (): Promise<void> => {
      await page.keyboard.press('Shift+ArrowLeft');
      await page.keyboard.press('Shift+ArrowLeft');
    };
    for (const choose of [word, all, backward]) {
      for (const arrow of ['Shift+ArrowLeft', 'Shift+ArrowRight']) expect(await after(choose, arrow, true), `${choose.name} ${arrow}`).toBe(await after(choose, arrow, false));
    }
  });
});

test.describe('marks on a box that is selected and not open', () => {
  test('are put on the whole box by Bold, Italic and Underline, in place of whatever its words had of that mark, and taken off the same way', async ({ page }) => {
    await open(page, text('o1', { runs: [bold(0, 4), { start: 5, end: 10, underline: true }] }));
    await wordsOf(element(page, 'o1')).click();
    await expect(control(page, 'Bold')).toHaveAttribute('aria-pressed', 'false');
    await control(page, 'Bold').click();
    await control(page, 'Underline').click();
    await control(page, 'Italic').click();
    expect(await seen(element(page, 'o1'))).toBe('biu:Heat rises');
    for (const name of ['Bold', 'Italic', 'Underline']) await expect(control(page, name)).toHaveAttribute('aria-pressed', 'true');
    expect(await kept(page)).toEqual([{ text: 'Heat rises', bold: true, italic: true, runs: [{ start: 0, end: 10, underline: true }] }]);
    await control(page, 'Bold').click();
    await control(page, 'Underline').click();
    expect(await seen(element(page, 'o1'))).toBe('i:Heat rises');
    expect(await kept(page)).toEqual([{ text: 'Heat rises', bold: false, italic: true }]);
    // Each press is a step of the lesson's own Undo.
    await undoButton(page).click();
    expect(await seen(element(page, 'o1'))).toBe('iu:Heat rises');
  });

  test('are put on by Command with B, I and U as well, and the buttons for below and above the line wait for a box to be open', async ({ page }) => {
    await open(page, text('o1', {}));
    await wordsOf(element(page, 'o1')).click();
    await page.keyboard.press('Meta+b');
    await page.keyboard.press('Meta+u');
    expect(await seen(element(page, 'o1'))).toBe('bu:Heat rises');
    await page.keyboard.press('Meta+,');
    expect(await seen(element(page, 'o1'))).toBe('bu:Heat rises');
    await expect(control(page, 'Subscript')).toBeDisabled();
    await expect(control(page, 'Superscript')).toBeDisabled();
    await wordsOf(element(page, 'o1')).dblclick();
    await expect(control(page, 'Subscript')).toBeEnabled();
    // With the Text tool in hand and no box, there are no words for Underline to go on.
    await page.keyboard.press('Escape');
    await clickPage(page, 400, 700);
    await page.keyboard.press('t');
    await expect(control(page, 'Underline')).toBeDisabled();
    await expect(control(page, 'Bold')).toBeEnabled();
  });
});
