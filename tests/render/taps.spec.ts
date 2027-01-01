import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readLessonFile, writeLessonFile } from '../../src/format';
import { tapsLessonFile } from '../helpers/taps';
import { fakeDisk, readDiskFile } from './helpers/disk';
import { clipboardKey, counter, element, layers, openLessonFile, prep, selectedIds, tapChoice, teach, undoButton, whenTapped, wordsOf } from './helpers/page';

/**
 * An object that goes to a page or opens a web link when it is tapped while
 * teaching, on the taps lesson (`tests/helpers/taps.ts`): a menu on page 1
 * and the ways back on page 2. What a tap does is the model's rule, which
 * the unit tests hold. Here are the pointer, the panel and the real tab.
 */

const action = (page: Page): Locator => page.getByRole('region', { name: 'Action' });
const notice = (page: Page): Locator => page.getByRole('alert');
/** The row of an object in the layers panel, by its id. */
const row = (page: Page, id: string): Locator => layers(page).locator(`.row[data-row-id="${id}"]`);
const select = (page: Page, id: string): Promise<void> => row(page, id).locator('.pick').click();
/** The small sign a row carries for an object that does something when tapped. */
const sign = (page: Page, id: string, name: 'Has a tap action' | 'Goes to a page' | 'Opens a web link'): Locator => row(page, id).getByRole('img', { name });
const address = (page: Page): Locator => action(page).getByLabel('Web address');
const goTo = (page: Page): Locator => action(page).getByLabel('Go to', { exact: true });

/** Stands in for the web: every page of the sites the lesson links to is a page that says where it is. Nothing leaves this Mac. */
async function fakeWeb(page: Page): Promise<void> {
  await page.context().route(/^https?:\/\/example\.(com|org)\//, (route) => route.fulfill({ contentType: 'text/html', body: '<title>Elsewhere</title><p>A web page</p>' }));
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await fakeWeb(page);
  await page.goto('./');
  await openLessonFile(page, 'Taps', writeLessonFile(await tapsLessonFile()));
});

test.describe('a tap that goes to a page, while teaching', () => {
  test.beforeEach(async ({ page }) => {
    await teach(page);
  });

  test('goes to the chosen page, and Back returns to where the teacher was', async ({ page }) => {
    await element(page, 'o4').click();
    await expect(counter(page)).toHaveText('2 / 2');
    await element(page, 'o12').click();
    await expect(counter(page)).toHaveText('1 / 2');
    // Nothing in the lesson changed: a jump is not something to undo.
    await prep(page);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('goes to the next page, the previous, the first and the last', async ({ page }) => {
    await element(page, 'o5').click();
    await expect(counter(page)).toHaveText('2 / 2');
    await element(page, 'o13').click();
    await expect(counter(page)).toHaveText('1 / 2');
    await element(page, 'o6').click();
    await expect(counter(page)).toHaveText('2 / 2');
    await element(page, 'o14').click();
    await expect(counter(page)).toHaveText('1 / 2');
  });

  test('Back goes to the page the jump was made from, whatever the arrow keys did since, and nowhere before any jump', async ({ page }) => {
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    await element(page, 'o12').click();
    await expect(counter(page)).toHaveText('2 / 2');

    await page.keyboard.press('ArrowLeft');
    await element(page, 'o5').click();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    await element(page, 'o12').click();
    await expect(counter(page)).toHaveText('1 / 2');
  });

  test('the pointer is a hand over what does something, and nothing else marks it', async ({ page }) => {
    for (const id of ['o2', 'o4', 'o7']) await expect(element(page, id)).toContainClass('has-action');
    await expect(element(page, 'o4').locator('.op-shape-outline')).toHaveCSS('cursor', 'pointer');
    await expect(element(page, 'o7').locator('.op-polygon-outline')).toHaveCSS('cursor', 'pointer');
    await expect(element(page, 'o8')).toHaveCSS('cursor', 'pointer');
    await expect(element(page, 'o1')).not.toHaveCSS('cursor', 'pointer');
  });

  test('a press that is dragged away moves the object, and goes nowhere', async ({ page }) => {
    const box = (await element(page, 'o5').boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 80, box.y + 70, { steps: 5 });
    await page.mouse.up();
    await expect(counter(page)).toHaveText('1 / 2');
    expect((await element(page, 'o5').boundingBox())!.x).toBeGreaterThan(box.x + 30);
  });

  test('a jump with nowhere to go does nothing: a page that is gone, and the first page from the first', async ({ page }) => {
    await element(page, 'o10').click();
    await element(page, 'o9').click();
    await expect(counter(page)).toHaveText('1 / 2');
    await expect(notice(page)).toHaveCount(0);
  });

  test('what holds a list to show and hide and a jump as well shows and hides, and goes nowhere', async ({ page }) => {
    await expect(element(page, 'o3')).toBeHidden();
    await element(page, 'o11').click();
    await expect(element(page, 'o3')).toBeVisible();
    await expect(counter(page)).toHaveText('1 / 2');
  });

  test('only the Select tool taps: the pen draws over it instead', async ({ page }) => {
    await page.keyboard.press('b');
    await element(page, 'o4').click();
    await expect(counter(page)).toHaveText('1 / 2');
  });
});

test.describe('a reset for the next class', () => {
  const resetInTheStrip = (page: Page): Locator => page.locator('.strip').getByRole('button', { name: 'Reset page for the next class', exact: true });
  /** Chooses Reset Lesson in the File menu, and gives back what it asked. */
  async function resetLesson(page: Page): Promise<string> {
    let question = '';
    page.once('dialog', (dialog) => {
      question = dialog.message();
      void dialog.accept();
    });
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menu', { name: 'File' }).getByRole('menuitem', { name: 'Reset Lesson for the Next Class…', exact: true }).click();
    return question;
  }

  test.beforeEach(async ({ page }) => {
    await teach(page);
    await expect(resetInTheStrip(page)).toBeDisabled();
    await element(page, 'o2').click();
    await expect(element(page, 'o3')).toBeVisible();
  });

  test('Reset Page hides again what a tap showed, with nothing to undo and the lesson not Edited', async ({ page }) => {
    await resetInTheStrip(page).click();
    await expect(element(page, 'o3')).toBeHidden();
    await expect(resetInTheStrip(page)).toBeDisabled();
    await expect(page.locator('header .state')).toHaveCount(0);
    await prep(page);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('Reset Lesson says what it does, and does it to a page that is not in view, and Back then goes nowhere', async ({ page }) => {
    await element(page, 'o4').click();
    await expect(counter(page)).toHaveText('2 / 2');
    expect(await resetLesson(page)).toBe(
      'Reset every page of “Taps” for the next class?\n\nEverything drawn in class is removed, everything moved in class goes back where it was prepared, and everything a tap showed or hid is as it starts.',
    );
    await element(page, 'o12').click();
    await expect(counter(page)).toHaveText('2 / 2');
    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 2');
    await expect(element(page, 'o3')).toBeHidden();
    await expect(page.locator('header .state')).toHaveCount(0);
  });

  test('puts the revealer’s cover back over the whole page', async ({ page }) => {
    await page.getByRole('button', { name: 'Revealer' }).click();
    const cover = page.locator('.op-cover');
    const edge = (): Promise<number> => cover.evaluate((it: HTMLElement) => parseFloat(it.style.top));
    const box = (await page.locator('.op-page').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    expect(await edge()).toBeGreaterThan(100);
    await resetInTheStrip(page).click();
    expect(await edge()).toBe(0);
  });
});

test.describe('a tap that opens a web link', () => {
  test('opens the address in a new tab, which has no hold on the app and is not told where it came from', async ({ page }) => {
    await teach(page);
    const [tab] = await Promise.all([page.context().waitForEvent('page'), element(page, 'o7').click()]);
    await tab.waitForURL('https://example.com/');
    await expect(tab.getByText('A web page')).toBeVisible();
    expect(await tab.evaluate(() => [window.opener === null, document.referrer])).toEqual([true, '']);
    // The app is as it was, still teaching the same page.
    await expect(counter(page)).toHaveText('1 / 2');
    await expect(notice(page)).toHaveCount(0);
    expect(page.context().pages()).toHaveLength(2);
  });

  test('opens an address with a path, a query and a fragment whole', async ({ page }) => {
    await teach(page);
    const [tab] = await Promise.all([page.context().waitForEvent('page'), wordsOf(element(page, 'o8')).click()]);
    await tab.waitForURL('http://example.org/a/page?of=it#here');
  });

  test('tells the teacher if the browser stops the tab from opening', async ({ page }) => {
    // As a browser that blocks pop-ups answers: no tab.
    await page.evaluate(() => {
      window.open = () => null;
    });
    await teach(page);
    await element(page, 'o7').click();
    await expect(notice(page)).toContainText('The browser stopped the web link from opening. Allow pop-ups for OpenPresent in the browser, then try again.');
    expect(page.context().pages()).toHaveLength(1);
  });

  test('while preparing a tap only selects, and the Open button opens the address', async ({ page }) => {
    await element(page, 'o7').click();
    expect(await selectedIds(page)).toEqual(['o7']);
    await expect(address(page)).toHaveValue('https://example.com/');
    expect(page.context().pages()).toHaveLength(1);

    const [tab] = await Promise.all([page.context().waitForEvent('page'), action(page).getByRole('button', { name: 'Open' }).click()]);
    await tab.waitForURL('https://example.com/');
    expect(await tab.evaluate(() => [window.opener === null, document.referrer])).toEqual([true, '']);
  });

  test('the Open button takes an address still being typed before it opens, so that what opens is what the field shows', async ({ page }) => {
    await select(page, 'o7');
    await address(page).fill('example.com/new');
    const [tab] = await Promise.all([page.context().waitForEvent('page'), action(page).getByRole('button', { name: 'Open' }).click()]);
    await tab.waitForURL('https://example.com/new');
    await expect(address(page)).toHaveValue('https://example.com/new');
    // Kept as one step, as if Enter had been pressed first.
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Change Action/);
    await undoButton(page).click();
    await expect(address(page)).toHaveValue('https://example.com/');
    await expect(undoButton(page)).toBeDisabled();
  });

  test('the Open button opens nothing while what is typed cannot be a web address, and says why', async ({ page }) => {
    await select(page, 'o7');
    for (const [typed, why] of [
      ['javascript:alert(1)', 'Only a web address can be opened: one that starts with https:// or http://.'],
      ['', 'Type a web address, such as example.com.'],
    ] as const) {
      await address(page).fill(typed);
      await action(page).getByRole('button', { name: 'Open' }).click();
      await expect(action(page).locator('.refused')).toHaveText(why);
      await expect(address(page)).toHaveValue(typed);
    }
    expect(page.context().pages()).toHaveLength(1);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('while preparing a tap on what jumps only selects it', async ({ page }) => {
    await element(page, 'o4').click();
    expect(await selectedIds(page)).toEqual(['o4']);
    await expect(counter(page)).toHaveText('1 / 2');
  });
});

test.describe('the Action panel', () => {
  test('shows what each object does, and the layers panel a sign for each kind', async ({ page }) => {
    await expect(sign(page, 'o2', 'Has a tap action')).toBeVisible();
    await expect(sign(page, 'o4', 'Goes to a page')).toBeVisible();
    await expect(sign(page, 'o7', 'Opens a web link')).toBeVisible();
    await expect(row(page, 'o1').getByRole('img')).toHaveCount(0);

    await select(page, 'o1');
    await expect(tapChoice(page)).toHaveValue('nothing');
    await select(page, 'o2');
    await expect(tapChoice(page)).toHaveValue('toggle');
    await select(page, 'o4');
    await expect(tapChoice(page)).toHaveValue('jump');
    await expect(goTo(page).locator('option:checked')).toHaveText('Page 2');
    await select(page, 'o10');
    await expect(goTo(page).locator('option:checked')).toHaveText('A page no longer in the lesson');
    await expect(action(page)).toContainText('The page it went to is gone, so a tap does nothing.');
    // With nothing selected, the arrow turns the page.
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    await select(page, 'o12');
    await expect(goTo(page).locator('option:checked')).toHaveText('Back to where I was');
  });

  test('offers every page but the one the object is on, by its number', async ({ page }) => {
    await select(page, 'o1');
    await whenTapped(page, 'Go to a page');
    await expect(goTo(page).locator('option')).toHaveText(['The first page', 'The previous page', 'The next page', 'The last page', 'Back to where I was', 'Page 2']);
    await expect(goTo(page).locator('option:checked')).toHaveText('The next page');
    await expect(sign(page, 'o1', 'Goes to a page')).toBeVisible();

    await goTo(page).selectOption({ label: 'Page 2' });
    await teach(page);
    await element(page, 'o1').click();
    await expect(counter(page)).toHaveText('2 / 2');
  });

  test('one kind of action takes the place of another in one step, which Undo takes back', async ({ page }) => {
    // The button that shows and hides is made to go to a page.
    await select(page, 'o2');
    await whenTapped(page, 'Go to a page');
    await expect(sign(page, 'o2', 'Goes to a page')).toBeVisible();
    await expect(sign(page, 'o2', 'Has a tap action')).toHaveCount(0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Change Action/);
    await undoButton(page).click();
    await expect(tapChoice(page)).toHaveValue('toggle');
    await expect(action(page).getByRole('list').getByLabel('Shown by a tap')).toBeChecked();
    await expect(undoButton(page)).toBeDisabled();

    // And to open a web link: until an address is typed it does what it did.
    await whenTapped(page, 'Open a web link');
    await expect(action(page)).toContainText('Until then, a tap does what it did before.');
    await expect(sign(page, 'o2', 'Has a tap action')).toBeVisible();
    await expect(undoButton(page)).toBeDisabled();
    await address(page).fill('example.com/lab');
    await address(page).press('Enter');
    await expect(address(page)).toHaveValue('https://example.com/lab');
    // Enter let go of the field, so that the keys are the tools' and the pages' again.
    await expect(address(page)).not.toBeFocused();
    await expect(sign(page, 'o2', 'Opens a web link')).toBeVisible();
    // The same address typed again in short is shown whole again, though nothing of the lesson changed.
    await address(page).fill('example.com/lab');
    await address(page).press('Enter');
    await expect(address(page)).toHaveValue('https://example.com/lab');
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Change Action/);
    await expect(sign(page, 'o2', 'Has a tap action')).toHaveCount(0);
    await undoButton(page).click();
    await expect(tapChoice(page)).toHaveValue('toggle');
    await expect(undoButton(page)).toBeDisabled();

    // And a jump to show and hide, by the first tick.
    await select(page, 'o5');
    await whenTapped(page, 'Show or hide objects');
    await expect(sign(page, 'o5', 'Goes to a page')).toBeVisible();
    await action(page).getByRole('list').getByLabel('Taps', { exact: true }).check();
    await expect(sign(page, 'o5', 'Has a tap action')).toBeVisible();
    await expect(sign(page, 'o5', 'Goes to a page')).toHaveCount(0);
    await undoButton(page).click();
    await expect(tapChoice(page)).toHaveValue('jump');
  });

  test('Do nothing takes the action off, and a kind chosen and left unfinished leaves the lesson alone', async ({ page }) => {
    await select(page, 'o4');
    await whenTapped(page, 'Open a web link');
    await select(page, 'o1');
    await select(page, 'o4');
    await expect(tapChoice(page)).toHaveValue('jump');
    await expect(undoButton(page)).toBeDisabled();

    await whenTapped(page, 'Do nothing');
    await expect(row(page, 'o4').getByRole('img')).toHaveCount(0);
    await teach(page);
    await expect(element(page, 'o4')).not.toContainClass('has-action');
    await element(page, 'o4').click();
    await expect(counter(page)).toHaveText('1 / 2');
  });

  test('refuses what is not a web address, in plain words, and keeps what was there', async ({ page }) => {
    await select(page, 'o7');
    for (const [typed, why] of [
      ['javascript:alert(1)', 'Only a web address can be opened: one that starts with https:// or http://.'],
      ['file:///etc/passwd', 'Only a web address can be opened: one that starts with https:// or http://.'],
      ['', 'Type a web address, such as example.com.'],
    ] as const) {
      await address(page).fill(typed);
      await address(page).press('Enter');
      await expect(action(page).locator('.refused')).toHaveText(why);
    }
    await expect(undoButton(page)).toBeDisabled();
    // Put right, the words go.
    await address(page).fill('http://example.org/');
    await address(page).press('Enter');
    await expect(action(page).locator('.refused')).toHaveCount(0);
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Change Action/);
  });

  test('typing in the address box is typing: no tool is picked up and no page is turned', async ({ page }) => {
    await select(page, 'o7');
    await address(page).fill('');
    await address(page).pressSequentially('vub.example.com');
    await address(page).press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 2');
    await expect(address(page)).toHaveValue('vub.example.com');
    expect(await selectedIds(page)).toEqual(['o7']);
  });

  test('ink is offered no action', async ({ page }) => {
    await page.keyboard.press('b');
    await page.mouse.move(700, 600);
    await page.mouse.down();
    await page.mouse.move(760, 640, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.press('v');
    await layers(page).locator('.pick[title="Ink"]').click();
    await expect(action(page).getByLabel('Hidden when the lesson starts')).toBeVisible();
    await expect(tapChoice(page)).toHaveCount(0);
  });
});

test.describe('a jump to a chosen page, as the lesson changes', () => {
  test('says so in the panel when it is moved to the page it goes to, where a tap does nothing', async ({ page }) => {
    await select(page, 'o4');
    await clipboardKey(page, 'x');
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    await clipboardKey(page, 'v');

    await expect(tapChoice(page)).toHaveValue('jump');
    await expect(goTo(page).locator('option:checked')).toHaveText('This page');
    await expect(action(page)).toContainText('It is on the page it goes to, so a tap does nothing. Choose another.');
    // Another can be chosen, and this page is then no longer offered.
    await goTo(page).selectOption({ label: 'Page 1' });
    await expect(goTo(page).locator('option')).toHaveText(['The first page', 'The previous page', 'The next page', 'The last page', 'Back to where I was', 'Page 1']);
  });


  test('does nothing once its page is deleted, and Undo brings it back', async ({ page }) => {
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 2');
    await page.getByRole('button', { name: 'Page', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Delete Page' }).click();
    await expect(counter(page)).toHaveText('1 / 1');
    await expect(row(page, 'o4').getByRole('img')).toHaveCount(0);
    // The jumps to a place keep theirs, though with one page they have nowhere to go.
    await expect(sign(page, 'o5', 'Goes to a page')).toBeVisible();

    await undoButton(page).click();
    await expect(counter(page)).toHaveText('2 / 2');
    await page.keyboard.press('ArrowLeft');
    await expect(sign(page, 'o4', 'Goes to a page')).toBeVisible();
    await teach(page);
    await element(page, 'o4').click();
    await expect(counter(page)).toHaveText('2 / 2');
  });

  test('is kept by a copy pasted into the same lesson, and by a duplicate', async ({ page }) => {
    await select(page, 'o4');
    await clipboardKey(page, 'c');
    await clipboardKey(page, 'v');
    await page.keyboard.press('Meta+d');
    // The lesson was opened from a file, so Save writes straight back to it.
    await page.keyboard.press('Meta+s');
    await expect(page.locator('header .state')).toHaveCount(0);

    const { lesson } = readLessonFile((await readDiskFile(page, 'Taps.op'))!);
    // The one that was copied, the one to a page that is gone, the copy pasted and the duplicate of that.
    expect(lesson.pages[0]!.objects.filter((object) => object.jump?.to === 'page').map((object) => object.jump)).toEqual([
      { to: 'page', page: 'p2' },
      { to: 'page', page: 'p9' },
      { to: 'page', page: 'p2' },
      { to: 'page', page: 'p2' },
    ]);
  });
});
