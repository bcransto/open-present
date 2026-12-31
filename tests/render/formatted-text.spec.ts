import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Lesson, TextObject, TextRun } from '../../src/format';
import { writeLessonFile } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { element, openLessonFile, sheet, teach } from './helpers/page';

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
const drawn = (page: Page, id: string) =>
  element(page, id).evaluate((box) => {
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
