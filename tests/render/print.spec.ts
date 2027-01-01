import { expect, test } from '@playwright/test';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { writeLessonFile } from '../../src/format';
import type { Lesson, LessonFile, TextObject } from '../../src/format';
import { allObjectsLessonFile } from '../helpers/all-objects';
import { buildPdf } from '../helpers/minimal-pdf';
import { picturesLessonFile } from '../helpers/pictures-lesson';
import { revealerLesson } from '../helpers/revealer';
import { tapsLessonFile } from '../helpers/taps';
import { fakeDisk, setDisk, storedCopies, writeDiskFile } from './helpers/disk';
import { addText, counter, element, importPdf, layerRow, lessonName, lessonState, openLessonFile, picturesDrawn, prep, sheet, teach, turnToPage, undoButton, wordsOf } from './helpers/page';
import { expectSamePicture } from './helpers/pictures';

/**
 * Printing a lesson, which on a Mac is also how it is saved as a PDF. The
 * lesson is drawn a sheet to a page in a block of the app's own document that
 * only a printer sees, and the browser's own Print is then asked for.
 *
 * No test can open the Mac's Print window, and none sends anything to a
 * printer. `window.print` is replaced by a stand-in that notes it was asked
 * and what was there to print, says `beforeprint` before it returns, as
 * Chrome's does, and returns at once. The real one does not return until the
 * Mac's window is closed, and says so then with `afterprint`, which a test
 * says in its place. Until a test does, the stand-in's window counts as
 * open, and no other Print is heard of: with Chrome's window open the page
 * is stopped and nothing else can ask for one. So the PDF a test has
 * Chromium make meanwhile, which says `beforeprint` of its own, is that
 * window writing what it was given. What a printer would be sent
 * is looked at in two ways: the block itself, as the page is laid out for
 * print, and the PDF that Chromium makes of the window, read back with
 * PDF.js. That is Chromium's own PDF, as Save as PDF in its Print window
 * makes, and not the Mac's, which no test can ask for.
 */

/** What the stand-in for the browser's Print noted, each time it was asked. */
interface Asked {
  /** How many sheets there were to print. */
  sheets: number;
}

declare global {
  interface Window {
    __prints: Asked[];
    /** True from when the stand-in is asked until a test closes its window. */
    __printOpen: boolean;
    /** How many times PDF.js has been asked to open a PDF. */
    __pdfsOpened: number;
  }
}

const dialog = (page: Page): Locator => page.getByRole('dialog', { name: 'Print' });
/** The block that only a printer sees. */
const block = (page: Page): Locator => page.locator('.op-print');
/** The sheets in it, one to a page printed. */
const sheets = (page: Page): Locator => page.locator('.op-print > .op-page');
/** An object as drawn on a printed sheet, counting sheets from 0. */
const printed = (page: Page, sheetIndex: number, id: string): Locator => sheets(page).nth(sheetIndex).locator(`[data-object-id="${id}"]`);
/**
 * The page in view and an object on it, in the window. While a lesson is up to be printed there is a second
 * of each in the document, on a sheet, so these are looked for in the page area.
 */
const inView = (page: Page): Locator => page.locator('.op-viewport .op-page');
const shown = (page: Page, id: string): Locator => page.locator(`.op-viewport [data-object-id="${id}"]`);
const asked = (page: Page): Promise<Asked[]> => page.evaluate(() => window.__prints);
const pdfsOpened = (page: Page): Promise<number> => page.evaluate(() => window.__pdfsOpened);

/** Puts the stand-in where the browser's own Print is, before the app loads. */
async function standInForPrint(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__prints = [];
    window.__printOpen = false;
    window.print = () => {
      window.dispatchEvent(new Event('beforeprint'));
      window.__prints.push({ sheets: document.querySelectorAll('.op-print > .op-page').length });
      window.__printOpen = true;
    };
    // PDF.js reads a PDF in a worker, and asks it to open one with a message of this name.
    window.__pdfsOpened = 0;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...message: unknown[]) {
      if ((message[0] as { action?: string } | null)?.action === 'GetDocRequest') window.__pdfsOpened++;
      return Reflect.apply(post, this, message);
    } as Worker['postMessage'];
    // Before the app listens, so that this hears it first.
    window.addEventListener('beforeprint', (event) => {
      if (window.__printOpen) event.stopImmediatePropagation();
    });
  });
}

async function openPrint(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Print…' }).click();
  await expect(dialog(page)).toBeVisible();
}

/** Presses Print in the app's own window, and waits until the browser's Print has been asked for once more. */
async function pressPrint(page: Page): Promise<void> {
  const before = (await asked(page)).length;
  await dialog(page).getByRole('button', { name: 'Print', exact: true }).click();
  await expect.poll(async () => (await asked(page)).length, 'the browser’s Print is asked for').toBe(before + 1);
  await expect(dialog(page)).toBeHidden();
}

/** Prints from the File menu with what is chosen by `choose`, as far as the browser's Print being asked for. */
async function print(page: Page, choose: (choices: Locator) => Promise<void> = async () => {}): Promise<void> {
  await openPrint(page);
  await choose(dialog(page));
  await pressPrint(page);
}

/**
 * Sends ⌘P to whatever has the keyboard, as the key itself would, and says whether the app kept it from the
 * browser. The real key cannot be pressed for this: kept or not, nothing of the browser's shows that a test can see.
 */
const pressPrintKeyUnseen = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const press = new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', metaKey: true, bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(press);
    return press.defaultPrevented;
  });

/** Says what the browser says when its Print window is closed, by Print or by Cancel. */
const closeMacDialog = (page: Page): Promise<void> =>
  page.evaluate(() => {
    window.__printOpen = false;
    window.dispatchEvent(new Event('afterprint'));
  });

/** The size of each sheet as it is laid out, in CSS pixels. */
const sheetSizes = (page: Page): Promise<Array<[number, number]>> =>
  sheets(page).evaluateAll((all) => all.map((each) => [(each as HTMLElement).offsetWidth, (each as HTMLElement).offsetHeight] as [number, number]));

/** CSS pixels to a point: a point is a 72nd of an inch and a CSS pixel a 96th. */
const PX = 96 / 72;

/** The PDF Chromium makes of the window as it stands, read back: each page's size in points and the words on it, line by line. */
async function pdfOf(page: Page): Promise<Array<{ size: [number, number]; lines: string[]; pictures: number }>> {
  const bytes = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const pdf = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: true }).promise;
  const pages = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const read = await pdf.getPage(number);
    const { width, height } = read.getViewport({ scale: 1 });
    const content = await read.getTextContent();
    // Words on one line share a baseline, to within a point.
    const byLine = new Map<number, Array<{ x: number; words: string }>>();
    for (const item of content.items) {
      if (!('str' in item) || item.str.trim() === '') continue;
      const baseline = Math.round(item.transform[5] as number);
      byLine.set(baseline, [...(byLine.get(baseline) ?? []), { x: item.transform[4] as number, words: item.str }]);
    }
    const lines = [...byLine.entries()].sort((a, b) => b[0] - a[0]).map(([, parts]) => parts.sort((a, b) => a.x - b.x).map((part) => part.words).join(''));
    const drawn = await read.getOperatorList();
    // 85 is PDF.js's number for drawing a picture (`OPS.paintImageXObject`).
    pages.push({ size: [width, height] as [number, number], lines, pictures: drawn.fnArray.filter((op) => op === 85).length });
  }
  await pdf.loadingTask.destroy();
  return pages;
}

/** A line of words with nothing but its letters, so that how a PDF spaces them does not count. */
const letters = (line: string): string => line.replace(/\s+/g, '');

/**
 * The words of each text box and label under a root, line by line as they
 * are laid out: a new line wherever a letter starts further down than the
 * one before it. Hidden objects are passed over.
 */
function linesIn(root: Locator): Promise<string[]> {
  return root.evaluate((surface) => {
    const lines: string[] = [];
    for (const holder of surface.querySelectorAll<HTMLElement>('.op-text, .op-shape-label')) {
      if (holder.closest('[hidden]') || holder.classList.contains('op-text-editor')) continue;
      const words = [...holder.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
      if (!words?.textContent) continue;
      const range = document.createRange();
      let line = '';
      let top: number | null = null;
      for (let at = 0; at < words.textContent.length; at++) {
        range.setStart(words, at);
        range.setEnd(words, at + 1);
        const box = range.getClientRects()[0];
        if (!box || box.width === 0) continue;
        // Letters of one line start within a few pixels of each other down the page, whatever their shapes.
        if (top !== null && box.top - top > box.height / 2) {
          lines.push(line);
          line = '';
        }
        top = box.top;
        line += words.textContent[at];
      }
      if (line !== '') lines.push(line);
    }
    return lines.map((each) => each.replace(/\s+/g, ''));
  });
}

/**
 * Makes the page in view, while teaching, the size it is printed at: as many
 * CSS pixels to the point as paper has. The window is made as wide as that
 * takes, and tall enough that only its width decides.
 */
async function teachAtPaperSize(page: Page, pageWidth: number): Promise<void> {
  await teach(page);
  const wanted = pageWidth * PX;
  /** How wide the sheet is once the window has been laid out and drawn at the size it now is. */
  const widthNow = async (): Promise<number> => {
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    return (await sheet(page).boundingBox())!.width;
  };
  let width = 1600;
  // The first size tells how much of the window's width is not the sheet's. The second allows for that.
  for (let tries = 0; tries < 3; tries++) {
    await page.setViewportSize({ width, height: 2400 });
    const now = await widthNow();
    if (now === wanted) return;
    width = Math.round(width + wanted - now);
  }
  expect(await widthNow(), 'the page in view is the size it is printed at').toBe(wanted);
}

/** A picture of one printed sheet, as the page is laid out for a printer. */
async function pictureOfSheet(page: Page, index: number): Promise<Buffer> {
  await page.emulateMedia({ media: 'print' });
  const picture = await sheets(page).nth(index).screenshot({ scale: 'device' });
  await page.emulateMedia({ media: 'screen' });
  return picture;
}

async function open(page: Page, name: string, file: LessonFile): Promise<void> {
  await openLessonFile(page, name, writeLessonFile(file));
}

test.beforeEach(async ({ page }) => {
  await standInForPrint(page);
  await fakeDisk(page);
  await page.goto('./');
});

test.describe('the Print window of the app’s own', () => {
  test('is opened from the File menu and by ⌘P, while preparing and while teaching, and Cancel or Esc closes it with nothing printed', async ({ page }) => {
    await openPrint(page);
    await expect(dialog(page).getByRole('radio', { name: 'All pages' })).toBeChecked();
    await expect(dialog(page).getByRole('radio', { name: 'As prepared' })).toBeChecked();
    await expect(dialog(page).getByRole('checkbox', { name: 'Show hidden objects' })).not.toBeChecked();
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog(page)).toBeHidden();

    await page.keyboard.press('Meta+p');
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();

    await teach(page);
    await page.keyboard.press('Meta+p');
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await openPrint(page);
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();

    expect(await asked(page)).toEqual([]);
    await expect(block(page)).toHaveCount(0);
  });

  test('starts from the usual choices each time it is opened', async ({ page }) => {
    await openPrint(page);
    await dialog(page).getByRole('radio', { name: 'This page only' }).check();
    await dialog(page).getByRole('radio', { name: 'As it stands now' }).check();
    await dialog(page).getByRole('checkbox', { name: 'Show hidden objects' }).check();
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await openPrint(page);
    await expect(dialog(page).getByRole('radio', { name: 'All pages' })).toBeChecked();
    await expect(dialog(page).getByRole('radio', { name: 'As prepared' })).toBeChecked();
    await expect(dialog(page).getByRole('checkbox', { name: 'Show hidden objects' })).not.toBeChecked();
  });

  test('offers class ink only for a lesson printed as it stands now, ticked to begin with', async ({ page }) => {
    await openPrint(page);
    const classInk = dialog(page).getByRole('checkbox', { name: 'Class ink' });
    await expect(classInk).toBeDisabled();
    await dialog(page).getByRole('radio', { name: 'As it stands now' }).check();
    await expect(classInk).toBeEnabled();
    await expect(classInk).toBeChecked();
  });

  test('says, while preparing, that what taps showed is kept only while teaching, and does not say so while teaching', async ({ page }) => {
    const said = 'What taps have shown or hidden is kept only while teaching';
    await openPrint(page);
    await expect(dialog(page)).toContainText(said);
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await teach(page);
    await openPrint(page);
    await expect(dialog(page)).not.toContainText(said);
    await expect(dialog(page)).toContainText('what taps have shown or hidden');
  });

  test('keeps ⌘P for itself while it is open, so that the browser’s own Print is not opened behind it', async ({ page }) => {
    await openPrint(page);
    expect(await pressPrintKeyUnseen(page)).toBe(true);
  });

  test('closes a menu that was left open when ⌘P opens it, and leaves none open behind it', async ({ page }) => {
    await page.getByRole('button', { name: 'File' }).click();
    await expect(page.getByRole('menuitem', { name: 'Print…' })).toBeVisible();
    await page.keyboard.press('Meta+p');
    await expect(dialog(page)).toBeVisible();
    await expect(page.locator('[role="menu"]:popover-open')).toHaveCount(0);
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('[role="menu"]:popover-open')).toHaveCount(0);
  });

  test('is not opened by ⌘P while another screen is open, and the key is kept from the browser’s own Print all the same', async ({ page }) => {
    await page.getByRole('button', { name: 'File' }).click();
    await page.getByRole('menuitem', { name: 'Settings…' }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await expect(settings).toBeVisible();
    expect(await pressPrintKeyUnseen(page)).toBe(true);
    await expect(settings).toBeVisible();
    await expect(dialog(page)).toBeHidden();
  });
});

test.describe('a lesson printed', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, 'All Objects', await allObjectsLessonFile());
  });

  test('is a sheet for every page, each its own page’s shape, and the window itself is left as it was', async ({ page }) => {
    await print(page);
    expect(await asked(page)).toEqual([{ sheets: 2 }]);
    // A portrait Letter page and a landscape one, at 96 CSS pixels to the inch.
    expect(await sheetSizes(page)).toEqual([[816, 1056], [1056, 816]]);
    // Nothing of it shows in the window.
    await expect(block(page)).toBeHidden();
    await expect(inView(page)).toBeVisible();
    await expect(counter(page)).toHaveText('1 / 2');
  });

  test('is the page in view alone when that is chosen', async ({ page }) => {
    await turnToPage(page, 2, 2);
    await print(page, (choices) => choices.getByRole('radio', { name: 'This page only' }).check());
    expect(await asked(page)).toEqual([{ sheets: 1 }]);
    expect(await sheetSizes(page)).toEqual([[1056, 816]]);
    await expect(printed(page, 0, 'o14')).toBeAttached();
  });

  test('leaves nothing behind once the Mac’s window is closed, and prints again as well the second time', async ({ page }) => {
    await print(page);
    await closeMacDialog(page);
    await expect(block(page)).toHaveCount(0);
    await expect(page.locator('.op-page')).toHaveCount(1);

    await print(page);
    expect(await asked(page)).toEqual([{ sheets: 2 }, { sheets: 2 }]);
    await expect(sheets(page)).toHaveCount(2);
    await closeMacDialog(page);
    await expect(block(page)).toHaveCount(0);
  });

  test('marks nothing as changed and leaves nothing to undo', async ({ page }) => {
    await print(page, async (choices) => {
      await choices.getByRole('radio', { name: 'As it stands now' }).check();
      await choices.getByRole('checkbox', { name: 'Show hidden objects' }).check();
    });
    await closeMacDialog(page);
    await expect(lessonState(page)).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
    await expect(page).toHaveTitle('All Objects — OpenPresent');
  });

  test('as prepared has no class ink, nothing made or moved in class, and leaves out what starts hidden', async ({ page }) => {
    // Something is dragged in class first, and the answer shown by its button.
    await teach(page);
    await dragInClass(page, 'o2');
    await element(page, 'o5').click();
    await expect(element(page, 'o6')).toBeVisible();

    await print(page);
    const first = sheets(page).nth(0);
    await expect(first.locator('.op-class-ink path')).toHaveCount(0);
    await expect(printed(page, 0, 'o19')).toHaveCount(0);
    await expect(printed(page, 0, 'o6')).toBeHidden();
    // Where it was prepared, to the point: its element is not shifted, as the one in view is.
    expect(await printed(page, 0, 'o2').evaluate((drawn) => drawn.style.transform)).toBe('');
    expect(await shown(page, 'o2').evaluate((drawn) => drawn.style.transform)).toContain('translate');
  });

  test('as prepared leaves the lesson in the window as class left it: what was moved, what a tap showed, and what there is to undo', async ({ page }) => {
    await teach(page);
    await dragInClass(page, 'o2');
    await element(page, 'o5').click();
    await expect(element(page, 'o6')).toBeVisible();
    const moved = await element(page, 'o2').evaluate((drawn) => drawn.style.transform);
    expect(moved).toContain('translate');
    const before = { title: await page.title(), edited: await lessonState(page).allTextContents() };

    await print(page);
    await closeMacDialog(page);
    await expect(block(page)).toHaveCount(0);
    expect(await element(page, 'o2').evaluate((drawn) => drawn.style.transform)).toBe(moved);
    await expect(element(page, 'o6')).toBeVisible();
    expect({ title: await page.title(), edited: await lessonState(page).allTextContents() }).toEqual(before);
    // The move is in the lesson still, to be reset or kept as the teacher chooses: it is there the next time it is taught.
    await prep(page);
    await teach(page);
    expect(await element(page, 'o2').evaluate((drawn) => drawn.style.transform)).toBe(moved);
  });

  test('as prepared with hidden objects shown has them plainly, and not faint as they are while preparing', async ({ page }) => {
    await print(page, (choices) => choices.getByRole('checkbox', { name: 'Show hidden objects' }).check());
    await expect(printed(page, 0, 'o6')).not.toHaveAttribute('hidden');
    await expect(printed(page, 0, 'o6')).toHaveCSS('opacity', '1');
    // While the same object on the page in view, which is being prepared, is faint.
    await expect(shown(page, 'o6')).toHaveCSS('opacity', '0.4');
  });

  test('as it stands now, while teaching, has the class ink, what was moved, and what taps have shown and hidden', async ({ page }) => {
    await teach(page);
    await element(page, 'o5').click();
    await element(page, 'o9').click();
    await expect(element(page, 'o7')).toBeHidden();

    await print(page, (choices) => choices.getByRole('radio', { name: 'As it stands now' }).check());
    await expect(sheets(page).nth(0).locator('.op-class-ink path')).toHaveCount(2);
    await expect(printed(page, 0, 'o19')).toBeAttached();
    await expect(printed(page, 0, 'o6')).not.toHaveAttribute('hidden');
    await expect(printed(page, 0, 'o7')).toHaveAttribute('hidden');
    await closeMacDialog(page);

    // With hidden objects shown, what the tap hid is printed too.
    await print(page, async (choices) => {
      await choices.getByRole('radio', { name: 'As it stands now' }).check();
      await choices.getByRole('checkbox', { name: 'Show hidden objects' }).check();
    });
    await expect(printed(page, 0, 'o7')).not.toHaveAttribute('hidden');
    await closeMacDialog(page);

    // And without class ink, the ink is gone and the shape drawn in class is not.
    await print(page, async (choices) => {
      await choices.getByRole('radio', { name: 'As it stands now' }).check();
      await choices.getByRole('checkbox', { name: 'Class ink' }).uncheck();
    });
    await expect(sheets(page).nth(0).locator('.op-class-ink path')).toHaveCount(0);
    await expect(printed(page, 0, 'o19')).toBeAttached();
  });

  test('as it stands now, while preparing, has the ink and the moves, which are in the lesson, and everything showing as it starts', async ({ page }) => {
    await teach(page);
    await dragInClass(page, 'o2');
    await element(page, 'o5').click();
    const moved = await element(page, 'o2').evaluate((drawn) => drawn.style.transform);
    expect(moved).toContain('translate');
    await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Prep' }).click();

    await print(page, (choices) => choices.getByRole('radio', { name: 'As it stands now' }).check());
    await expect(sheets(page).nth(0).locator('.op-class-ink path')).toHaveCount(2);
    expect(await printed(page, 0, 'o2').evaluate((drawn) => drawn.style.transform)).toBe(moved);
    await expect(printed(page, 0, 'o6')).toHaveAttribute('hidden');
  });

  test('never has the selection, the handles, the page’s edge line, or the page’s zoom', async ({ page }) => {
    await layerRow(page, 'Kinetic energy').locator('.pick').click();
    await expect(element(page, 'o2')).toHaveClass(/is-selected/);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();

    await print(page);
    expect(await sheetSizes(page)).toEqual([[816, 1056], [1056, 816]]);
    await expect(printed(page, 0, 'o2')).not.toHaveClass(/is-selected/);
    await expect(block(page).locator('.op-handle, .op-edge, .op-overlay, .op-cover')).toHaveCount(0);
    // The sheet is cut at its page's edge, as a page is while teaching.
    await expect(sheets(page).nth(0)).toHaveCSS('overflow', 'hidden');
  });

  test('is drawn a sheet at a time, each PDF background kept as a picture at a printer’s sharpness and not as a canvas', async ({ page }) => {
    await print(page);
    await expect(block(page).locator('canvas')).toHaveCount(0);
    const behind = sheets(page).nth(0).locator('img.op-background');
    await expect(behind).toHaveCount(1);
    // 150 pixels to the inch of a Letter page, 8.5 inches by 11.
    expect(await behind.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1275, 1650]);
    await expect(sheets(page).nth(1).locator('.op-background')).toHaveCount(0);
  });

  test('is, for a printer, the sheets and nothing of the window, with colours printed as they are', async ({ page }) => {
    await print(page);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#app')).toBeHidden();
    await expect(sheets(page).nth(0)).toBeVisible();
    await expect(sheets(page).nth(1)).toBeVisible();
    await expect(block(page)).toHaveCSS('print-color-adjust', 'exact');
    // No shadow round the paper: it is the paper.
    await expect(sheets(page).nth(0)).toHaveCSS('box-shadow', 'none');
  });

  test('comes out of Chromium as a PDF with a page for each sheet, each its own page’s size, with its words as words', async ({ page }) => {
    await print(page, (choices) => choices.getByRole('radio', { name: 'As it stands now' }).check());
    const pdf = await pdfOf(page);
    expect(pdf).toHaveLength(2);
    expect(pdf.map((printedPage) => printedPage.size)).toEqual([[612, 792], [792, 612]]);
    expect(pdf[0]!.lines.map(letters)).toContain('Kineticenergy');
    expect(pdf[1]!.lines.map(letters)).toContain('Ablanklandscapepage');
    // The first page's PDF background is a picture in it, and the second page has none.
    expect(pdf[0]!.pictures).toBe(1);
    expect(pdf[1]!.pictures).toBe(0);
    // Chromium's own PDF says the window's Print window was closed, and the block went with it.
    await expect(block(page)).toHaveCount(0);
  });

  test('breaks its lines of text in the PDF where the page in view breaks them', async ({ page }) => {
    await teach(page);
    const onScreen = [await linesIn(page.locator('.op-viewport .op-surface'))];
    await turnToPage(page, 2, 2);
    onScreen.push(await linesIn(page.locator('.op-viewport .op-surface')));

    await print(page, (choices) => choices.getByRole('radio', { name: 'As it stands now' }).check());
    const pdf = await pdfOf(page);
    for (const [index, lines] of onScreen.entries()) {
      expect(lines.length, 'the page has lines of text to compare').toBeGreaterThan(3);
      expect(pdf[index]!.lines.map(letters).sort()).toEqual([...lines].sort());
    }
  });
});

/** Drags a text box by its words while teaching, a little way down and to the right, which moves it in class. */
async function dragInClass(page: Page, id: string): Promise<void> {
  const words = (await wordsOf(element(page, id)).boundingBox())!;
  const from = [words.x + words.width / 2, words.y + words.height / 2] as const;
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] + 30, from[1] + 20, { steps: 3 });
  await page.mouse.move(from[0] + 60, from[1] + 40, { steps: 3 });
  await page.mouse.up();
}

test.describe('a printed sheet, beside the page as it is taught from', () => {
  /** Requires a sheet, as laid out for a printer, to be the picture of the page in view while teaching, at the same size. */
  async function expectSheetIsThePageTaught(page: Page, testInfo: TestInfo, pageWidth: number, sheetIndex: number, name: string): Promise<void> {
    await teachAtPaperSize(page, pageWidth);
    const taught = await sheet(page).screenshot({ scale: 'device' });
    await print(page, (choices) => choices.getByRole('radio', { name: 'As it stands now' }).check());
    expectSamePicture(testInfo, await pictureOfSheet(page, sheetIndex), taught, name);
    await closeMacDialog(page);
  }

  test('is the same picture, for a page of every kind of object', async ({ page }, testInfo) => {
    await open(page, 'All Objects', await allObjectsLessonFile());
    await turnToPage(page, 2, 2);
    await expectSheetIsThePageTaught(page, testInfo, 792, 1, 'all-objects-page-2');
  });

  test('is the same picture, for a page of pictures, cropped, mirrored and turned', async ({ page }, testInfo) => {
    await open(page, 'Pictures', await picturesLessonFile());
    await picturesDrawn(page, 10);
    await expectSheetIsThePageTaught(page, testInfo, 612, 0, 'pictures-page-1');
  });

  test('is the same picture, for a page with web links on words: they are printed underlined and in the color of a link, as they are drawn', async ({ page }, testInfo) => {
    const words: TextObject = { id: 'o1', type: 'text', layer: 'middle', z: 0, x: 72, y: 72, width: 320, text: 'Read this page now\nand that one', fontSize: 24, bold: false, italic: false, align: 'left', color: '#1c2530', runs: [{ start: 5, end: 14, link: 'https://example.com/this' }, { start: 23, end: 27, underline: true, link: 'https://example.org/that' }] };
    const lesson: Lesson = { format: 'openpresent', formatVersion: 2, title: 'Links', pages: [{ id: 'p1', size: [612, 792], background: null, objects: [words] }] };
    await open(page, 'Links', { lesson, assets: new Map() });
    await expectSheetIsThePageTaught(page, testInfo, 612, 0, 'links-page-1');
    // And up for a printer once more, to be asked how the words on the sheet are drawn.
    await print(page, (choices) => choices.getByRole('radio', { name: 'As it stands now' }).check());
    await page.emulateMedia({ media: 'print' });
    const drawn = await printed(page, 0, 'o1').locator('.op-run').evaluateAll((runs) => runs.map((run) => [run.textContent, getComputedStyle(run).color, getComputedStyle(run).textDecorationLine]));
    expect(drawn).toEqual([['this page', 'rgb(11, 87, 208)', 'underline'], ['that', 'rgb(11, 87, 208)', 'underline']]);
  });

  test('is the same picture, for a page with colors on words: they are printed in their colors, a linked word in the color it was given and still underlined', async ({ page }, testInfo) => {
    const words: TextObject = { id: 'o1', type: 'text', layer: 'middle', z: 0, x: 72, y: 72, width: 320, text: 'Read this page now\nand that one', fontSize: 24, bold: false, italic: false, align: 'left', color: '#1c2530', runs: [{ start: 5, end: 9, color: '#c0392b' }, { start: 15, end: 22, color: '#1e7b34' }, { start: 23, end: 27, link: 'https://example.org/that', color: '#6b3fa0' }] };
    const lesson: Lesson = { format: 'openpresent', formatVersion: 2, title: 'Colors', pages: [{ id: 'p1', size: [612, 792], background: null, objects: [words] }] };
    await open(page, 'Colors', { lesson, assets: new Map() });
    await expectSheetIsThePageTaught(page, testInfo, 612, 0, 'colors-page-1');
    // And up for a printer once more, to be asked how the words on the sheet are drawn.
    await print(page, (choices) => choices.getByRole('radio', { name: 'As it stands now' }).check());
    await page.emulateMedia({ media: 'print' });
    const drawn = await printed(page, 0, 'o1').locator('.op-run').evaluateAll((runs) => runs.map((run) => [run.textContent, getComputedStyle(run).color, getComputedStyle(run).textDecorationLine]));
    expect(drawn).toEqual([['this', 'rgb(192, 57, 43)', 'none'], ['now\nand', 'rgb(30, 123, 52)', 'none'], ['that', 'rgb(107, 63, 160)', 'underline']]);
  });

  test('is the same lines of text, for a printer, as the page in view has', async ({ page }) => {
    await open(page, 'All Objects', await allObjectsLessonFile());
    await teach(page);
    const onScreen = await linesIn(page.locator('.op-viewport .op-surface'));
    await print(page, (choices) => choices.getByRole('radio', { name: 'As it stands now' }).check());
    await page.emulateMedia({ media: 'print' });
    expect(await linesIn(sheets(page).nth(0).locator('.op-surface'))).toEqual(onScreen);
  });

  test('has no cover on it, though the revealer has the page in view covered', async ({ page }) => {
    await open(page, 'Covered', { lesson: revealerLesson(), assets: new Map() });
    await teach(page);
    await page.getByRole('button', { name: 'Revealer' }).click();
    await expect(page.locator('.op-cover')).toBeVisible();
    await print(page, (choices) => choices.getByRole('radio', { name: 'As it stands now' }).check());
    await expect(block(page).locator('.op-cover')).toHaveCount(0);
    await expect(page.locator('.op-viewport .op-cover')).toBeVisible();
  });
});

test.describe('lessons of other shapes and sizes', () => {
  test('a new lesson of one empty page is one white sheet', async ({ page }) => {
    await print(page);
    expect(await asked(page)).toEqual([{ sheets: 1 }]);
    await expect(sheets(page).nth(0).locator('.op-object')).toHaveCount(0);
    const pdf = await pdfOf(page);
    expect(pdf).toHaveLength(1);
    expect(pdf[0]!.lines).toEqual([]);
  });

  test('a lesson of sixty pages of several sizes is sixty sheets, and sixty pages of a PDF, each its own size', async ({ page }) => {
    test.slow();
    // Letter both ways, A4, a wide slide, and the smallest and largest pages a lesson can have.
    const sizes: Array<[number, number]> = [[612, 792], [792, 612], [595.28, 841.89], [1920, 1080], [72, 72], [3600, 3600]];
    const words = (text: string): TextObject => ({ id: '', type: 'text', layer: 'middle', z: 0, x: 4, y: 4, width: 60, autoWidth: true, text, fontSize: 12, bold: false, italic: false, align: 'left', color: '#1c2530' });
    const lesson: Lesson = {
      format: 'openpresent',
      formatVersion: 2,
      title: 'Sixty',
      pages: Array.from({ length: 60 }, (_, index) => ({ id: `p${index + 1}`, size: sizes[index % sizes.length]!, background: null, objects: [{ ...words(`Page ${index + 1}`), id: `o${index + 1}` }] })),
    };
    await open(page, 'Sixty', { lesson, assets: new Map() });
    await print(page);
    expect(await asked(page)).toEqual([{ sheets: 60 }]);

    const pdf = await pdfOf(page);
    expect(pdf).toHaveLength(60);
    for (const [index, printedPage] of pdf.entries()) {
      const [width, height] = sizes[index % sizes.length]!;
      // Chromium gives a page's size in 300ths of an inch, rounded down: an A4 page, 595.28 points wide, comes out 594.96.
      expect(Math.abs(printedPage.size[0] - width), `page ${index + 1} is as wide as its own page`).toBeLessThan(0.5);
      expect(Math.abs(printedPage.size[1] - height), `page ${index + 1} is as tall as its own page`).toBeLessThan(0.5);
      expect(printedPage.lines.map(letters)).toEqual([`Page${index + 1}`]);
    }
  });

  test('a lesson over a PDF of many pages has every background drawn, one after another', async ({ page }) => {
    await importPdf(page, 'Twelve.pdf', buildPdf(Array.from({ length: 12 }, (_, index) => ({ width: 612, height: 792, text: `Slide ${index + 1}` }))));
    await expect(counter(page)).toHaveText('1 / 12');
    await print(page);
    expect(await asked(page)).toEqual([{ sheets: 12 }]);
    await expect(block(page).locator('img.op-background')).toHaveCount(12);
    await expect(block(page).locator('canvas')).toHaveCount(0);
    const drawn = await block(page).locator('img.op-background').evaluateAll((all) => all.every((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth === 1275));
    expect(drawn).toBe(true);
  });

  test('a picture that is on several sheets is read from the lesson once for them all', async ({ page }) => {
    await open(page, 'Pictures', await picturesLessonFile());
    await print(page);
    // The picture of four quarters is on both pages: `o2` on the first and `o15` on the second.
    const first = await printed(page, 0, 'o2').locator('img').getAttribute('src');
    expect(first).toMatch(/^blob:/);
    expect(await printed(page, 1, 'o15').locator('img').getAttribute('src')).toBe(first);
  });

  test('a PDF behind many pages is opened once for all the sheets, and not once a sheet', async ({ page }) => {
    await importPdf(page, 'Twelve.pdf', buildPdf(Array.from({ length: 12 }, (_, index) => ({ width: 612, height: 792, text: `Slide ${index + 1}` }))));
    await expect(counter(page)).toHaveText('1 / 12');
    await expect(inView(page).locator('.op-background')).toBeVisible();
    const opened = await pdfsOpened(page);
    await print(page);
    await expect(block(page).locator('img.op-background')).toHaveCount(12);
    expect((await pdfsOpened(page)) - opened).toBe(1);
  });

  /** Whether the browser still holds what is at an address it made. */
  const held = (page: Page, address: string): Promise<boolean> => page.evaluate((at) => fetch(at).then(() => true, () => false), address);

  test('once the Mac’s window is closed, the picture kept of each PDF page is let go of', async ({ page }) => {
    await importPdf(page, 'Two.pdf', buildPdf([{ width: 612, height: 792, text: 'One' }, { width: 612, height: 792, text: 'Two' }]));
    await expect(counter(page)).toHaveText('1 / 2');
    await print(page);
    const background = (await block(page).locator('img.op-background').nth(1).getAttribute('src'))!;
    expect(await held(page, background)).toBe(true);
    await closeMacDialog(page);
    expect(await held(page, background)).toBe(false);
  });

  test('once the Mac’s window is closed, the picture files read for the sheets are let go of, and the page in view keeps its own', async ({ page }) => {
    await open(page, 'Pictures', await picturesLessonFile());
    await print(page);
    const picture = (await printed(page, 0, 'o2').locator('img').getAttribute('src'))!;
    expect(await held(page, picture)).toBe(true);
    await closeMacDialog(page);
    expect(await held(page, picture)).toBe(false);
    expect(await held(page, (await shown(page, 'o2').locator('img').getAttribute('src'))!)).toBe(true);
  });

  test('a lesson that is read-only prints as any other', async ({ page }) => {
    const newer = { format: 'openpresent', formatVersion: 99, title: 'Future', pages: [{ id: 'p1', size: [612, 792], background: null, objects: [{ id: 'o1', type: 'text', layer: 'middle', z: 0, x: 72, y: 140, width: 300, text: 'Kinetic energy', fontSize: 18, bold: true, italic: false, align: 'left', color: '#1c2530' }] }] };
    await writeDiskFile(page, 'future.op', zipSync({ 'lesson.json': strToU8(JSON.stringify(newer)) }));
    await setDisk(page, { open: 'future.op' });
    await page.keyboard.press('Meta+o');
    await expect(lessonState(page)).toHaveText('Read-only');
    await page.getByRole('alert').getByRole('button', { name: 'Dismiss' }).click();

    await print(page);
    expect(await asked(page)).toEqual([{ sheets: 1 }]);
    await expect(printed(page, 0, 'o1')).toHaveText('Kinetic energy');
    await closeMacDialog(page);
    await expect(lessonState(page)).toHaveText('Read-only');
  });

  test('a lesson that has lost a picture’s file prints, with the empty box the page shows in its place', async ({ page }) => {
    const file = await picturesLessonFile();
    const lost = [...file.assets.keys()].find((path) => path.endsWith('.svg'))!;
    file.assets.delete(lost);
    await open(page, 'Pictures', file);
    await print(page);
    expect(await asked(page)).toEqual([{ sheets: 2 }]);
    await expect(sheets(page).nth(0).locator('.op-image.is-empty')).toHaveCount(await page.locator('.op-viewport .op-image.is-empty').count());
    expect(await sheets(page).nth(0).locator('.op-image.is-empty').count()).toBeGreaterThan(0);
  });
});

test.describe('the window, while a lesson is printed', () => {
  test('has stored what it holds before the browser’s Print is asked for, which stops everything until its window is closed', async ({ page }) => {
    await addText(page, 100, 100, 'Written just before printing');
    // The page's clock is stopped, so that the usual short wait never ends: only printing can have stored the lesson.
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    await addText(page, 100, 300, 'and this');
    expect((await storedCopies(page)).some((copy) => copy.lessonJson.includes('and this'))).toBe(false);

    await openPrint(page);
    await dialog(page).getByRole('button', { name: 'Print', exact: true }).click();
    // The screen is drawn closed before the browser is asked, which takes the clock two frames on.
    await expect(dialog(page)).toBeHidden();
    await page.clock.runFor(100);
    expect(await asked(page)).toEqual([{ sheets: 1 }]);
    const stored = await storedCopies(page);
    expect(stored).toHaveLength(1);
    expect(stored[0]!.lessonJson).toContain('and this');
  });

  test('finishes a text box that is being typed in, and prints it with its words', async ({ page }) => {
    await page.keyboard.press('t');
    await sheet(page).click({ position: { x: 100, y: 100 } });
    await page.keyboard.type('Half typed');
    await page.keyboard.press('Meta+p');
    await expect(dialog(page)).toBeVisible();
    await expect(page.locator('.op-text-editor')).toHaveCount(0);
    await pressPrint(page);
    await expect(sheets(page).nth(0).locator('.op-text')).toHaveText('Half typed');
  });

  test('is where it was scrolled to once the Mac’s window is closed: zoomed in while preparing, and down a tall page while teaching', async ({ page }) => {
    await open(page, 'All Objects', await allObjectsLessonFile());
    const area = page.locator('.op-viewport');
    /** Where the page area is scrolled to. */
    const at = (): Promise<[number, number]> => area.evaluate((scrolled) => [scrolled.scrollLeft, scrolled.scrollTop]);
    /** Prints, with the page laid out for the printer for as long as the Mac's window is open, as Chrome lays it out. */
    const printAndClose = async (): Promise<void> => {
      await print(page);
      await page.emulateMedia({ media: 'print' });
      await expect(page.locator('#app')).toBeHidden();
      await page.emulateMedia({ media: 'screen' });
      await closeMacDialog(page);
    };

    for (let times = 0; times < 3; times++) await page.keyboard.press('Meta+Alt+Equal');
    await area.evaluate((scrolled) => scrolled.scrollTo(240, 310));
    const zoomed = await at();
    expect(zoomed).toEqual([240, 310]);
    await printAndClose();
    expect(await at()).toEqual(zoomed);

    await teach(page);
    await area.evaluate((scrolled) => scrolled.scrollTo(0, 150));
    const down = await at();
    expect(down).toEqual([0, 150]);
    await printAndClose();
    expect(await at()).toEqual(down);
  });

  test('printed again with the first never said to be closed, as Chrome never leaves it, starts afresh and is not stuck', async ({ page }) => {
    await print(page);
    await print(page);
    expect(await asked(page)).toEqual([{ sheets: 1 }, { sheets: 1 }]);
    await expect(sheets(page)).toHaveCount(1);
    await expect(block(page)).toHaveCount(1);
  });

  test('can be stopped while its sheets are being made ready, and then nothing is printed and nothing left behind', async ({ page }) => {
    await importPdf(page, 'Thirty.pdf', buildPdf(Array.from({ length: 30 }, () => ({ width: 612, height: 792, text: 'A slide' }))));
    await expect(counter(page)).toHaveText('1 / 30');
    await openPrint(page);
    await dialog(page).getByRole('button', { name: 'Print', exact: true }).click();
    await expect(dialog(page).getByRole('status')).toContainText('of 30');
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(block(page)).toHaveCount(0);
    // Fixed wait (nothing): the browser's Print is not asked for after the sheets were dropped, which has no moment of its own to wait for.
    await page.waitForTimeout(300);
    expect(await asked(page)).toEqual([]);
    await expect(lessonName(page)).toHaveText('Thirty');
  });

  test('is stopped by the browser’s own Print asked for while its sheets are being made ready, which gets the line, and nothing is printed of it', async ({ page }) => {
    await importPdf(page, 'Thirty.pdf', buildPdf(Array.from({ length: 30 }, () => ({ width: 612, height: 792, text: 'A slide' }))));
    await expect(counter(page)).toHaveText('1 / 30');
    await openPrint(page);
    const go = dialog(page).getByRole('button', { name: 'Print', exact: true });
    await go.click();
    await expect(dialog(page).getByRole('status')).toContainText('of 30');
    const given = await page.evaluate(() => {
      window.dispatchEvent(new Event('beforeprint'));
      const given = { words: document.querySelector('.op-print')?.textContent, sheets: document.querySelectorAll('.op-print > .op-page').length };
      window.dispatchEvent(new Event('afterprint'));
      return given;
    });
    expect(given).toEqual({ words: 'To print this lesson, use File > Print in OpenPresent.', sheets: 0 });
    // The screen is as it was before Print was pressed, to be pressed again.
    await expect(go).toBeEnabled();
    await expect(dialog(page).getByRole('status')).toHaveText('');
    await expect(block(page)).toHaveCount(0);
    // Fixed wait (nothing): the browser's Print is not asked for after the sheets were dropped, which has no moment of its own to wait for.
    await page.waitForTimeout(300);
    expect(await asked(page)).toEqual([]);

    await pressPrint(page);
    expect(await asked(page)).toEqual([{ sheets: 30 }]);
  });

  test('says so if the sheets cannot be made ready, leaves nothing up, and can be asked again or closed', async ({ page }) => {
    await importPdf(page, 'Three.pdf', buildPdf(Array.from({ length: 3 }, () => ({ width: 612, height: 792, text: 'A slide' }))));
    await expect(counter(page)).toHaveText('1 / 3');
    // The browser fails at something no sheet can do without, as it might when it is out of room.
    await page.evaluate(() => {
      const real = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = () => {
        HTMLCanvasElement.prototype.toBlob = real;
        throw new Error('No room for a picture');
      };
    });
    await openPrint(page);
    const go = dialog(page).getByRole('button', { name: 'Print', exact: true });
    await go.click();
    await expect(dialog(page).getByRole('alert')).toHaveText('This lesson could not be made ready to print. Try again, or cancel.');
    await expect(dialog(page).getByRole('status')).toHaveText('');
    await expect(block(page)).toHaveCount(0);
    expect(await asked(page)).toEqual([]);
    await expect(go).toBeEnabled();

    // The fault was the one time. Asked again, it prints, and no longer says it could not.
    await pressPrint(page);
    expect(await asked(page)).toEqual([{ sheets: 3 }]);
    await closeMacDialog(page);
    await openPrint(page);
    await expect(dialog(page).getByRole('alert')).toHaveCount(0);
  });
});

test.describe('the browser’s own Print, from its menu', () => {
  test('is given one line that says where the app’s Print is, and not the window', async ({ page }) => {
    await open(page, 'Taps', await tapsLessonFile());
    await page.evaluate(() => void window.dispatchEvent(new Event('beforeprint')));
    await expect(block(page)).toHaveText('To print this lesson, use File > Print in OpenPresent.');
    await page.emulateMedia({ media: 'print' });
    await expect(block(page)).toBeVisible();
    await expect(page.locator('#app')).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => void window.dispatchEvent(new Event('afterprint')));
    await expect(block(page)).toHaveCount(0);
  });

  test('never finds the sheets of a lesson printed before, though the browser never said that its window had closed', async ({ page }) => {
    await open(page, 'Taps', await tapsLessonFile());
    await print(page);
    await expect(sheets(page)).not.toHaveCount(0);
    // The Mac's window is closed, and nothing says so.
    await page.evaluate(() => void (window.__printOpen = false));
    await page.evaluate(() => void window.dispatchEvent(new Event('beforeprint')));
    await expect(block(page)).toHaveCount(1);
    await expect(block(page)).toHaveText('To print this lesson, use File > Print in OpenPresent.');
    await expect(sheets(page)).toHaveCount(0);
  });

  test('comes out of Chromium as a PDF of that one line, and the window is as it was afterwards', async ({ page }) => {
    await open(page, 'Taps', await tapsLessonFile());
    const pdf = await pdfOf(page);
    expect(pdf).toHaveLength(1);
    expect(pdf[0]!.lines.map(letters)).toEqual(['Toprintthislesson,useFile>PrintinOpenPresent.']);
    await expect(block(page)).toHaveCount(0);
    await expect(inView(page)).toBeVisible();
  });
});
