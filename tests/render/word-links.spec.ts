import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import type { Lesson, TextObject, TextRun } from '../../src/format';
import { readLessonFile, writeLessonFile } from '../../src/format';
import { fakeDisk, readDiskFile, saveToDisk } from './helpers/disk';
import { clickPage, clipboardKey, counter, editor, element, openLessonFile, selectedIds, sheet, teach, toolButton, undoButton, viewport, whenTapped, wordsOf } from './helpers/page';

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

  test('is still a tap when the press wanders a little, as a finger does, and moves nothing: about ten pixels on screen is how far', async ({ page }) => {
    await open(page, text('o1', { runs: [link(5, 14)] }), text('o2', { locked: true, runs: [link(5, 14)] }));
    await teach(page);
    /** Presses on the linked words of a box, moves that far on screen and lets go. */
    const pressAndWander = async (id: string, dx: number, dy: number): Promise<void> => {
      const [x, y] = await middleOf(element(page, id));
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 3 });
      await page.mouse.up();
    };
    const before = (await element(page, 'o1').boundingBox())!;
    // Eight and a half pixels from where it went down: a tap, on a box that a drag would have moved.
    await tabOpenedBy(page, () => pressAndWander('o1', 6, 6), HEAT);
    expect(await element(page, 'o1').boundingBox()).toEqual(before);
    // Eleven and a bit: no tap. On a locked box it is no drag either, so nothing happens at all.
    await pressAndWander('o2', 8, 8);
    await expect(notice(page)).toHaveCount(0);
    expect(page.context().pages()).toHaveLength(2);
    // And on the box that can be moved, that far is a drag of it.
    await pressAndWander('o1', 8, 8);
    const after = (await element(page, 'o1').boundingBox())!;
    expect([Math.round(after.x - before.x), Math.round(after.y - before.y)]).toEqual([8, 8]);
    expect(page.context().pages()).toHaveLength(2);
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

const MAC = process.platform === 'darwin';
const textPanel = (page: Page): Locator => page.getByRole('region', { name: 'Text' });
/** The field for the web address of the words selected in the box being typed in, and the two buttons beside it. */
const wordAddress = (page: Page): Locator => textPanel(page).getByLabel('Web link on words');
const removeLink = (page: Page): Locator => textPanel(page).getByRole('button', { name: 'Remove link' });
const openWordLink = (page: Page): Locator => textPanel(page).getByRole('button', { name: 'Open' });
const refusal = (page: Page): Locator => textPanel(page).locator('.refused');

/** The words of a box as they are seen, in one line, each stretch drawn as a link in square brackets: `Read [this page] now`. */
async function seen(box: Locator): Promise<string> {
  return box.evaluate((box, color) => {
    // One stretch for each element the words are drawn in, however many pieces the browser keeps its words in.
    return [...box.childNodes]
      .map((node) => {
        const style = node instanceof Element ? getComputedStyle(node) : null;
        return style?.color === color && style.textDecorationLine === 'underline' ? `[${node.textContent}]` : node.textContent;
      })
      .join('');
  }, LINK_COLOR);
}

/** Opens a saved box to be typed in, with the caret at the end of its words. */
async function reopen(page: Page, id: string): Promise<void> {
  await wordsOf(element(page, id)).dblclick();
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press(MAC ? 'Meta+ArrowDown' : 'Control+End');
}

/** Selects letters of the box being typed in with the keys, from one place in its words to another. The same place twice puts the caret there. */
async function select(page: Page, from: number, to: number): Promise<void> {
  await page.keyboard.press(MAC ? 'Meta+ArrowUp' : 'Control+Home');
  for (let at = 0; at < from; at++) await page.keyboard.press('ArrowRight');
  for (let at = from; at < to; at++) await page.keyboard.press('Shift+ArrowRight');
}

/** Types an address into the field for the words' link and presses Enter. */
async function linkTo(page: Page, typed: string): Promise<void> {
  await wordAddress(page).fill(typed);
  await wordAddress(page).press('Enter');
}

/** Finishes the box being typed in. */
async function finish(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
}

/** What the lesson file holds of each text box once saved: its words, the marks on them, and the link of the box itself. */
async function kept(page: Page): Promise<Array<Pick<TextObject, 'text' | 'runs' | 'link'>>> {
  await saveToDisk(page);
  const { lesson } = readLessonFile((await readDiskFile(page, 'Links.op'))!);
  return (lesson.pages[0]!.objects as TextObject[]).map(({ text, runs, link }) => ({ text, ...(runs ? { runs } : {}), ...(link === undefined ? {} : { link }) }));
}

/** What is selected in the page, as the browser holds it. */
const selectedWords = (page: Page): Promise<string> => page.evaluate(() => String(window.getSelection()));

test.describe('a web link on words in the box being typed in', () => {
  // Every test begins in a lesson that has one box already, out of the way, so that it has a file to be saved to.
  const other = text('o1', { text: 'Title' });
  const read = (change: Partial<TextObject> = {}): TextObject => text('o2', change);

  test('is put on the words selected by an address typed in the Text controls, which gives a bare one https:// and hands the keyboard back with the words still selected', async ({ page }) => {
    await open(page, other, read());
    await reopen(page, 'o2');
    await select(page, 5, 14);
    await linkTo(page, 'example.com/heat');
    expect(await seen(editor(page))).toBe('Read [this page] now');
    await expect(wordAddress(page)).toHaveValue(HEAT);
    await expect(editor(page)).toBeFocused();
    expect(await selectedWords(page)).toBe('this page');
    // Nothing the browser could follow is put in a box that is typed in.
    expect(await editor(page).locator('a, [href]').count()).toBe(0);
    await finish(page);
    expect(await seen(element(page, 'o2'))).toBe('Read [this page] now');
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read this page now', runs: [link(5, 14)] }]);
  });

  test('is put on words of a new box too, and saved with it', async ({ page }) => {
    await open(page, other);
    await page.keyboard.press('t');
    await clickPage(page, 150, 400);
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type('See here');
    await select(page, 4, 8);
    await linkTo(page, HEAT);
    expect(await seen(editor(page))).toBe('See [here]');
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'See here', runs: [link(4, 8)] }]);
  });

  test('has its address shown while the caret is inside it, and none at its very start, at its very end or in other words, where there is nothing to link', async ({ page }) => {
    await open(page, other, read({ runs: [link(5, 14)] }));
    await reopen(page, 'o2');
    for (const [at, shown] of [[7, HEAT], [13, HEAT], [5, ''], [14, ''], [2, ''], [6, HEAT]] as const) {
      await select(page, at, at);
      await expect(wordAddress(page), String(at)).toHaveValue(shown);
      if (shown === '') await expect(wordAddress(page), String(at)).toBeDisabled();
      else await expect(wordAddress(page), String(at)).toBeEnabled();
      await expect(removeLink(page), String(at)).toBeEnabled({ enabled: shown !== '' });
    }
    // Words selected within the one link show it. Words that reach outside it show none, and can be given one.
    await select(page, 6, 9);
    await expect(wordAddress(page)).toHaveValue(HEAT);
    await select(page, 0, 9);
    await expect(wordAddress(page)).toHaveValue('');
    await expect(wordAddress(page)).toBeEnabled();
  });

  test('is changed as a whole by a new address typed while the caret is inside it', async ({ page }) => {
    await open(page, other, read({ runs: [link(5, 14)] }));
    await reopen(page, 'o2');
    await select(page, 8, 8);
    await linkTo(page, LIGHT);
    await expect(wordAddress(page)).toHaveValue(LIGHT);
    expect(await seen(editor(page))).toBe('Read [this page] now');
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read this page now', runs: [link(5, 14, LIGHT)] }]);
  });

  test('is taken off as a whole by Remove link while the caret is inside it, and off the selected words alone while some are selected', async ({ page }) => {
    await open(page, other, read({ runs: [link(0, 4, LIGHT), link(5, 14)] }));
    await reopen(page, 'o2');
    await select(page, 2, 2);
    await removeLink(page).click();
    // The button does not take the keyboard from the box.
    await expect(editor(page)).toBeFocused();
    expect(await seen(editor(page))).toBe('Read [this page] now');
    await select(page, 9, 12);
    await removeLink(page).click();
    expect(await seen(editor(page))).toBe('Read [this] pa[ge] now');
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read this page now', runs: [link(5, 9), link(12, 14)] }]);
  });

  test('takes in what is typed inside it, and not what is typed at its very end or its very start', async ({ page }) => {
    await open(page, other, read({ runs: [link(5, 14)] }));
    await reopen(page, 'o2');
    await select(page, 9, 9);
    await page.keyboard.type(' whole');
    expect(await seen(editor(page))).toBe('Read [this whole page] now');
    await select(page, 20, 20);
    await page.keyboard.type('s');
    expect(await seen(editor(page))).toBe('Read [this whole page]s now');
    await select(page, 5, 5);
    await page.keyboard.type('all ');
    expect(await seen(editor(page))).toBe('Read all [this whole page]s now');
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read all this whole pages now', runs: [link(9, 24)] }]);
  });

  test('is not on a word typed over words that were not all in it, though the word begins or ends with a letter they did', async ({ page }) => {
    await open(page, other, read({ runs: [link(5, 9), { start: 15, end: 18, bold: true }] }));
    await reopen(page, 'o2');
    // "this" is the link, and " page" after it is not: "that" replaces letters that were not all in the link.
    await select(page, 5, 14);
    await page.keyboard.type('that');
    expect(await seen(editor(page))).toBe('Read that now');
    // "now" is bold and the space before it is not. "w" typed over both is marked as the space was, and is not the old "w" left behind.
    await select(page, 9, 13);
    await page.keyboard.type('w');
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read thatw' }]);
  });

  test('takes in words pasted inside it, and not words pasted at its edge', async ({ context, page }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, other, read({ runs: [link(5, 14)] }));
    await reopen(page, 'o2');
    await page.evaluate(() => navigator.clipboard.writeText(' one'));
    await select(page, 9, 9);
    await clipboardKey(page, 'v');
    expect(await seen(editor(page))).toBe('Read [this one page] now');
    await select(page, 18, 18);
    await clipboardKey(page, 'v');
    expect(await seen(editor(page))).toBe('Read [this one page] one now');
  });

  test('goes on across a line started inside it, is shorter for letters deleted from it, and loses what is cut from across its edge', async ({ page }) => {
    await open(page, other, read({ runs: [link(5, 14)] }));
    await reopen(page, 'o2');
    await select(page, 9, 10);
    await page.keyboard.press('Enter');
    expect(await seen(editor(page))).toBe('Read [this\npage] now');
    await select(page, 6, 8);
    await page.keyboard.press('Backspace');
    expect(await seen(editor(page))).toBe('Read [ts\npage] now');
    // From inside the link to past its end.
    await select(page, 10, 14);
    await clipboardKey(page, 'x');
    expect(await seen(editor(page))).toBe('Read [ts\npa]ow');
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read ts\npaow', runs: [link(5, 10)] }]);
  });

  test('is a step of the box’s own Undo when it is put on, changed or taken off, and Redo puts each back', async ({ page }) => {
    await open(page, other, read());
    await reopen(page, 'o2');
    await select(page, 5, 9);
    await linkTo(page, HEAT);
    await select(page, 7, 7);
    await linkTo(page, LIGHT);
    await removeLink(page).click();
    expect(await seen(editor(page))).toBe('Read this page now');
    await page.keyboard.press('Meta+z');
    expect(await seen(editor(page))).toBe('Read [this] page now');
    await expect(wordAddress(page)).toHaveValue(LIGHT);
    await page.keyboard.press('Meta+z');
    await expect(wordAddress(page)).toHaveValue(HEAT);
    await page.keyboard.press('Meta+z');
    expect(await seen(editor(page))).toBe('Read this page now');
    await page.keyboard.press('Shift+Meta+z');
    await page.keyboard.press('Shift+Meta+z');
    expect(await seen(editor(page))).toBe('Read [this] page now');
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read this page now', runs: [link(5, 9, LIGHT)] }]);
    // Out of the box, the whole of what was done in it is one step of the lesson's.
    await undoButton(page).click();
    expect(await seen(element(page, 'o2'))).toBe('Read this page now');
  });

  test('is there when the box is left and opened again, and the saved file holds what the box showed', async ({ page }) => {
    await open(page, other, read());
    await reopen(page, 'o2');
    await select(page, 0, 4);
    await linkTo(page, HEAT);
    await select(page, 4, 9);
    await linkTo(page, LIGHT);
    await finish(page);
    await reopen(page, 'o2');
    expect(await seen(editor(page))).toBe('[Read][ this] page now');
    await select(page, 2, 2);
    await expect(wordAddress(page)).toHaveValue(HEAT);
    await select(page, 6, 6);
    await expect(wordAddress(page)).toHaveValue(LIGHT);
    // Between two links that touch, the caret is in neither.
    await select(page, 4, 4);
    await expect(wordAddress(page)).toHaveValue('');
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read this page now', runs: [link(0, 4), link(4, 9, LIGHT)] }]);
  });

  test('is not made of what cannot be a web address: the field says why, keeps what was typed to be put right, and the words are as they were', async ({ page }) => {
    await open(page, other, read());
    await reopen(page, 'o2');
    await select(page, 5, 9);
    await linkTo(page, 'mailto:someone@example.com');
    await expect(refusal(page)).toHaveText('Only a web address can be opened: one that starts with https:// or http://.');
    await expect(wordAddress(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(wordAddress(page)).toHaveValue('mailto:someone@example.com');
    expect(await seen(editor(page))).toBe('Read this page now');
    // The keyboard is not handed back to the box with an address still to put right: what was typed next would go over the words selected.
    await expect(editor(page)).not.toBeFocused();
    await linkTo(page, HEAT);
    await expect(refusal(page)).toHaveCount(0);
    expect(await seen(editor(page))).toBe('Read [this] page now');
  });

  test('is kept when the address is typed and the page is clicked without Enter, which finishes the box', async ({ page }) => {
    await open(page, other, read());
    await reopen(page, 'o2');
    await select(page, 5, 9);
    await wordAddress(page).fill(HEAT);
    await clickPage(page, 400, 600);
    await expect(editor(page)).toHaveCount(0);
    expect(await seen(element(page, 'o2'))).toBe('Read [this] page now');
  });

  test('is given the address typed, by a press on a button that leaves the keyboard in the field, before the button does its own work', async ({ page }) => {
    await open(page, other, read());
    await reopen(page, 'o2');
    await select(page, 5, 9);
    await wordAddress(page).click();
    await page.keyboard.type('example.com/heat');
    // Bold keeps the caret where it is, so the field is never told the keyboard has left it.
    await textPanel(page).getByRole('button', { name: 'Bold' }).click();
    expect(await seen(editor(page))).toBe('Read [this] page now');
    // The link first and then bold: the step Undo takes back is the button's, and the link is still there.
    await editor(page).focus();
    // The app's own key for it, Command on every machine (see the keymap), as everywhere else in this file.
    await page.keyboard.press('Meta+z');
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read this page now', runs: [link(5, 9)] }]);
  });

  test('has what was being typed for it dropped by Remove link, which takes the link off all the same', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await open(page, other, read({ runs: [link(5, 14)] }));
    await reopen(page, 'o2');
    await select(page, 5, 14);
    await wordAddress(page).fill(LIGHT);
    await removeLink(page).click();
    expect(await seen(editor(page))).toBe('Read this page now');
    await expect(wordAddress(page)).toHaveValue('');
    // The field is begun afresh whenever the link it shows changes. The one that went hears of no press after it.
    await textPanel(page).getByRole('button', { name: 'Italic' }).click();
    await textPanel(page).getByRole('button', { name: 'Italic' }).click();
    expect(await seen(editor(page))).toBe('Read this page now');
    expect(errors).toEqual([]);
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read this page now' }]);
  });

  test('is given an address still being typed by its Open button, which then opens that address', async ({ page }) => {
    await open(page, other, read({ runs: [link(5, 14)] }));
    await reopen(page, 'o2');
    await select(page, 7, 7);
    await wordAddress(page).fill(LIGHT);
    await tabOpenedBy(page, () => openWordLink(page).click(), LIGHT);
    await expect(wordAddress(page)).toHaveValue(LIGHT);
    expect(await seen(editor(page))).toBe('Read [this page] now');
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read this page now', runs: [link(5, 14, LIGHT)] }]);
  });

  test('is opened by no Open button while what is typed for it cannot be a web address: the field says why, and the link is as it was', async ({ page }) => {
    await open(page, other, read({ runs: [link(5, 14)] }));
    await reopen(page, 'o2');
    await select(page, 7, 7);
    for (const [typed, why] of [
      ['mailto:someone@example.com', 'Only a web address can be opened: one that starts with https:// or http://.'],
      ['', 'Type a web address, such as example.com.'],
    ] as const) {
      await wordAddress(page).fill(typed);
      await openWordLink(page).click();
      await expect(refusal(page)).toHaveText(why);
      await expect(wordAddress(page)).toHaveValue(typed);
    }
    expect(page.context().pages()).toHaveLength(1);
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read this page now', runs: [link(5, 14)] }]);
  });

  test('is not given an address still being typed by a press in its own field', async ({ page }) => {
    await open(page, other, read());
    await reopen(page, 'o2');
    await select(page, 5, 9);
    await wordAddress(page).click();
    await page.keyboard.type('example.com/hea');
    // A press in the field is to put the caret somewhere in what is typed there.
    await wordAddress(page).click();
    expect(await seen(editor(page))).toBe('Read this page now');
    await expect(wordAddress(page)).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.type('t');
    await page.keyboard.press('Enter');
    expect(await seen(editor(page))).toBe('Read [this] page now');
  });

  test('says nothing of a field that is left with nothing typed in it, or with what was typed taken out again', async ({ page }) => {
    await open(page, other, read());
    await reopen(page, 'o2');
    await select(page, 5, 9);
    await wordAddress(page).click();
    await textPanel(page).getByRole('button', { name: 'Italic' }).click();
    await expect(refusal(page)).toHaveCount(0);
    await select(page, 5, 9);
    await wordAddress(page).click();
    await page.keyboard.type('x');
    await page.keyboard.press('Backspace');
    await textPanel(page).getByRole('heading', { name: 'Text' }).click();
    await expect(refusal(page)).toHaveCount(0);
    await expect(wordAddress(page)).toHaveValue('');
    // Nor of one that was refused and then emptied again.
    await linkTo(page, 'mailto:someone@example.com');
    await expect(refusal(page)).toHaveCount(1);
    await wordAddress(page).fill('');
    await textPanel(page).getByRole('heading', { name: 'Text' }).click();
    await expect(refusal(page)).toHaveCount(0);
    expect(await seen(editor(page))).toBe('Read this page now');
  });

  test('is not given an address that was being typed when its box was finished, on words of the next box', async ({ page }) => {
    await open(page, other, read());
    await reopen(page, 'o2');
    await select(page, 5, 9);
    await wordAddress(page).click();
    await page.keyboard.type('example.com/heat');
    // Esc finishes the box from wherever the keyboard is, and the field goes with it, never told the keyboard has left.
    await page.keyboard.press('Escape');
    await expect(editor(page)).toHaveCount(0);
    expect(await seen(element(page, 'o2'))).toBe('Read this page now');
    await reopen(page, 'o2');
    await select(page, 0, 4);
    await textPanel(page).getByRole('button', { name: 'Italic' }).click();
    expect(await seen(editor(page))).toBe('Read this page now');
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read this page now', runs: [{ start: 0, end: 4, italic: true }] }]);
  });

  test('leaves Undo in its address field to the field: the keys there take back what was typed there, and nothing in the box', async ({ page }) => {
    await open(page, other, read());
    await reopen(page, 'o2');
    await page.keyboard.type('!');
    await select(page, 5, 9);
    await wordAddress(page).click();
    await page.keyboard.type('exam');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(wordAddress(page)).toHaveValue('');
    await expect(editor(page)).toHaveText('Read this page now!');
    // The words are still selected, though the keyboard is in the field: the address goes on them.
    await linkTo(page, HEAT);
    expect(await seen(editor(page))).toBe('Read [this] page now!');
  });

  test('has the words it will go on still shown as selected while the keyboard is in its address field, and not after', async ({ page }) => {
    /** The words the box shows as selected while the keyboard is elsewhere, or `null` if it shows none. */
    const keptShown = (): Promise<string | null> =>
      page.evaluate(() => {
        const [range] = [...(CSS.highlights.get('op-kept-selection') ?? [])];
        return range ? String(range) : null;
      });
    await open(page, other, read());
    await reopen(page, 'o2');
    await select(page, 5, 9);
    expect(await keptShown()).toBeNull();
    await wordAddress(page).click();
    expect(await keptShown()).toBe('this');
    expect(await editor(page).evaluate((box) => getComputedStyle(box, '::highlight(op-kept-selection)').backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
    // Still those words once they are a link, which draws the box again.
    await wordAddress(page).fill(HEAT);
    await wordAddress(page).press('Tab');
    expect(await seen(editor(page))).toBe('Read [this] page now');
    expect(await keptShown()).toBe('this');
    await editor(page).click();
    expect(await keptShown()).toBeNull();
    // A caret is not shown as anything.
    await select(page, 2, 2);
    await textPanel(page).getByLabel('Size').click();
    expect(await keptShown()).toBeNull();
    await finish(page);
    expect(await keptShown()).toBeNull();
  });

  test('leaves no words shown as selected once its box is finished with words selected in it', async ({ page }) => {
    await open(page, other, read());
    await reopen(page, 'o2');
    await select(page, 5, 9);
    // Finishing takes the box away with the keyboard in it, which the box hears of as the keyboard leaving.
    await finish(page);
    expect(await page.evaluate(() => CSS.highlights.has('op-kept-selection'))).toBe(false);
  });

  test('works in a browser that cannot show words as selected while the keyboard is elsewhere: nothing goes wrong, and only that is missing', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.evaluate(() => {
      // As a browser is that has no highlights of its own to give.
      delete (CSS as { highlights?: unknown }).highlights;
    });
    expect(await page.evaluate(() => 'highlights' in CSS)).toBe(false);
    await open(page, other, read());
    await reopen(page, 'o2');
    await select(page, 5, 9);
    await linkTo(page, HEAT);
    expect(await seen(editor(page))).toBe('Read [this] page now');
    await expect(editor(page)).toBeFocused();
    await finish(page);
    expect(await seen(element(page, 'o2'))).toBe('Read [this] page now');
    expect(errors).toEqual([]);
  });

  test('is put on words that reached the box with no word to the app, and keeps those words', async ({ page }) => {
    await open(page, other, read());
    await reopen(page, 'o2');
    // Changed as a script or something added to the browser changes it: the app is not told.
    await editor(page).evaluate((box) => {
      box.firstChild!.textContent = 'Read THAT page now';
      getSelection()!.setBaseAndExtent(box.firstChild!, 5, box.firstChild!, 9);
    });
    await linkTo(page, HEAT);
    expect(await seen(editor(page))).toBe('Read [THAT] page now');
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read THAT page now', runs: [link(5, 9)] }]);
  });

  test('is left as it is by Remove link while a keyboard is part-way through composing a character in it, and the box is not drawn again under that keyboard', async ({ page }) => {
    await open(page, other, read({ runs: [link(5, 14)] }));
    await reopen(page, 'o2');
    await select(page, 7, 7);
    await expect(removeLink(page)).toBeEnabled();
    const chrome = await page.context().newCDPSession(page);
    await editor(page).evaluate((box) => {
      (window as unknown as { __drawn: number }).__drawn = 0;
      new MutationObserver((changes) => {
        if (changes.some((change) => change.type === 'childList')) (window as unknown as { __drawn: number }).__drawn += 1;
      }).observe(box, { childList: true });
    });
    await chrome.send('Input.imeSetComposition', { text: 'か', selectionStart: 1, selectionEnd: 1 });
    await removeLink(page).click();
    expect(await page.evaluate(() => (window as unknown as { __drawn: number }).__drawn)).toBe(0);
    await chrome.send('Input.insertText', { text: '漢' });
    expect(await seen(editor(page))).toBe('Read [th漢is page] now');
    // Once the character is committed, the button does its work.
    await removeLink(page).click();
    expect(await seen(editor(page))).toBe('Read th漢is page now');
  });

  test('is opened in a new tab by the Open button beside it, and by no click on the words', async ({ page }) => {
    await open(page, other, read({ runs: [link(5, 14)] }));
    await reopen(page, 'o2');
    await expect(openWordLink(page)).toBeDisabled();
    await tapWords(page, editor(page));
    expect(page.context().pages()).toHaveLength(1);
    await expect(openWordLink(page)).toBeEnabled();
    const tab = await tabOpenedBy(page, () => openWordLink(page).click(), HEAT);
    await expect(tab.getByText('A web page')).toBeVisible();
    await expect(editor(page)).toHaveCount(1);
  });

  test('is apart from the link of the box itself: each has its own field, and a box that is selected and not open has only its own', async ({ page }) => {
    await open(page, other, read({ runs: [link(5, 9, LIGHT)] }));
    await wordsOf(element(page, 'o2')).click();
    expect(await selectedIds(page)).toEqual(['o2']);
    await expect(wordAddress(page)).toHaveCount(0);
    await whenTapped(page, 'Open a web link');
    const boxAddress = page.getByRole('region', { name: 'Action' }).getByLabel('Web address');
    await boxAddress.fill(HEAT);
    await boxAddress.press('Enter');
    expect(await seen(element(page, 'o2'))).toBe('Read [this] page now');
    await reopen(page, 'o2');
    await select(page, 7, 7);
    await expect(wordAddress(page)).toHaveValue(LIGHT);
    await expect(boxAddress).toHaveValue(HEAT);
    await finish(page);
    expect(await kept(page)).toEqual([{ text: 'Title' }, { text: 'Read this page now', runs: [link(5, 9, LIGHT)], link: HEAT }]);
  });
});
