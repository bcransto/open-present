import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import type { Lesson, TextObject, TextRun } from '../../src/format';
import { writeLessonFile } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { element, openLessonFile, sheet, teach } from './helpers/page';

/**
 * Words inside a text box that are a web link: how they are drawn wherever
 * a box is drawn, what a tap on them does while teaching, and how a link is
 * put on words, changed and taken off in a box that is being typed in. The
 * rules are the model's, which the unit tests hold. Here are the drawing,
 * the pointer, the control and the real tab.
 */

const HEAT = 'https://example.com/heat';
const LIGHT = 'http://example.org/light?of=it#here';

const FONT_SIZE = 18;
const WORDS = { fontSize: FONT_SIZE, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
const text = (id: string, change: Partial<TextObject>): TextObject => ({ id, type: 'text', layer: 'middle', z: Number(id.slice(1)), x: 100, y: 60 * Number(id.slice(1)), width: 300, text: 'Read this page now', ...WORDS, ...change });
const lessonOf = (...objects: TextObject[]): Lesson => ({ format: 'openpresent', formatVersion: 2, title: 'Links', pages: [{ id: 'p1', size: [612, 792], background: null, objects }] });
const link = (start: number, end: number, address = HEAT): TextRun => ({ start, end, link: address });

async function open(page: Page, ...objects: TextObject[]): Promise<void> {
  await openLessonFile(page, 'Links', writeLessonFile({ lesson: lessonOf(...objects), assets: new Map() }));
  await expect(element(page, objects[0]!.id)).toBeVisible();
}

/** The color the words of a box are drawn in when they are no link, and the color linked words are drawn in, as the browser reports them. */
const INK = 'rgb(28, 37, 48)';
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
const linked = { color: LINK_COLOR, line: 'underline', lineColor: LINK_COLOR, weight: '400' };

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
});

test.describe('a saved text box with a web link on some of its words', () => {
  test('is drawn with those words underlined and in the color of a link, and its other words as they were', async ({ page }) => {
    await open(page, text('o1', { runs: [link(5, 14)] }));
    await expect(element(page, 'o1')).toHaveText('Read this page now');
    expect(await drawnIn(element(page, 'o1'))).toEqual([
      { ...plain, words: 'Read ' },
      { ...linked, words: 'this page' },
      { ...plain, words: ' now' },
    ]);
  });

  test('is the same while teaching', async ({ page }) => {
    await open(page, text('o1', { runs: [link(5, 14)] }));
    await teach(page);
    expect(await drawnIn(element(page, 'o1'))).toEqual([
      { ...plain, words: 'Read ' },
      { ...linked, words: 'this page' },
      { ...plain, words: ' now' },
    ]);
  });

  test('has one underline, not two, under linked words that are underlined as well, and keeps their other marks', async ({ page }) => {
    await open(page, text('o1', { runs: [{ start: 0, end: 4, underline: true }, { start: 5, end: 9, underline: true, link: HEAT }, { start: 10, end: 14, bold: true, link: HEAT }] }));
    expect(await drawnIn(element(page, 'o1'))).toEqual([
      { ...plain, words: 'Read', line: 'underline' },
      { ...plain, words: ' ' },
      { ...linked, words: 'this' },
      { ...plain, words: ' ' },
      { ...linked, words: 'page', weight: '700' },
      { ...plain, words: ' now' },
    ]);
  });

  test('draws two links that touch and open different pages as two stretches, and marks neither with where it goes', async ({ page }) => {
    await open(page, text('o1', { runs: [link(5, 9), link(9, 14, LIGHT)] }));
    const box = element(page, 'o1');
    expect(await drawnIn(box)).toEqual([
      { ...plain, words: 'Read ' },
      { ...linked, words: 'this' },
      { ...linked, words: ' page' },
      { ...plain, words: ' now' },
    ]);
    // The words are in elements that carry how they are drawn and nothing else: no address, and nothing the browser could follow.
    expect(await box.evaluate((box) => [...box.querySelectorAll('.op-run')].map((run) => run.outerHTML))).toEqual(['<span class="op-run is-link">this</span>', '<span class="op-run is-link"> page</span>']);
    expect(await box.locator('a, [href]').count()).toBe(0);
  });
});
