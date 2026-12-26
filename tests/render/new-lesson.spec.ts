import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { diskCalls, fakeDisk, readDiskFile, setDisk, storedCopies } from './helpers/disk';
import { addText, boxes, lessonName, lessonState, sheet } from './helpers/page';

/**
 * The app's address with `?new`, as a bookmark has it: a new lesson, and the last one kept. What is held here
 * is what the browser's own storage makes of it, so the windows are real ones and are closed and reloaded.
 */

/** A window of the app at an address, once it shows a page. */
async function open(context: BrowserContext, address: string): Promise<Page> {
  const page = await context.newPage();
  await fakeDisk(page);
  await page.goto(address);
  await expect(sheet(page)).toBeVisible();
  return page;
}

/** Waits until the browser holds a copy of a lesson with these words, and of no lesson with those. */
async function stored(page: Page, words: string, not?: string): Promise<void> {
  await expect
    .poll(async () => {
      const copies = (await storedCopies(page)).map((copy) => copy.lessonJson);
      return [copies.some((json) => json.includes(words)), not !== undefined && copies.some((json) => json.includes(not))];
    })
    .toEqual([true, false]);
}

/** A window that had a lesson with these words, changed and not saved, and is closed. */
async function leftByAWindow(context: BrowserContext, words: string): Promise<void> {
  const page = await open(context, './');
  await addText(page, 200, 150, words);
  await stored(page, words);
  await page.close();
}

/** Answers every question the page asks, and writes them down. */
function answering(page: Page, ok: boolean): string[] {
  const asked: string[] = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.message());
    void (ok ? dialog.accept() : dialog.dismiss());
  });
  return asked;
}

/** That the window has a blank lesson no one has touched, that is kept nowhere, with nothing in the address that asks for another. */
async function expectNewLesson(page: Page): Promise<void> {
  await expect.poll(() => new URL(page.url()).search).toBe('');
  await expect(lessonName(page)).toHaveText('Untitled Lesson');
  await expect(boxes(page)).toHaveCount(0);
  await expect(lessonState(page)).toHaveCount(0);
}

test.describe('the address with ?new, in a tab opened for it', () => {
  test('begins a blank lesson without asking, and the first Save asks for its name and where', async ({ context }) => {
    const page = await context.newPage();
    const asked = answering(page, false);
    await fakeDisk(page);
    await page.goto('./?new');
    await expectNewLesson(page);

    await addText(page, 200, 150, 'Photosynthesis');
    await setDisk(page, { saveAs: 'Photosynthesis.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonName(page)).toHaveText('Photosynthesis');
    expect(await diskCalls(page)).toEqual([{ window: 'save', suggestedName: 'Untitled Lesson.op' }]);
    expect(await readDiskFile(page, 'Photosynthesis.op')).not.toBeNull();
    expect(asked).toEqual([]);
  });

  test('leaves the last lesson for the plain address, in another tab or in this one loaded again, while nothing is done in the new one', async ({ context }) => {
    await leftByAWindow(context, 'The last lesson');
    const page = await open(context, './?new');
    await expectNewLesson(page);

    await page.reload();
    await expect(boxes(page)).toHaveText('The last lesson');
    await expect(lessonState(page)).toHaveText('Edited');
  });

  test('closed with nothing done, leaves the last lesson to the plain address', async ({ context }) => {
    await leftByAWindow(context, 'The last lesson');
    const page = await open(context, './?new');
    await expectNewLesson(page);
    const plain = await open(context, './');
    await expect(boxes(plain)).toHaveText('The last lesson');
    await page.close();
    await plain.reload();
    await expect(boxes(plain)).toHaveText('The last lesson');
  });

  test('once something is done in the new lesson, a reload brings that back, and the last lesson is still there for another tab', async ({ context }) => {
    await leftByAWindow(context, 'The last lesson');
    const page = await open(context, './?new');
    await addText(page, 200, 150, 'The new lesson');
    await stored(page, 'The new lesson');

    await page.reload();
    await expect(boxes(page)).toHaveText('The new lesson');
    const plain = await open(context, './');
    await expect(boxes(plain)).toHaveText('The last lesson');
  });

  test('used twice over, with nothing done in either new lesson, still leaves the last lesson', async ({ context }) => {
    await leftByAWindow(context, 'The last lesson');
    for (let time = 0; time < 2; time++) {
      const page = await open(context, './?new');
      await expectNewLesson(page);
      await page.close();
    }
    const plain = await open(context, './');
    await expect(boxes(plain)).toHaveText('The last lesson');
  });
});

test.describe('the address with ?new, in a tab that has a lesson', () => {
  test('with changes that are not saved, asks what New Lesson asks, and with Cancel leaves the lesson as it is, and asks no more when loaded again', async ({ context }) => {
    const page = await open(context, './');
    await addText(page, 200, 150, 'Not saved');
    await stored(page, 'Not saved');
    const asked = answering(page, false);
    await page.goto('./?new');
    await expect(boxes(page)).toHaveText('Not saved');
    await expect.poll(() => new URL(page.url()).search).toBe('');
    await expect(lessonState(page)).toHaveText('Edited');
    expect(asked).toHaveLength(1);

    await page.reload();
    await expect(boxes(page)).toHaveText('Not saved');
    expect(asked).toHaveLength(1);
    // It is the question File > New Lesson asks.
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: 'New Lesson' }).click();
    await expect.poll(() => asked).toHaveLength(2);
    expect(asked[1]).toBe(asked[0]);
  });

  test('with OK begins the new lesson, and the one that was here comes back when the page is loaded again, until the new one has something to keep', async ({ context }) => {
    const page = await open(context, './');
    await addText(page, 200, 150, 'Not saved');
    await stored(page, 'Not saved');
    const asked = answering(page, true);
    await page.goto('./?new');
    await expectNewLesson(page);
    expect(asked).toHaveLength(1);

    await page.reload();
    await expect(boxes(page)).toHaveText('Not saved');
    await expect(lessonState(page)).toHaveText('Edited');

    await page.goto('./?new');
    await expectNewLesson(page);
    await addText(page, 200, 150, 'The new lesson');
    await stored(page, 'The new lesson', 'Not saved');
    await page.reload();
    await expect(boxes(page)).toHaveText('The new lesson');
  });

  test('keeps the copy of the lesson that was here for as long as nothing is done in the new one, however long that is, and gives up that copy alone once something is', async ({ context }) => {
    await leftByAWindow(context, 'Of another window');
    const page = await open(context, './?new');
    await addText(page, 200, 150, 'Of this tab');
    await stored(page, 'Of this tab');
    answering(page, true);
    await page.goto('./?new');
    await expectNewLesson(page);
    const copies = async (): Promise<string[]> => (await storedCopies(page)).flatMap((copy) => ['Of another window', 'Of this tab', 'The new lesson'].filter((words) => copy.lessonJson.includes(words))).sort();
    // Fixed wait (nothing): for the app to have stored the new lesson, or for one with nothing in it cleared what it had stored, had that been going to take the last lesson with it. It does so 0.8 seconds after the lesson is begun. One that did so later than this is passed over.
    await page.waitForTimeout(1500);
    expect(await copies()).toEqual(['Of another window', 'Of this tab']);

    await addText(page, 200, 150, 'The new lesson');
    await expect.poll(copies).toEqual(['Of another window', 'The new lesson']);
  });

  test('that is saved in a file asks nothing, and the lesson comes back with its file when the tab is closed and the plain address opened', async ({ context }) => {
    const page = await open(context, './');
    await addText(page, 200, 150, 'Saved words');
    await setDisk(page, { saveAs: 'Energy.op' });
    await page.keyboard.press('Meta+s');
    await expect(lessonName(page)).toHaveText('Energy');
    await stored(page, 'Saved words');
    const asked = answering(page, false);
    await page.goto('./?new');
    await expectNewLesson(page);
    expect(asked).toEqual([]);

    await page.close();
    const plain = await open(context, './');
    await expect(lessonName(plain)).toHaveText('Energy');
    await expect(boxes(plain)).toHaveText('Saved words');
  });

  test('Back from the new lesson, to the page it was opened from, asks for no other', async ({ context }) => {
    const page = await open(context, './');
    await page.goto('./?new');
    await expectNewLesson(page);
    await addText(page, 200, 150, 'The new lesson');
    await stored(page, 'The new lesson');
    const asked = answering(page, false);
    await page.goBack();
    await expect(boxes(page)).toHaveText('The new lesson');
    await page.goForward();
    await expect(boxes(page)).toHaveText('The new lesson');
    expect(asked).toEqual([]);
  });
});
