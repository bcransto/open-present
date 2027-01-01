import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import type { Lesson, TextObject, TextRun } from '../../src/format';
import { writeLessonFile } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { counter, element, openLessonFile, selectedIds, sheet, teach, toolButton, viewport, wordsOf } from './helpers/page';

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

/** Stands in for the web: every page of the sites these lessons link to is a page that says where it is. Nothing leaves this Mac. */
async function fakeWeb(page: Page): Promise<void> {
  await page.context().route(/^https?:\/\/example\.(com|org)\//, (route) => route.fulfill({ contentType: 'text/html', body: '<title>Elsewhere</title><p>A web page</p>' }));
}

const notice = (page: Page): Locator => page.getByRole('alert');

/** The middle of the nth stretch of marked words drawn in a box, on screen: where a tap on those words lands. */
async function middleOf(box: Locator, nth = 0): Promise<[x: number, y: number]> {
  const around = (await box.locator('.op-run').nth(nth).boundingBox())!;
  return [around.x + around.width / 2, around.y + around.height / 2];
}

/** Taps the nth stretch of marked words drawn in a box, as a finger or a click does, wherever the stylesheet lets a press land. */
async function tapWords(page: Page, box: Locator, nth = 0): Promise<void> {
  await page.mouse.click(...(await middleOf(box, nth)));
}

/** The pointer the browser shows at a place on screen. */
const pointerAt = (page: Page, [x, y]: [number, number]): Promise<string> => page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x!, y!)!).cursor, [x, y]);

/** The tab a tap opens, once it has gone where it was sent. */
async function tabOpenedBy(page: Page, tap: () => Promise<void>, address: string): Promise<Page> {
  const [tab] = await Promise.all([page.context().waitForEvent('page'), tap()]);
  await tab.waitForURL(address);
  return tab;
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await fakeWeb(page);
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

test.describe('a tap on linked words, while teaching', () => {
  test('opens their address in a new tab, which has no hold on the app and is not told where it came from', async ({ page }) => {
    await open(page, text('o1', { runs: [link(5, 14)] }));
    await teach(page);
    const tab = await tabOpenedBy(page, () => tapWords(page, element(page, 'o1')), HEAT);
    await expect(tab.getByText('A web page')).toBeVisible();
    expect(await tab.evaluate(() => [window.opener === null, document.referrer])).toEqual([true, '']);
    // The app is as it was, still teaching the same page, and the tab it is in went nowhere.
    await expect(counter(page)).toHaveText('1 / 1');
    await expect(notice(page)).toHaveCount(0);
    expect(page.url()).not.toContain('example');
    expect(page.context().pages()).toHaveLength(2);
  });

  test('opens the address of the words tapped, where two links touch, and an address with a query and a fragment whole', async ({ page }) => {
    await open(page, text('o1', { runs: [link(5, 9), link(9, 14, LIGHT)] }));
    await teach(page);
    await tabOpenedBy(page, () => tapWords(page, element(page, 'o1'), 1), LIGHT);
    await tabOpenedBy(page, () => tapWords(page, element(page, 'o1'), 0), HEAT);
  });

  test('on the other words of a plain box does nothing', async ({ page }) => {
    await open(page, text('o1', { runs: [link(5, 14)] }));
    await teach(page);
    const hold = (await wordsOf(element(page, 'o1')).boundingBox())!;
    // On "Read", at the start of the line, and on "now", past the end of the link.
    await page.mouse.click(hold.x + 8, hold.y + hold.height / 2);
    await page.mouse.click(hold.x + hold.width - 6, hold.y + hold.height / 2);
    await expect(notice(page)).toHaveCount(0);
    expect(page.context().pages()).toHaveLength(1);
  });

  test('on the other words of a box that opens a link of its own opens the box’s, and on its linked words theirs', async ({ page }) => {
    await open(page, text('o1', { link: 'https://example.com/box', runs: [link(5, 14)] }));
    await teach(page);
    const hold = (await wordsOf(element(page, 'o1')).boundingBox())!;
    await tabOpenedBy(page, () => page.mouse.click(hold.x + 8, hold.y + hold.height / 2), 'https://example.com/box');
    await tabOpenedBy(page, () => tapWords(page, element(page, 'o1')), HEAT);
  });

  test('on linked words of a box that goes to a page opens the link and turns no page, and on its other words goes to the page', async ({ page }) => {
    const lesson = lessonOf(text('o1', { jump: { to: 'next' }, runs: [link(5, 14)] }));
    lesson.pages.push({ id: 'p2', size: [612, 792], background: null, objects: [] });
    await openLessonFile(page, 'Links', writeLessonFile({ lesson, assets: new Map() }));
    await teach(page);
    await tabOpenedBy(page, () => tapWords(page, element(page, 'o1')), HEAT);
    await expect(counter(page)).toHaveText('1 / 2');
    const hold = (await wordsOf(element(page, 'o1')).boundingBox())!;
    await page.mouse.click(hold.x + 8, hold.y + hold.height / 2);
    await expect(counter(page)).toHaveText('2 / 2');
  });

  test('shows the pointer of a link over the linked words, and not over the other words of a plain box', async ({ page }) => {
    await open(page, text('o1', { runs: [link(5, 14)] }));
    /** The pointer over the linked words and over "Read", where the page is now: it is another size once teaching begins. */
    const pointers = async (): Promise<[string, string]> => {
      const hold = (await wordsOf(element(page, 'o1')).boundingBox())!;
      return [await pointerAt(page, await middleOf(element(page, 'o1'))), await pointerAt(page, [hold.x + 8, hold.y + hold.height / 2])];
    };
    // While preparing, the words are the box's to be picked up by, linked or not.
    expect(await pointers()).toEqual(['move', 'move']);
    await teach(page);
    expect(await pointers()).toEqual(['pointer', 'auto']);
    // With the pen in hand a press draws, on linked words as anywhere.
    await toolButton(page, 'Pen').click();
    expect((await pointers())[0]).not.toBe('pointer');
  });

  test('works on a box that is turned, on each line of a link that runs over two lines', async ({ page }) => {
    await open(page, text('o1', { x: 300, y: 200, width: 90, rotation: 90, runs: [link(5, 14)] }));
    await teach(page);
    // The link is drawn as a piece for each line it is on: "this" on the first line, "page" on the second.
    const pieces = await element(page, 'o1')
      .locator('.op-run')
      .evaluate((run) => [...run.getClientRects()].map((piece) => [piece.x + piece.width / 2, piece.y + piece.height / 2] as [number, number]));
    expect(pieces).toHaveLength(2);
    for (const piece of pieces) {
      const tab = await tabOpenedBy(page, () => page.mouse.click(...piece), HEAT);
      await tab.close();
    }
    // Beside the turned words, where they would be if the box were upright, there is nothing to tap.
    const box = { x: 300, y: 200 };
    const upright = await sheet(page).evaluate((sheet, at) => {
      const around = sheet.getBoundingClientRect();
      const scale = around.width / 612;
      return [around.x + (at.x + 60) * scale, around.y + (at.y + 10) * scale] as [number, number];
    }, box);
    await page.mouse.click(...upright);
    expect(page.context().pages()).toHaveLength(1);
  });

  test('works on a page drawn larger than it is, to fit the window, and scrolled', async ({ page }) => {
    // While teaching a page is always fitted to the window's width: there is no other zoom there. A tall page then scrolls.
    await page.setViewportSize({ width: 1500, height: 500 });
    await open(page, text('o1', { x: 300, y: 700, runs: [link(5, 14)] }));
    await teach(page);
    const scale = await sheet(page).evaluate((sheet) => sheet.getBoundingClientRect().width / 612);
    expect(scale).toBeGreaterThan(1.5);
    await element(page, 'o1').scrollIntoViewIfNeeded();
    expect(await viewport(page).evaluate((area) => area.scrollTop)).toBeGreaterThan(100);
    await tabOpenedBy(page, () => tapWords(page, element(page, 'o1')), HEAT);
    // And beside the link, on "now", nothing.
    const hold = (await wordsOf(element(page, 'o1')).boundingBox())!;
    await page.mouse.click(hold.x + hold.width - 6, hold.y + hold.height / 2);
    expect(page.context().pages()).toHaveLength(2);
  });

  test('leaves a finger’s drag on linked words to the box, as on its other words, and to the page when the box is locked', async ({ page }) => {
    await open(page, text('o1', { runs: [link(5, 14)] }), text('o2', { locked: true, runs: [link(5, 14)] }));
    await teach(page);
    // Words in a line carry no touch-action of their own: they go by their box's.
    const touch = (id: string): Promise<string> => element(page, id).evaluate((box) => getComputedStyle(box).touchAction);
    expect([await touch('o1'), await touch('o2')]).toEqual(['none', 'auto']);
  });

  test('tells the teacher if the browser stops the tab from opening', async ({ page }) => {
    await open(page, text('o1', { runs: [link(5, 14)] }));
    // As a browser that blocks pop-ups answers: no tab.
    await page.evaluate(() => {
      window.open = () => null;
    });
    await teach(page);
    await tapWords(page, element(page, 'o1'));
    await expect(notice(page)).toContainText('The browser stopped the web link from opening. Allow pop-ups for OpenPresent in the browser, then try again.');
    expect(page.context().pages()).toHaveLength(1);
  });

  test('is a drag of the box instead when the press wanders, and opens nothing', async ({ page }) => {
    await open(page, text('o1', { runs: [link(5, 14)] }));
    await teach(page);
    const [x, y] = await middleOf(element(page, 'o1'));
    const before = (await element(page, 'o1').boundingBox())!;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 40, { steps: 4 });
    await page.mouse.up();
    const after = (await element(page, 'o1').boundingBox())!;
    expect([Math.round(after.x - before.x), Math.round(after.y - before.y)]).toEqual([60, 40]);
    expect(page.context().pages()).toHaveLength(1);
  });
});

test.describe('a tap on linked words, while preparing', () => {
  test('opens nothing: it selects the box, as a tap on any of its words does', async ({ page }) => {
    await open(page, text('o1', { runs: [link(5, 14)] }));
    await tapWords(page, element(page, 'o1'));
    expect(await selectedIds(page)).toEqual(['o1']);
    await expect(notice(page)).toHaveCount(0);
    expect(page.context().pages()).toHaveLength(1);
  });
});
