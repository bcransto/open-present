import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import type { Lesson, TextObject, TextRun } from '../../src/format';
import { writeLessonFile } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { clipboardKey, editor, element, openLessonFile, sheet, teach, undoButton, wordsOf } from './helpers/page';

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

/** The keys that take the caret to the very end of a box's words differ between a Mac and the rest. */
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
