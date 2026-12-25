import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { TextObject } from '../../src/format';
import { buildPdf } from '../helpers/minimal-pdf';
import { sampleLesson } from '../helpers/sample';
import { diskCalls, fakeDisk, readDiskFile, setDisk, storedCopies, writeDiskFile } from './helpers/disk';
import { addText, boxes, counter, importPdf, lessonName, lessonState, openLessonFile, selectRows, sheet } from './helpers/page';

const PDF = buildPdf([
  { width: 612, height: 792, gray: 0.9 },
  { width: 792, height: 612, gray: 0.6 },
  { width: 612, height: 1008, gray: 0.3 },
]);

/** The words of the text boxes in a lesson file, or none for bytes that are no lesson yet. */
const wordsIn = (bytes: Uint8Array): string[] => {
  if (bytes.byteLength === 0) return [];
  return readLessonFile(bytes).lesson.pages.flatMap((each) => each.objects.filter((object): object is TextObject => object.type === 'text').map((object) => object.text));
};
/** The words of the text boxes in a file on the fake disk, or none while the file is not there or is still being written. */
async function wordsOnDisk(page: Page, name: string): Promise<string[]> {
  const bytes = await readDiskFile(page, name);
  try {
    return bytes ? wordsIn(bytes) : [];
  } catch {
    return [];
  }
}
const notice = (page: Page) => page.getByRole('alert');

async function fileMenu(page: Page, item: string): Promise<void> {
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** Everything about the page in view that a teacher could see change. */
async function describePage(page: Page) {
  return page.evaluate(() => {
    const sheetBox = document.querySelector('.op-page')!.getBoundingClientRect();
    const round = (value: number): number => Math.round(value * 10) / 10;
    const texts = [...document.querySelectorAll<HTMLElement>('.op-text:not(.op-text-editor)')]
      .map((element) => {
        const box = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          text: element.textContent,
          x: round(box.left - sheetBox.left),
          y: round(box.top - sheetBox.top),
          width: round(box.width),
          height: round(box.height),
          font: `${style.fontStyle} ${style.fontWeight} ${style.fontSize}`,
          align: style.textAlign,
          color: style.color,
        };
      })
      .sort((a, b) => (a.text ?? '').localeCompare(b.text ?? ''));
    // The colour at the middle of the PDF page, which differs from page to page.
    const canvas = document.querySelector<HTMLCanvasElement>('canvas.op-background');
    let pdfColour: number[] | null = null;
    if (canvas) {
      const copy = document.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      const context = copy.getContext('2d')!;
      context.drawImage(canvas, 0, 0);
      pdfColour = [...context.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data.slice(0, 3)];
    }
    return {
      counter: document.querySelector('output')!.textContent!.trim(),
      shape: round(sheetBox.width / sheetBox.height),
      pdfColour,
      texts,
    };
  });
}

/**
 * Describes every page of a lesson made from a PDF, leaving the first page in
 * view. A PDF page is drawn a moment after the page turns, so it waits for that.
 */
async function describeLesson(page: Page) {
  const total = Number((await counter(page).textContent())!.split('/')[1]);
  while (await page.getByRole('button', { name: 'Previous page' }).isEnabled()) await page.keyboard.press('ArrowLeft');
  const pages = [];
  for (let number = 1; number <= total; number++) {
    await expect(counter(page)).toHaveText(`${number} / ${total}`);
    await expect(page.locator('canvas.op-background')).toBeVisible();
    pages.push(await describePage(page));
    if (number < total) await page.keyboard.press('ArrowRight');
  }
  while (await page.getByRole('button', { name: 'Previous page' }).isEnabled()) await page.keyboard.press('ArrowLeft');
  return pages;
}

/** Builds a lesson worth saving: three PDF pages, with formatted text on two of them. */
async function buildLesson(page: Page): Promise<void> {
  await importPdf(page, 'Energy Transfer.pdf', PDF);
  await expect(counter(page)).toHaveText('1 / 3');
  await expect(page.locator('canvas.op-background')).toBeVisible();

  await addText(page, 120, 150, 'Kinetic energy');
  await page.getByRole('button', { name: 'Bold', exact: true }).click();
  await page.getByRole('button', { name: 'Red', exact: true }).click();
  await addText(page, 160, 320, 'Energy of motion');

  // The new box is selected, so the arrows would nudge it. Page Down turns the page whatever is selected.
  await page.keyboard.press('PageDown');
  await expect(counter(page)).toHaveText('2 / 3');
  await addText(page, 200, 120, 'Potential energy');
  await page.getByLabel('Size', { exact: true }).fill('30');
  await page.getByLabel('Size', { exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Align center', exact: true }).click();
  await page.keyboard.press('PageUp');
  await expect(counter(page)).toHaveText('1 / 3');
}

async function waitForStoredCopy(page: Page, containing: string): Promise<void> {
  await expect
    .poll(async () => (await storedCopies(page)).some((copy) => copy.lessonJson.includes(containing)))
    .toBe(true);
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
});

test.describe('saving', () => {
  test('Save asks where the first time, suggesting the lesson’s name, and not again', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    await page.keyboard.press('Meta+s');

    await expect(lessonState(page)).toHaveCount(0);
    expect(await diskCalls(page)).toEqual([{ window: 'save', suggestedName: 'Untitled Lesson.op' }]);
    const first = readLessonFile((await readDiskFile(page, 'Untitled Lesson.op'))!);
    expect(first.lesson.pages[0]!.objects.map((object) => (object as TextObject).text)).toEqual(['Kinetic energy']);

    await addText(page, 200, 300, 'Potential energy');
    await expect(lessonState(page)).toHaveText('Edited');
    await page.keyboard.press('Meta+s');

    await expect(lessonState(page)).toHaveCount(0);
    expect(await diskCalls(page)).toHaveLength(1);
    const second = readLessonFile((await readDiskFile(page, 'Untitled Lesson.op'))!);
    expect(second.lesson.pages[0]!.objects.map((object) => (object as TextObject).text)).toEqual([
      'Kinetic energy',
      'Potential energy',
    ]);
  });

  test('the saved file is a valid lesson with the original PDF inside', async ({ page }) => {
    await buildLesson(page);
    await setDisk(page, { saveAs: 'Energy.op' });
    await fileMenu(page, 'Save As');
    await expect(lessonState(page)).toHaveCount(0);

    const bytes = (await readDiskFile(page, 'Energy.op'))!;
    const opened = readLessonFile(bytes);

    expect(opened.warnings).toEqual([]);
    expect(opened.readOnly).toBe(false);
    expect(opened.lesson.title).toBe('Energy');
    expect(opened.lesson.pages.map((lessonPage) => lessonPage.size)).toEqual([
      [612, 792],
      [792, 612],
      [612, 1008],
    ]);
    expect(opened.lesson.pages.map((lessonPage) => lessonPage.objects.length)).toEqual([2, 1, 0]);
    expect(opened.lesson.pages[0]!.objects[1]).toMatchObject({
      type: 'text',
      text: 'Energy of motion',
      bold: true,
      color: '#c0392b',
      layer: 'middle',
    });
    // A new text box wraps, which it says by carrying no field for it.
    expect(opened.lesson.pages[0]!.objects[1]).not.toHaveProperty('autoWidth');
    expect(opened.lesson.pages[1]!.objects[0]).toMatchObject({ text: 'Potential energy', fontSize: 30, align: 'center' });
    // One PDF for all three pages, byte for byte the file that was imported.
    expect([...opened.assets.values()]).toEqual([PDF]);
    // Writing it again gives the same bytes: nothing is lost or reordered.
    expect(writeLessonFile(opened)).toEqual(bytes);
  });

  test('Save As saves a copy under a new name, which becomes the lesson’s file', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    await page.keyboard.press('Meta+s');
    await expect(lessonName(page)).toHaveText('Untitled Lesson');

    await setDisk(page, { saveAs: 'Period 3.op' });
    await page.keyboard.press('Shift+Meta+s');
    await expect(lessonName(page)).toHaveText('Period 3');
    expect((await diskCalls(page)).at(-1)).toEqual({ window: 'save', suggestedName: 'Untitled Lesson.op' });

    await addText(page, 200, 300, 'Added later');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);

    expect(await diskCalls(page)).toHaveLength(2);
    expect(readLessonFile((await readDiskFile(page, 'Period 3.op'))!).lesson.pages[0]!.objects).toHaveLength(2);
    expect(readLessonFile((await readDiskFile(page, 'Period 3.op'))!).lesson.title).toBe('Period 3');
    expect(readLessonFile((await readDiskFile(page, 'Untitled Lesson.op'))!).lesson.pages[0]!.objects).toHaveLength(1);
  });

  test('closing the Save window without choosing saves nothing', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    await setDisk(page, { cancel: true });
    await page.keyboard.press('Meta+s');

    await expect.poll(() => diskCalls(page)).toHaveLength(1);
    await expect(lessonState(page)).toHaveText('Edited');
    await expect(notice(page)).toHaveCount(0);
    expect(await readDiskFile(page, 'Untitled Lesson.op')).toBeNull();
  });

  test('a save that the Mac refuses leaves the lesson with the name it had, not the one chosen for the file', async ({ page }) => {
    await addText(page, 200, 150, 'First');
    // The file is chosen, and then cannot be written, as when the disk is full or the folder may not be changed.
    await page.evaluate(() => {
      FileSystemFileHandle.prototype.createWritable = async () => {
        throw new DOMException('The disk is full.', 'QuotaExceededError');
      };
    });
    await setDisk(page, { saveAs: 'Weight.op' });
    await page.keyboard.press('Meta+s');

    await expect(notice(page)).toBeVisible();
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    await expect(lessonState(page)).toHaveText('Edited');
    await addText(page, 200, 400, 'Second');
    await expect.poll(async () => (await storedCopies(page)).map((copy) => (JSON.parse(copy.lessonJson) as { title: string }).title)).toEqual(['Untitled Lesson']);
  });

  test('a save to the lesson’s file that the Mac refuses is said to have failed until a save to that file works, and no longer', async ({ page }) => {
    await addText(page, 200, 150, 'First');
    await setDisk(page, { saveAs: 'Weight.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);

    await addText(page, 200, 400, 'Second');
    await page.evaluate(() => {
      const createWritable = FileSystemFileHandle.prototype.createWritable;
      FileSystemFileHandle.prototype.createWritable = async function () {
        FileSystemFileHandle.prototype.createWritable = createWritable;
        throw new DOMException('The disk is full.', 'QuotaExceededError');
      };
    });
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toContainText('“Weight.op” could not be saved. Use Save As to save a copy somewhere else.');
    await expect(lessonState(page)).toHaveText('Edited');

    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
    expect(await wordsOnDisk(page, 'Weight.op')).toEqual(['First', 'Second']);
  });

  test('a save that the Mac refuses once another lesson is in the window says which file could not be saved, and gives no advice about the lesson in the window', async ({ page }) => {
    await addText(page, 200, 150, 'First');
    await setDisk(page, { saveAs: 'Weight.op' });
    await page.evaluate(() => {
      FileSystemFileHandle.prototype.createWritable = async () => {
        // Fixed wait (stand-in): a disk that is slow on purpose, so that another lesson is in the window by the time it refuses.
        await new Promise((soon) => setTimeout(soon, 1000));
        throw new DOMException('The disk is full.', 'QuotaExceededError');
      };
    });
    await page.keyboard.press('Meta+s');
    await expect.poll(async () => (await diskCalls(page)).length).toBe(1);
    page.once('dialog', (dialog) => void dialog.accept());
    await fileMenu(page, 'New Lesson');
    await expect(boxes(page)).toHaveCount(0);

    await expect(notice(page).locator('span')).toHaveText('“Weight.op” could not be saved.');
  });

  test('a save to a file that the teacher does not let the app change, when Chrome asks, says so, with what they can do', async ({ page }) => {
    await addText(page, 200, 150, 'First');
    await setDisk(page, { saveAs: 'Weight.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 400, 'Second');
    // As after Chrome has been restarted: it asks again whether the file may be changed, and the teacher says no.
    await page.evaluate(() => {
      Object.assign(FileSystemFileHandle.prototype, { queryPermission: async () => 'prompt', requestPermission: async () => 'denied' });
    });
    await page.keyboard.press('Meta+s');
    await expect(notice(page).locator('span')).toHaveText('OpenPresent was not allowed to change “Weight.op”. Use Save As to save a copy.');
    await expect(lessonState(page)).toHaveText('Edited');
    expect(await wordsOnDisk(page, 'Weight.op')).toEqual(['First']);
  });

  test('saving while a text box is being typed in saves that box too', async ({ page }) => {
    await page.keyboard.press('t');
    await sheet(page).click({ position: { x: 200, y: 150 } });
    await page.keyboard.type('Still typing');
    await page.keyboard.press('Meta+s');

    await expect(lessonState(page)).toHaveCount(0);
    await expect(boxes(page)).toHaveText('Still typing');
    const saved = readLessonFile((await readDiskFile(page, 'Untitled Lesson.op'))!);
    expect(saved.lesson.pages[0]!.objects).toMatchObject([{ text: 'Still typing' }]);
  });

  test('saving to the lesson’s own file while a text box is being typed in saves that box too', async ({ page }) => {
    await addText(page, 200, 150, 'First');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);

    // This save asks nothing, so nothing but the save itself takes in what is being typed.
    await page.keyboard.press('t');
    await sheet(page).click({ position: { x: 200, y: 400 } });
    await page.keyboard.type('Still typing');
    await page.keyboard.press('Meta+s');

    await expect(boxes(page)).toHaveText(['First', 'Still typing']);
    await expect(lessonState(page)).toHaveCount(0);
    const saved = readLessonFile((await readDiskFile(page, 'Untitled Lesson.op'))!);
    expect(saved.lesson.pages[0]!.objects).toMatchObject([{ text: 'First' }, { text: 'Still typing' }]);
  });
});

test.describe('a window reloaded straight after a save to this Mac', () => {
  test('after the first save of a lesson, has the lesson as its file’s, by the file’s name, with nothing marked as changed', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    // Stored with its changes and no file, as it is a moment after they are made.
    await expect.poll(async () => (await storedCopies(page)).map((copy) => [copy.dirty, copy.fileName])).toEqual([[true, null]]);
    await setDisk(page, { saveAs: 'Energy.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await page.reload();

    await expect(boxes(page)).toHaveText('One');
    await expect(lessonName(page)).toHaveText('Energy');
    await expect(lessonState(page)).toHaveCount(0);
    // Save goes to that file, and asks for none.
    await addText(page, 200, 300, 'Two');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(wordsIn((await readDiskFile(page, 'Energy.op'))!)).toEqual(['One', 'Two']);
    expect(await diskCalls(page)).toEqual([]);
  });
});

test.describe('a save to this Mac that takes a while', () => {
  /** Makes every write to a file take a second and a half to finish, as to a slow disk, and counts those begun. */
  async function slowDisk(page: Page): Promise<() => Promise<number>> {
    await page.evaluate(() => {
      const createWritable = FileSystemFileHandle.prototype.createWritable;
      (window as unknown as { __writesBegun: number }).__writesBegun = 0;
      (window as unknown as { __writesAsked: number }).__writesAsked = 0;
      FileSystemFileHandle.prototype.createWritable = async function (...options) {
        (window as unknown as { __writesAsked: number }).__writesAsked += 1;
        const stream = await createWritable.apply(this, options);
        const close = stream.close.bind(stream);
        stream.close = async () => {
          const counts = window as unknown as { __writesBegun: number; __writing: number; __mostAtOnce: number };
          counts.__writesBegun += 1;
          counts.__writing = (counts.__writing ?? 0) + 1;
          counts.__mostAtOnce = Math.max(counts.__mostAtOnce ?? 0, counts.__writing);
          // Fixed wait (stand-in): a disk that is slow on purpose, so that writes that did not take turns would overlap.
          await new Promise((done) => setTimeout(done, 1500));
          await close();
          counts.__writing -= 1;
        };
        return stream;
      };
    });
    return () => page.evaluate(() => (window as unknown as { __writesBegun: number }).__writesBegun);
  }

  /**
   * How many writes to a file the app has asked for since the disk was slowed, once whatever it was about to
   * do has been done: a save that waited its turn asks for its write as soon as the save before it is over.
   */
  async function writesAsked(page: Page): Promise<number> {
    for (let turn = 0; turn < 3; turn++) await page.evaluate(() => new Promise((done) => setTimeout(done, 0)));
    return page.evaluate(() => (window as unknown as { __writesAsked: number }).__writesAsked);
  }

  test('marks as saved what it wrote, and no more: words typed meanwhile are still Edited, still stored, and are in the next save', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    const begun = await slowDisk(page);

    await addText(page, 200, 300, 'Two');
    await page.keyboard.press('Meta+s');
    await expect.poll(begun).toBe(1);
    await addText(page, 200, 450, 'Three');
    await expect.poll(() => wordsOnDisk(page, 'Untitled Lesson.op')).toEqual(['One', 'Two']);

    await expect(lessonState(page)).toHaveText('Edited');
    await expect.poll(async () => (await storedCopies(page)).map((copy) => [copy.dirty, copy.lessonJson.includes('Three')])).toEqual([[true, true]]);
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(wordsIn((await readDiskFile(page, 'Untitled Lesson.op'))!)).toEqual(['One', 'Two', 'Three']);
  });

  test('is finished before another save of the lesson is begun: Save pressed meanwhile is made after it, once, of the lesson as it then is', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    const begun = await slowDisk(page);

    await addText(page, 200, 300, 'Two');
    await page.keyboard.press('Meta+s');
    await expect.poll(begun).toBe(1);
    await addText(page, 200, 450, 'Three');
    await page.keyboard.press('Meta+s');
    await page.keyboard.press('Meta+s');
    await addText(page, 200, 600, 'Four');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0, { timeout: 10_000 });

    expect(wordsIn((await readDiskFile(page, 'Untitled Lesson.op'))!)).toEqual(['One', 'Two', 'Three', 'Four']);
    // Written twice since the disk was slowed: the save under way, and one more for all that was pressed meanwhile.
    expect(await begun()).toBe(2);
  });

  // A save that waited once closed the box as its turn came, mid-word, and what was typed next went to the page as shortcuts: a bare "c" clears the class ink.
  test('that waited its turn does not close a text box begun since Save was pressed: the words typed go into the box, and are not in that save', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    const begun = await slowDisk(page);

    await addText(page, 200, 300, 'Two');
    await page.keyboard.press('Meta+s');
    await expect.poll(begun).toBe(1);
    // A box is being typed in when Save is pressed again: its words so far are taken in then, and the box is closed then.
    await page.keyboard.press('t');
    await sheet(page).click({ position: { x: 200, y: 450 } });
    await page.keyboard.type('Thr');
    await page.keyboard.press('Meta+s');
    // Looked at once, and not waited for: the box is closed by the press, not by the save when its turn comes.
    expect(await page.locator('.op-text-editor').count()).toBe(0);
    // Another box is begun, and is still being typed in when the save that waited is made.
    await page.keyboard.press('t');
    await sheet(page).click({ position: { x: 200, y: 600 } });
    await page.keyboard.type('Clas');
    await expect.poll(begun, { timeout: 10_000 }).toBe(2);
    await expect.poll(() => wordsOnDisk(page, 'Untitled Lesson.op'), { timeout: 10_000 }).toEqual(['One', 'Two', 'Thr']);

    await expect(page.locator('.op-text-editor')).toHaveCount(1);
    await page.keyboard.type('sic');
    await page.keyboard.press('Escape');
    await expect(boxes(page)).toHaveText(['One', 'Two', 'Thr', 'Classic']);
    await expect(lessonState(page)).toHaveText('Edited');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0, { timeout: 10_000 });
    expect(await wordsOnDisk(page, 'Untitled Lesson.op')).toEqual(['One', 'Two', 'Thr', 'Classic']);
  });

  // A save is of the lesson, and to the place, that Save was pressed for. One that waited its turn once wrote whatever was in the window by then.
  test('that waited its turn is not made of a new lesson put in the window meanwhile: the first lesson’s file is not written over', async ({ page }) => {
    await addText(page, 200, 150, 'Alpha');
    await setDisk(page, { saveAs: 'A.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    const begun = await slowDisk(page);

    await addText(page, 200, 300, 'More of Alpha');
    await page.keyboard.press('Meta+s');
    await expect.poll(begun).toBe(1);
    // Pressed again while the first is being written, so that one more save waits its turn.
    await addText(page, 200, 450, 'Still more');
    await page.keyboard.press('Meta+s');
    page.once('dialog', (dialog) => void dialog.accept());
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 150, 'Brand new');
    await expect.poll(() => wordsOnDisk(page, 'A.op')).toEqual(['Alpha', 'More of Alpha']);
    // The save that waited was dropped when its turn came: no second write was asked for.
    expect(await writesAsked(page)).toBe(1);
    expect(await wordsOnDisk(page, 'A.op')).toEqual(['Alpha', 'More of Alpha']);
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    await expect(lessonState(page)).toHaveText('Edited');
    await expect(notice(page)).toHaveCount(0);
  });

  test('that waited its turn is not made of another lesson opened meanwhile, over the first lesson’s file', async ({ page }) => {
    await writeDiskFile(page, 'B.op', writeLessonFile({ lesson: { ...sampleLesson(), title: 'B' }, assets: new Map() }));
    await addText(page, 200, 150, 'Alpha');
    await setDisk(page, { saveAs: 'A.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    const before = (await readDiskFile(page, 'B.op'))!;
    const begun = await slowDisk(page);

    await addText(page, 200, 300, 'More of Alpha');
    await page.keyboard.press('Meta+s');
    await expect.poll(begun).toBe(1);
    await addText(page, 200, 450, 'Still more');
    await page.keyboard.press('Meta+s');
    page.once('dialog', (dialog) => void dialog.accept());
    await setDisk(page, { open: 'B.op' });
    await fileMenu(page, 'Open');
    await expect(lessonName(page)).toHaveText('B');
    await expect.poll(() => wordsOnDisk(page, 'A.op')).toEqual(['Alpha', 'More of Alpha']);
    expect(await writesAsked(page)).toBe(1);
    expect(await wordsOnDisk(page, 'A.op')).toEqual(['Alpha', 'More of Alpha']);
    expect(Buffer.from((await readDiskFile(page, 'B.op'))!).equals(Buffer.from(before))).toBe(true);
    await expect(lessonName(page)).toHaveText('B');
    await expect(lessonState(page)).toHaveCount(0);
  });

  test('that waited its turn does not take a lesson back to the file it was pressed for, once the teacher has saved the lesson somewhere else', async ({ page }) => {
    await addText(page, 200, 150, 'Alpha');
    await setDisk(page, { saveAs: 'A.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    const begun = await slowDisk(page);

    await addText(page, 200, 300, 'More of Alpha');
    await page.keyboard.press('Meta+s');
    await expect.poll(begun).toBe(1);
    await addText(page, 200, 450, 'Still more');
    await page.keyboard.press('Meta+s');
    await setDisk(page, { saveAs: 'B.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect(lessonName(page)).toHaveText('B', { timeout: 10_000 });
    await expect.poll(() => wordsOnDisk(page, 'B.op')).toEqual(['Alpha', 'More of Alpha', 'Still more']);
    // Whether the save to A.op that waited was made before the save to B.op was done, or dropped after it, the
    // lesson is kept in B.op, which has all of it, and is not taken back to A.op.
    await writesAsked(page);
    await expect(lessonName(page)).toHaveText('B');
    await expect(lessonState(page)).toHaveCount(0);
    expect(await wordsOnDisk(page, 'B.op')).toEqual(['Alpha', 'More of Alpha', 'Still more']);
    await addText(page, 200, 600, 'Last');
    await page.keyboard.press('Meta+s');
    await expect.poll(() => wordsOnDisk(page, 'B.op'), { timeout: 10_000 }).toEqual(['Alpha', 'More of Alpha', 'Still more', 'Last']);
    expect(await wordsOnDisk(page, 'A.op')).not.toContain('Last');
  });

  test('to the lesson’s own file, chosen again with Save As while a save to it is under way, waits for that save as Save would', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    const begun = await slowDisk(page);

    await addText(page, 200, 300, 'Two');
    await page.keyboard.press('Meta+s');
    await expect.poll(begun).toBe(1);
    await addText(page, 200, 450, 'Three');
    // Save As, with the same file chosen: the browser hands the app that file anew, and it is the same file.
    await setDisk(page, { saveAs: 'Untitled Lesson.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect(lessonState(page)).toHaveCount(0, { timeout: 10_000 });

    expect(await wordsOnDisk(page, 'Untitled Lesson.op')).toEqual(['One', 'Two', 'Three']);
    expect(await page.evaluate(() => (window as unknown as { __mostAtOnce: number }).__mostAtOnce)).toBe(1);
  });

  /**
   * Holds the next write to a file at the point where Chrome would swap the new file in, until the test lets it
   * go. Writes asked for after it are not held: so a write that ought to have waited for the held one, and did
   * not, is finished first, and the held one then lands on top of it. Letting it go waits first for the write
   * to have come to that point: let go before then, it would be held for ever.
   */
  async function holdNextWrite(page: Page): Promise<{ release: () => Promise<void>; finished: () => Promise<number> }> {
    await page.evaluate(() => {
      const createWritable = FileSystemFileHandle.prototype.createWritable;
      const held = { release: (): void => {}, holding: false, finished: 0 };
      (window as unknown as { __held: typeof held }).__held = held;
      let first = true;
      FileSystemFileHandle.prototype.createWritable = async function (...options) {
        const stream = await createWritable.apply(this, options);
        const close = stream.close.bind(stream);
        const isHeld = first;
        const hold = isHeld ? new Promise<void>((resolve) => (held.release = resolve)) : Promise.resolve();
        first = false;
        stream.close = async () => {
          if (isHeld) held.holding = true;
          await hold;
          await close();
          held.finished += 1;
        };
        return stream;
      };
    });
    type Held = { __held: { release: () => void; holding: boolean; finished: number } };
    return {
      release: async () => {
        await page.waitForFunction(() => (window as unknown as Held).__held.holding);
        await page.evaluate(() => (window as unknown as Held).__held.release());
      },
      finished: () => page.evaluate(() => (window as unknown as Held).__held.finished),
    };
  }

  // A write to a file on this Mac is given no time limit: one that was given up could still land. The teacher is not left in silence by it.
  test('that does not end is said to be taking long after ten seconds, while Save As to another file still works, and is said so no longer once it ends', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    await setDisk(page, { saveAs: 'X.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 300, 'Two');
    const held = await holdNextWrite(page);
    // The page's clock is the test's to move on from here, so the ten seconds are not sat through, and are exactly ten.
    await page.clock.install();
    await page.keyboard.press('Meta+s');
    // The write is under way, and held: the clock that will say it is taking long has been started.
    await page.waitForFunction(() => (window as unknown as { __held: { holding: boolean } }).__held.holding);
    await page.clock.fastForward(9_500);
    await expect(notice(page)).toHaveCount(0);
    await page.clock.fastForward(1_000);
    await expect(notice(page)).toContainText('“X.op” is taking a long time to save. Save As saves the lesson somewhere else meanwhile.');

    await setDisk(page, { saveAs: 'Y.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect(lessonName(page)).toHaveText('Y');
    await expect(lessonState(page)).toHaveCount(0);
    await expect(notice(page)).toContainText('“X.op” is taking a long time to save.');
    await held.release();
    await expect(notice(page)).toHaveCount(0);
    expect(await wordsOnDisk(page, 'X.op')).toEqual(['One', 'Two']);
    expect(await wordsOnDisk(page, 'Y.op')).toEqual(['One', 'Two']);
  });

  test('that is said to be taking long is said so again when a notice that took its place is dismissed, if it has still not ended; and dismissed itself, it is not said again', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    await setDisk(page, { saveAs: 'X.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 300, 'Two');
    const held = await holdNextWrite(page);
    await page.clock.install();
    await page.keyboard.press('Meta+s');
    await page.waitForFunction(() => (window as unknown as { __held: { holding: boolean } }).__held.holding);
    await page.clock.fastForward(10_500);
    await expect(notice(page)).toContainText('“X.op” is taking a long time to save.');

    // A Save As to another file, which the Mac refuses: that it failed is said in place of the other.
    await page.evaluate(() => {
      const createWritable = FileSystemFileHandle.prototype.createWritable;
      FileSystemFileHandle.prototype.createWritable = async function () {
        FileSystemFileHandle.prototype.createWritable = createWritable;
        throw new DOMException('The disk is full.', 'QuotaExceededError');
      };
    });
    await setDisk(page, { saveAs: 'Y.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect(notice(page)).toContainText('“Y.op” could not be saved.');
    const dismiss = page.getByRole('alert').getByRole('button', { name: 'Dismiss' });
    await dismiss.click();
    await expect(notice(page)).toContainText('“X.op” is taking a long time to save.');
    await dismiss.click();
    await expect(notice(page)).toHaveCount(0);
    await held.release();
    await expect(lessonState(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
    expect(await wordsOnDisk(page, 'X.op')).toEqual(['One', 'Two']);
  });

  // Turns were once kept for each handle the browser gave, and the browser gives a new one each time a file is chosen.
  for (const again of ['Save', 'Save As'] as const) {
    test(`to a new file, with ${again} pressed while it is still being written: ${again === 'Save' ? 'the lesson is on its way to that file, so nothing more is asked, and one more save follows into it' : 'the same file chosen again is the same file, and its save follows the one under way'}`, async ({ page }) => {
      await addText(page, 200, 150, 'One');
      await setDisk(page, { saveAs: 'X.op' });
      const held = await holdNextWrite(page);
      await page.keyboard.press('Meta+s');
      await expect.poll(async () => (await diskCalls(page)).length).toBe(1);
      await addText(page, 200, 300, 'Two');
      // The first save has not ended, so the lesson is kept nowhere yet. It is on its way to X.op all the same.
      await page.keyboard.press(again === 'Save' ? 'Meta+s' : 'Meta+Shift+s');
      // Long enough for a write that did not wait its turn to be finished.
      // Fixed wait (nothing): for a write that did not wait its turn to show itself. One begun later than this is passed over.
      await page.waitForTimeout(300);
      expect(await diskCalls(page)).toHaveLength(again === 'Save' ? 1 : 2);
      await held.release();
      await expect.poll(held.finished).toBe(2);

      expect(await wordsOnDisk(page, 'X.op')).toEqual(['One', 'Two']);
      await expect(lessonName(page)).toHaveText('X');
      await expect(lessonState(page)).toHaveCount(0);
    });
  }

  // Each of these once came out otherwise: found by a review, or by the random test of the rule of saving, which holds them all (tests/unit/saving).
  test('with Save As, back to the file a save is under way to and another waits for, after a Save As elsewhere: the lesson ends in the file the teacher last chose, with all of it', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    await setDisk(page, { saveAs: 'X.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 300, 'Two');
    const held = await holdNextWrite(page);
    await page.keyboard.press('Meta+s');
    await addText(page, 200, 450, 'Three');
    await page.keyboard.press('Meta+s');
    await setDisk(page, { saveAs: 'Y.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect(lessonName(page)).toHaveText('Y');
    await setDisk(page, { saveAs: 'X.op' });
    await page.keyboard.press('Meta+Shift+s');
    // Fixed wait (nothing): for a write that did not wait its turn to show itself. One begun later than this is passed over.
    await page.waitForTimeout(300);
    await held.release();

    await expect(lessonName(page)).toHaveText('X');
    await expect(lessonState(page)).toHaveCount(0);
    await expect.poll(() => wordsOnDisk(page, 'X.op')).toEqual(['One', 'Two', 'Three']);
    expect(await wordsOnDisk(page, 'Y.op')).toEqual(['One', 'Two', 'Three']);
    await expect(notice(page)).toHaveCount(0);
  });

  test('with Save As to one file, then another, then the first again, of a lesson kept nowhere: the lesson ends in the first, as the teacher last chose', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    const held = await holdNextWrite(page);
    for (const name of ['X.op', 'X.op', 'Y.op', 'X.op']) {
      await setDisk(page, { saveAs: name });
      await page.keyboard.press('Meta+Shift+s');
      await expect.poll(async () => (await diskCalls(page)).filter((call) => call.window === 'save').length).toBeGreaterThan(0);
      // Fixed wait (nothing): for a write that did not wait its turn to show itself. One begun later than this is passed over.
      await page.waitForTimeout(150);
    }
    await held.release();
    await expect(lessonName(page)).toHaveText('X');
    await expect(lessonState(page)).toHaveCount(0);
    expect(await wordsOnDisk(page, 'X.op')).toEqual(['One']);
    expect(await wordsOnDisk(page, 'Y.op')).toEqual(['One']);
  });

  test('with Save, that ends after a Save As to another file has worked, does not take the lesson back to the file it was in', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    await setDisk(page, { saveAs: 'B.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 300, 'Two');
    const held = await holdNextWrite(page);
    await page.keyboard.press('Meta+s');
    await setDisk(page, { saveAs: 'A.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect(lessonName(page)).toHaveText('A');
    await held.release();
    await expect.poll(held.finished).toBe(2);
    // Fixed wait (nothing): for a write that nobody asked for to show itself. One begun later than this is passed over.
    await page.waitForTimeout(200);

    await expect(lessonName(page)).toHaveText('A');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 450, 'Three');
    await page.keyboard.press('Meta+s');
    await expect.poll(() => wordsOnDisk(page, 'A.op')).toEqual(['One', 'Two', 'Three']);
    expect(await wordsOnDisk(page, 'B.op')).toEqual(['One', 'Two']);
  });

  test('with Save As, back to the file the lesson was in, chosen once a first Save As has worked, is made, and the lesson is kept there', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    await setDisk(page, { saveAs: 'B.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 300, 'Two');
    const held = await holdNextWrite(page);
    await setDisk(page, { saveAs: 'A.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect.poll(async () => (await diskCalls(page)).length).toBe(2);
    // Save As is pressed again while A.op is being written, and its Save window is still open when that write ends.
    await page.evaluate(() => {
      const show = (window as unknown as { showSaveFilePicker: (options?: object) => Promise<FileSystemFileHandle> }).showSaveFilePicker;
      const waits = { choose: (): void => {} };
      Object.assign(window, {
        __saveWindow: waits,
        showSaveFilePicker: async (options?: object) => {
          await new Promise<void>((resolve) => (waits.choose = resolve));
          return show(options);
        },
      });
    });
    await setDisk(page, { saveAs: 'B.op' });
    await page.keyboard.press('Meta+Shift+s');
    await held.release();
    await expect(lessonName(page)).toHaveText('A');
    await page.evaluate(() => (window as unknown as { __saveWindow: { choose: () => void } }).__saveWindow.choose());

    await expect(lessonName(page)).toHaveText('B');
    await expect(lessonState(page)).toHaveCount(0);
    expect(await wordsOnDisk(page, 'B.op')).toEqual(['One', 'Two']);
  });

  test('that the Mac refuses is said to have failed until a Save As pressed after it has worked, since the lesson is then kept as the notice advised', async ({ page }) => {
    await addText(page, 200, 150, 'First');
    await setDisk(page, { saveAs: 'A.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 400, 'Second');
    await page.evaluate(() => {
      const createWritable = FileSystemFileHandle.prototype.createWritable;
      FileSystemFileHandle.prototype.createWritable = async function () {
        FileSystemFileHandle.prototype.createWritable = createWritable;
        throw new DOMException('The disk is full.', 'QuotaExceededError');
      };
    });
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toContainText('“A.op” could not be saved. Use Save As to save a copy somewhere else.');
    await setDisk(page, { saveAs: 'B.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect(lessonName(page)).toHaveText('B');
    await expect(notice(page)).toHaveCount(0);
  });

  test('of a new lesson, to a file that the lesson before it is still being written to, is made after that write, so the file ends with the new lesson', async ({ page }) => {
    await addText(page, 200, 150, 'Alpha');
    await setDisk(page, { saveAs: 'A.op' });
    const held = await holdNextWrite(page);
    await page.keyboard.press('Meta+s');
    await expect.poll(async () => (await diskCalls(page)).length).toBe(1);
    page.once('dialog', (dialog) => void dialog.accept());
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 150, 'Brand new');
    await page.keyboard.press('Meta+s');
    await expect.poll(async () => (await diskCalls(page)).length).toBe(2);
    // Long enough for a write that did not wait its turn to be finished.
    // Fixed wait (nothing): for a write that did not wait its turn to show itself. One begun later than this is passed over.
    await page.waitForTimeout(300);
    await held.release();
    await expect.poll(held.finished).toBe(2);

    expect(await wordsOnDisk(page, 'A.op')).toEqual(['Brand new']);
    await expect(lessonName(page)).toHaveText('A');
    await expect(lessonState(page)).toHaveCount(0);
  });

  test('to the file a lesson was opened from, while the lesson that was there before is still being written to it, is made after that write', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    await setDisk(page, { saveAs: 'A.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 300, 'Two');
    const held = await holdNextWrite(page);
    await page.keyboard.press('Meta+s');

    // The file is opened again as it is on the disk, which is as it was before the save that is held.
    page.once('dialog', (dialog) => void dialog.accept());
    await setDisk(page, { open: 'A.op' });
    await fileMenu(page, 'Open');
    await expect(boxes(page)).toHaveText(['One']);
    await addText(page, 200, 450, 'Three');
    await page.keyboard.press('Meta+s');
    // Fixed wait (nothing): for a write that did not wait its turn to show itself. One begun later than this is passed over.
    await page.waitForTimeout(300);
    await held.release();
    await expect.poll(held.finished).toBe(2);

    expect(await wordsOnDisk(page, 'A.op')).toEqual(['One', 'Three']);
    await expect(lessonState(page)).toHaveCount(0);
  });

  test('to the file a lesson came back with as the window was reloaded, and of a new lesson to that file meanwhile, are made one after the other', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    await setDisk(page, { saveAs: 'A.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 300, 'Two');
    await waitForStoredCopy(page, 'Two');
    await page.reload();
    await expect(boxes(page)).toHaveText(['One', 'Two']);

    const held = await holdNextWrite(page);
    await page.keyboard.press('Meta+s');
    page.once('dialog', (dialog) => void dialog.accept());
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 150, 'Brand new');
    await setDisk(page, { saveAs: 'A.op' });
    await page.keyboard.press('Meta+s');
    await expect.poll(async () => (await diskCalls(page)).length).toBe(1);
    // Fixed wait (nothing): for a write that did not wait its turn to show itself. One begun later than this is passed over.
    await page.waitForTimeout(300);
    await held.release();
    await expect.poll(held.finished).toBe(2);

    expect(await wordsOnDisk(page, 'A.op')).toEqual(['Brand new']);
    await expect(lessonName(page)).toHaveText('A');
    await expect(lessonState(page)).toHaveCount(0);
  });

  test('to the file a lesson came back with as the window was reloaded, chosen again with Save As, and with Save while that is still being written, are made one after the other', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    await setDisk(page, { saveAs: 'A.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 300, 'Two');
    await waitForStoredCopy(page, 'Two');
    await page.reload();
    await expect(boxes(page)).toHaveText(['One', 'Two']);

    // The browser gave the lesson's file back by one handle, and gives it by another when it is chosen here.
    await setDisk(page, { saveAs: 'A.op' });
    const held = await holdNextWrite(page);
    await page.keyboard.press('Meta+Shift+s');
    await expect.poll(async () => (await diskCalls(page)).length).toBe(1);
    await addText(page, 200, 450, 'Three');
    await page.keyboard.press('Meta+s');
    // Long enough for a write that did not wait its turn to be finished.
    // Fixed wait (nothing): for a write that did not wait its turn to show itself. One begun later than this is passed over.
    await page.waitForTimeout(300);
    await held.release();
    await expect.poll(held.finished).toBe(2);

    expect(await wordsOnDisk(page, 'A.op')).toEqual(['One', 'Two', 'Three']);
    await expect(lessonState(page)).toHaveCount(0);
  });

  test('to one new file chosen twice in the same moment is to one file: the second is made after the first', async ({ page }) => {
    // A file the window knows already, so that telling whether the next is that one takes the browser a moment.
    await addText(page, 200, 150, 'One');
    await setDisk(page, { saveAs: 'A.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 300, 'Two');
    await slowDisk(page);
    await setDisk(page, { saveAs: 'X.op' });
    await page.evaluate(() => {
      // The browser is slow to say whether the first handle is of a file known already, and quick about the second.
      const isSameEntry = FileSystemFileHandle.prototype.isSameEntry;
      let first = true;
      FileSystemFileHandle.prototype.isSameEntry = async function (other) {
        const slowly = first;
        first = false;
        // Fixed wait (stand-in): a browser that is slow on purpose to say whether two handles are one file.
        if (slowly) await new Promise((soon) => setTimeout(soon, 200));
        return isSameEntry.call(this, other);
      };
      for (let press = 0; press < 2; press++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', code: 'KeyS', metaKey: true, shiftKey: true, bubbles: true }));
    });
    await expect.poll(async () => (await diskCalls(page)).length).toBe(3);
    await expect(lessonName(page)).toHaveText('X', { timeout: 10_000 });
    await expect(lessonState(page)).toHaveCount(0, { timeout: 10_000 });
    await writesAsked(page);

    expect(await page.evaluate(() => (window as unknown as { __mostAtOnce: number }).__mostAtOnce)).toBe(1);
    expect(await wordsOnDisk(page, 'X.op')).toEqual(['One', 'Two']);
  });

  for (const reopened of [false, true]) {
   test(`to the lesson’s file${reopened ? ', which the lesson was opened from after the window had saved to it,' : ''} that waited its turn is not made once the lesson has been saved to another file: the first file is left as the save under way wrote it`, async ({ page }) => {
    await addText(page, 200, 150, 'Alpha');
    await setDisk(page, { saveAs: 'A.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    if (reopened) {
      // The browser hands the app the file anew, and it is the file the window knows: where the lesson is kept is that one place.
      await setDisk(page, { open: 'A.op' });
      await fileMenu(page, 'Open');
      await expect.poll(async () => (await diskCalls(page)).length).toBe(2);
      await expect(boxes(page)).toHaveText(['Alpha']);
    }

    await addText(page, 200, 300, 'More of Alpha');
    const held = await holdNextWrite(page);
    await page.keyboard.press('Meta+s');
    await addText(page, 200, 450, 'Still more');
    // This one waits for the save that is held.
    await page.keyboard.press('Meta+s');
    await setDisk(page, { saveAs: 'B.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect(lessonName(page)).toHaveText('B');
    await expect(lessonState(page)).toHaveCount(0);
    await held.release();
    await expect.poll(held.finished).toBe(2);
    // Fixed wait (nothing): for a write that nobody asked for to show itself. One begun later than this is passed over.
    await page.waitForTimeout(300);

    // Two writes in all: the one that was held, and the one to B.op. The save to A.op that waited was dropped.
    expect(await held.finished()).toBe(2);
    expect(await wordsOnDisk(page, 'A.op')).toEqual(['Alpha', 'More of Alpha']);
    expect(await wordsOnDisk(page, 'B.op')).toEqual(['Alpha', 'More of Alpha', 'Still more']);
    await expect(lessonName(page)).toHaveText('B');
    await expect(lessonState(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
   });
  }

  // Chrome's Save window keeps the teacher from the lesson while it is open, so this cannot be done by hand. It is the rule all the same.
  test('with Save As is of the lesson that was in the window when it was chosen: a lesson put there while the Save window was open is not written to the file chosen', async ({ page }) => {
    await addText(page, 200, 150, 'One');
    await page.evaluate(() => {
      const show = (window as unknown as { showSaveFilePicker: (options?: object) => Promise<FileSystemFileHandle> }).showSaveFilePicker;
      const waits = { choose: (): void => {} };
      Object.assign(window, {
        __saveWindow: waits,
        showSaveFilePicker: async (options?: object) => {
          await new Promise<void>((resolve) => (waits.choose = resolve));
          return show(options);
        },
      });
    });
    await setDisk(page, { saveAs: 'Chosen.op' });
    await page.keyboard.press('Meta+Shift+s');
    page.once('dialog', (dialog) => void dialog.accept());
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 150, 'Brand new');
    await page.evaluate(() => (window as unknown as { __saveWindow: { choose: () => void } }).__saveWindow.choose());
    await expect.poll(async () => (await diskCalls(page)).length).toBe(1);
    // Fixed wait (nothing): for a write that did not wait its turn to show itself. One begun later than this is passed over.
    await page.waitForTimeout(300);

    // The file was chosen for a lesson that is gone: nothing is written to it, and the new lesson is not called by its name.
    expect((await readDiskFile(page, 'Chosen.op'))?.byteLength ?? 0).toBe(0);
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    await expect(lessonState(page)).toHaveText('Edited');
    await expect(notice(page)).toHaveCount(0);
  });

  test('does nothing to another lesson that is in the window by the time it finishes: the new lesson is not called by the file’s name, nor saved over it', async ({ page }) => {
    const begun = await slowDisk(page);
    await addText(page, 200, 150, 'First lesson');
    await setDisk(page, { saveAs: 'First.op' });
    await page.keyboard.press('Meta+s');
    await expect.poll(begun).toBe(1);

    // A new lesson, while the first is still being written. It is asked about, since the first is not yet saved.
    page.once('dialog', (dialog) => void dialog.accept());
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 150, 'Second lesson');
    await expect.poll(() => wordsOnDisk(page, 'First.op')).toEqual(['First lesson']);

    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    await expect(lessonState(page)).toHaveText('Edited');
    // Save asks where to put it: it has no file.
    await setDisk(page, { saveAs: 'Second.op' });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => wordsOnDisk(page, 'Second.op')).toEqual(['Second lesson']);
    expect(wordsIn((await readDiskFile(page, 'First.op'))!)).toEqual(['First lesson']);
    expect((await diskCalls(page)).filter((call) => call.window === 'save')).toHaveLength(2);
  });
});

test.describe('opening', () => {
  test('a lesson that is saved and opened again is identical', async ({ page }) => {
    await buildLesson(page);
    const before = await describeLesson(page);
    await setDisk(page, { saveAs: 'Energy.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);

    await fileMenu(page, 'New Lesson');
    await expect(counter(page)).toHaveText('1 / 1');
    await expect(lessonName(page)).toHaveText('Untitled Lesson');

    await setDisk(page, { open: 'Energy.op' });
    await page.keyboard.press('Meta+o');
    await expect(lessonName(page)).toHaveText('Energy');
    await expect(counter(page)).toHaveText('1 / 3');
    await expect(page.locator('canvas.op-background')).toBeVisible();

    expect(await describeLesson(page)).toEqual(before);
    await expect(lessonState(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
  });

  test('the version 1 fixture opens, with its text over its PDF page', async ({ page }) => {
    const fixture = fileURLToPath(new URL('../fixtures/v1/energy-transfer.op', import.meta.url));
    await writeDiskFile(page, 'energy-transfer.op', new Uint8Array(readFileSync(fixture)));
    await setDisk(page, { open: 'energy-transfer.op' });
    await fileMenu(page, 'Open');

    await expect(lessonName(page)).toHaveText('energy-transfer');
    await expect(counter(page)).toHaveText('1 / 1');
    await expect(page.locator('canvas.op-background')).toBeVisible();
    await expect(boxes(page)).toHaveText('Kinetic energy');
    // The box starts hidden in this lesson, so while preparing it shows faintly.
    await expect(boxes(page)).toContainClass('starts-hidden');
    await expect(lessonState(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
  });

  test('a file that is not a lesson is refused, and the open lesson is left alone', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    await page.keyboard.press('Meta+s');
    await writeDiskFile(page, 'notes.op', strToU8('These are my notes, not a lesson.'));
    await setDisk(page, { open: 'notes.op' });
    await fileMenu(page, 'Open');

    await expect(notice(page)).toContainText('This file is not an OpenPresent lesson');
    await expect(boxes(page)).toHaveText('Kinetic energy');
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
  });

  test('closing the Open window without choosing changes nothing', async ({ page }) => {
    await setDisk(page, { cancel: true });
    await fileMenu(page, 'Open');

    await expect.poll(() => diskCalls(page)).toEqual([{ window: 'open' }]);
    await expect(notice(page)).toHaveCount(0);
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
  });

  test('a lesson from a newer version opens read-only and cannot be changed or saved', async ({ page }) => {
    const newer = { ...sampleLesson(), formatVersion: 99 };
    newer.pages[0]!.background = null;
    await writeDiskFile(page, 'future.op', zipSync({ 'lesson.json': strToU8(JSON.stringify(newer)) }));
    await setDisk(page, { open: 'future.op' });
    await fileMenu(page, 'Open');

    await expect(notice(page)).toContainText('newer version of OpenPresent');
    await expect(notice(page)).toContainText('read-only');
    await expect(lessonState(page)).toHaveText('Read-only');
    await expect(boxes(page)).toHaveText('Kinetic energy');
    await notice(page).getByRole('button', { name: 'Dismiss' }).click();

    await page.getByRole('button', { name: 'New portrait page' }).click();
    await expect(counter(page)).toHaveText('1 / 1');
    await expect(notice(page)).toContainText('read-only');
    await notice(page).getByRole('button', { name: 'Dismiss' }).click();

    const original = await readDiskFile(page, 'future.op');
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toContainText('cannot save it');
    expect(await readDiskFile(page, 'future.op')).toEqual(original);
    expect(await diskCalls(page)).toEqual([{ window: 'open' }]);
  });
});

test.describe('unsaved changes', () => {
  test('the lesson is marked Edited from a change until it is saved', async ({ page }) => {
    await expect(lessonState(page)).toHaveCount(0);
    await expect(page).toHaveTitle('Untitled Lesson — OpenPresent');

    await addText(page, 200, 150, 'Kinetic energy');
    await expect(lessonState(page)).toHaveText('Edited');
    await expect(page).toHaveTitle('Untitled Lesson — Edited — OpenPresent');

    await setDisk(page, { saveAs: 'Energy.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await expect(page).toHaveTitle('Energy — OpenPresent');

    await addText(page, 200, 300, 'Potential energy');
    await expect(lessonState(page)).toHaveText('Edited');
    await page.keyboard.press('Meta+z');
    await expect(lessonState(page)).toHaveCount(0);
  });

  test('the word Edited has its room kept, so that nothing beside it moves as it comes and goes', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    await setDisk(page, { saveAs: 'Energy.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    const undo = page.getByRole('button', { name: 'Undo' });
    const place = (await undo.boundingBox())!;

    // A number typed and not yet entered changes the lesson as the mouse goes down on Undo. Undo must still be under the mouse when it comes up.
    await selectRows(page, 'Kinetic energy');
    await page.getByRole('region', { name: 'Arrange' }).getByLabel('X', { exact: true }).fill('300');
    await page.mouse.move(place.x + place.width / 2, place.y + place.height / 2);
    await page.mouse.down();
    await expect(lessonState(page)).toHaveText('Edited');
    expect(await undo.boundingBox()).toEqual(place);
    await page.mouse.up();
    await expect(lessonState(page)).toHaveCount(0);
    expect(await undo.boundingBox()).toEqual(place);
  });

  test('a lesson just made from a PDF counts as unsaved', async ({ page }) => {
    await importPdf(page, 'Energy Transfer.pdf', PDF);
    await expect(counter(page)).toHaveText('1 / 3');
    await expect(lessonState(page)).toHaveText('Edited');
  });

  test('opening another lesson asks first, and keeps the changes if the answer is no', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    const questions: string[] = [];
    page.once('dialog', (dialog) => {
      questions.push(dialog.message());
      void dialog.dismiss();
    });

    await fileMenu(page, 'Open');

    await expect.poll(() => questions).toHaveLength(1);
    expect(questions[0]).toContain('“Untitled Lesson” has changes that are not saved.');
    await expect(boxes(page)).toHaveText('Kinetic energy');
    expect(await diskCalls(page)).toEqual([]);
  });

  test('New Lesson discards the changes if the answer is yes, and does not ask about a saved lesson', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    page.once('dialog', (dialog) => void dialog.accept());
    await fileMenu(page, 'New Lesson');
    await expect(boxes(page)).toHaveCount(0);
    await expect(lessonState(page)).toHaveCount(0);

    await addText(page, 200, 150, 'Second lesson');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    let asked = false;
    page.once('dialog', (dialog) => {
      asked = true;
      void dialog.dismiss();
    });
    await fileMenu(page, 'New Lesson');
    await expect(boxes(page)).toHaveCount(0);
    expect(asked).toBe(false);
  });

  test('New from PDF asks before the file picker opens', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    let pickerOpened = false;
    page.on('filechooser', () => (pickerOpened = true));
    page.once('dialog', (dialog) => void dialog.dismiss());

    await fileMenu(page, 'New from PDF');

    await expect(boxes(page)).toHaveText('Kinetic energy');
    expect(pickerOpened).toBe(false);
  });
});

test.describe('autosave', () => {
  test('a reload brings back unsaved work, on the page that was in view', async ({ page }) => {
    await page.getByRole('button', { name: 'New landscape page' }).click();
    await addText(page, 200, 150, 'Not saved yet');
    await waitForStoredCopy(page, 'Not saved yet');
    const before = await describePage(page);

    await page.reload();

    await expect(counter(page)).toHaveText('2 / 2');
    await expect(boxes(page)).toHaveText('Not saved yet');
    expect(await describePage(page)).toEqual(before);
    await expect(lessonState(page)).toHaveText('Edited');
  });

  test('a reload brings back a lesson made from a PDF, PDF and all', async ({ page }) => {
    await buildLesson(page);
    const before = await describeLesson(page);
    await waitForStoredCopy(page, 'Potential energy');

    await page.reload();

    await expect(counter(page)).toHaveText('1 / 3');
    await expect(page.locator('canvas.op-background')).toBeVisible();
    expect(await describeLesson(page)).toEqual(before);
    await expect(lessonName(page)).toHaveText('Energy Transfer');
  });

  test('after a reload, Save still goes to the lesson’s own file without asking', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    await setDisk(page, { saveAs: 'Energy.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 300, 'After saving');
    await waitForStoredCopy(page, 'After saving');

    await page.reload();

    await expect(lessonName(page)).toHaveText('Energy');
    await expect(lessonState(page)).toHaveText('Edited');
    await expect(boxes(page)).toHaveCount(2);
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);

    expect(await diskCalls(page)).toEqual([]);
    expect(readLessonFile((await readDiskFile(page, 'Energy.op'))!).lesson.pages[0]!.objects).toHaveLength(2);
  });

  test('a saved lesson comes back after a reload with nothing marked as changed', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    await setDisk(page, { saveAs: 'Energy.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await expect.poll(async () => (await storedCopies(page)).map((copy) => copy.dirty)).toEqual([false]);

    await page.reload();

    await expect(lessonName(page)).toHaveText('Energy');
    await expect(boxes(page)).toHaveText('Kinetic energy');
    await expect(lessonState(page)).toHaveCount(0);
  });

  test('a blank lesson nobody has touched is not stored', async ({ page }) => {
    // Fixed wait (nothing): past the app’s own wait before it stores a lesson, in real time. A copy stored later than this is passed over.
    await page.waitForTimeout(1500);
    expect(await storedCopies(page)).toEqual([]);
  });

  test('undoing everything in a new lesson clears its stored copy', async ({ page }) => {
    await addText(page, 200, 150, 'Kinetic energy');
    await waitForStoredCopy(page, 'Kinetic energy');
    await page.keyboard.press('Meta+z');
    await expect.poll(() => storedCopies(page)).toEqual([]);
  });

  test('a second window starts blank, and a later one picks up where a closed window left off', async ({ page, context }) => {
    await addText(page, 200, 150, 'First window');
    await waitForStoredCopy(page, 'First window');

    // While the first window is open, its lesson is its own.
    const second = await context.newPage();
    await fakeDisk(second);
    await second.goto('./');
    await expect(sheet(second)).toBeVisible();
    // Fixed wait (nothing): for the second window to take the first one’s lesson, had it been going to. Taken later than this, it is passed over.
    await second.waitForTimeout(500);
    await expect(boxes(second)).toHaveCount(0);
    await expect(lessonName(second)).toHaveText('Untitled Lesson');

    // The first window is still intact, even after a reload of its own.
    await page.reload();
    await expect(boxes(page)).toHaveText('First window');

    // Once it is closed, the next new window brings its lesson back.
    await page.close();
    const third = await context.newPage();
    await fakeDisk(third);
    await third.goto('./');
    await expect(boxes(third)).toHaveText('First window');
    await expect(lessonState(third)).toHaveText('Edited');
    await expect(boxes(second)).toHaveCount(0);
  });

  test('a copy stored before the class layer comes back upgraded, with its class ink, and is stored again as version 2', async ({ page, context }) => {
    await addText(page, 200, 150, 'Stored by version 1');
    await waitForStoredCopy(page, 'Stored by version 1');
    // A second window stays open, so that the first one's copy can be changed once it is closed.
    const second = await context.newPage();
    await fakeDisk(second);
    await second.goto('./');
    await expect(sheet(second)).toBeVisible();
    await page.close();

    // The first window's copy, as version 1 stored it: class ink in a list of its own on the page.
    await second.evaluate(
      () =>
        new Promise<void>((done) => {
          indexedDB.open('openpresent').onsuccess = (event) => {
            const database = (event.target as IDBOpenDBRequest).result;
            const slots = database.transaction('slots', 'readwrite').objectStore('slots');
            slots.openCursor().onsuccess = (opened) => {
              const cursor = (opened.target as IDBRequest<IDBCursorWithValue | null>).result;
              if (!cursor) return done();
              const slot = cursor.value as { lessonJson: string };
              if (slot.lessonJson.includes('Stored by version 1')) {
                const lesson = JSON.parse(slot.lessonJson);
                lesson.formatVersion = 1;
                lesson.pages[0].classInk = [{ id: 'k1', color: '#c0392b', width: 3, points: [[100, 300, 0.5], [300, 320, 0.5]] }];
                cursor.update({ ...slot, lessonJson: JSON.stringify(lesson) });
              }
              cursor.continue();
            };
          };
        }),
    );

    const third = await context.newPage();
    await fakeDisk(third);
    await third.goto('./');
    await expect(boxes(third)).toHaveText('Stored by version 1');
    await expect(third.locator('.op-class-ink path')).toHaveCount(1);
    await expect(notice(third)).toHaveCount(0);
    await expect
      .poll(async () => {
        const copy = (await storedCopies(third)).find((each) => each.lessonJson.includes('Stored by version 1'));
        return copy && JSON.parse(copy.lessonJson).pages[0].objects.map((object: { id: string; layer: string }) => `${object.id} ${object.layer}`);
      })
      .toEqual(['o1 middle', 'k1 class']);
  });
});

test.describe('a lesson holding a kind of object from a newer version', () => {
  /** The sample lesson with one object on its page that this version does not know and cannot draw. */
  async function openWithAStar(page: Page): Promise<void> {
    const lesson = sampleLesson();
    lesson.pages[0]!.objects.push({ id: 'o99', type: 'star', layer: 'middle', z: 50, points: 5 } as never);
    lesson.pages[0]!.background = null;
    await openLessonFile(page, 'Stars', writeLessonFile({ lesson, assets: new Map() }));
  }

  test('says so when it opens, since nothing is drawn for that object', async ({ page }) => {
    await openWithAStar(page);
    await expect(notice(page)).toContainText(
      'This lesson holds 1 object of a kind this version of OpenPresent cannot show (star). It is kept, and saved with the lesson.',
    );
    // It is not a change, and the lesson can be worked on as usual.
    await expect(lessonState(page)).toHaveCount(0);
    await notice(page).getByRole('button', { name: 'Dismiss' }).click();
    await expect(notice(page)).toHaveCount(0);
  });

  test('keeps that object when everything is selected and deleted', async ({ page }) => {
    await openWithAStar(page);
    const drawn = page.locator('.op-surface [data-object-id]');
    await expect(drawn).not.toHaveCount(0);

    await page.keyboard.press('Meta+a');
    await page.keyboard.press('Backspace');
    await expect(drawn).toHaveCount(0);

    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    const saved = readLessonFile((await readDiskFile(page, 'Stars.op'))!).lesson.pages[0]!.objects;
    // Everything that could be seen and picked up is gone. What could not be seen is still there, untouched.
    // So is the class ink, which is never picked up a stroke at a time.
    expect(saved.map((object) => object.id)).toEqual(['k1', 'o99']);
    expect(saved[1]).toEqual({ id: 'o99', type: 'star', layer: 'middle', z: 50, points: 5 });
  });

  test('still lets that object be deleted on purpose, from its row in the layers panel', async ({ page }) => {
    await openWithAStar(page);
    await selectRows(page, 'Star');
    await page.keyboard.press('Backspace');

    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    const saved = readLessonFile((await readDiskFile(page, 'Stars.op'))!).lesson.pages[0]!.objects;
    expect(saved.map((object) => object.id)).not.toContain('o99');
    expect(saved.length).toBeGreaterThan(0);
  });
});
