import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { clickPage, editor, pointOnScreen, sheet } from './helpers/page';

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Settings' });
const boxWidth = (page: Page) => dialog(page).getByRole('combobox', { name: 'Width of a new text box' });
/** What a setting's list shows as chosen. */
const chosen = (page: Page) => boxWidth(page).locator('option:checked');
const eraserChosen = (page: Page) => dialog(page).getByRole('combobox', { name: 'Size of the eraser' }).locator('option:checked');
const unkeptWarning = 'These settings could not be kept on this Mac. They hold in this window until it is closed.';

async function openSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Settings…' }).click();
  await expect(dialog(page)).toBeVisible();
}

/** How wide the box being typed in is, as a share of the sheet's width. */
async function newBoxShare(page: Page): Promise<number> {
  await page.keyboard.press('t');
  await clickPage(page, 40, 150);
  const box = (await editor(page).boundingBox())!;
  const share = box.width / (await sheet(page).boundingBox())!.width;
  await page.keyboard.press('Escape');
  return share;
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test.describe('the Settings screen', () => {
  test('is opened from the File menu, lists each setting at its default, and closes with Done or Esc', async ({ page }) => {
    await openSettings(page);
    await expect(chosen(page)).toHaveText('Half the page');
    await expect(dialog(page).getByRole('button', { name: 'Use the default for Width of a new text box' })).toBeDisabled();
    await dialog(page).getByRole('button', { name: 'Done' }).click();
    await expect(dialog(page)).toBeHidden();

    await openSettings(page);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
  });

  test('changes a setting, which takes effect at once and is kept on this Mac', async ({ page }) => {
    await openSettings(page);
    await boxWidth(page).selectOption('Three quarters of the page');
    await expect(dialog(page).getByRole('button', { name: 'Use the default for Width of a new text box' })).toBeEnabled();
    await dialog(page).getByRole('button', { name: 'Done' }).click();
    expect(await newBoxShare(page)).toBeCloseTo(0.75, 2);

    await page.reload();
    expect(await newBoxShare(page)).toBeCloseTo(0.75, 2);
    await openSettings(page);
    await expect(chosen(page)).toHaveText('Three quarters of the page');
  });

  test('puts a setting back to its default, which is then no longer kept', async ({ page }) => {
    await openSettings(page);
    await boxWidth(page).selectOption('A quarter of the page');
    const useDefault = dialog(page).getByRole('button', { name: 'Use the default for Width of a new text box' });
    await useDefault.click();
    await expect(chosen(page)).toHaveText('Half the page');
    await expect(useDefault).toBeDisabled();
    expect(await page.evaluate(() => localStorage.getItem('openpresent.settings'))).toBeNull();
  });

  test('is worked by the keyboard alone, and keys pressed in it are its own and not the app’s shortcuts', async ({ page }) => {
    await openSettings(page);
    // The first setting has the keyboard as the screen opens.
    await expect(boxWidth(page)).toBeFocused();
    // A list takes a choice by its first letter, on the Mac as elsewhere, where an arrow key opens it on the Mac.
    await page.keyboard.press('t');
    await expect(chosen(page)).toHaveText('Three quarters of the page');
    await page.keyboard.press('Tab');
    await expect(dialog(page).getByRole('button', { name: 'Use the default for Width of a new text box' })).toBeFocused();
    // T would take up the Text tool, were the screen not open.
    await page.keyboard.press('t');
    await expect(page.locator('.op-viewport')).toHaveAttribute('data-tool', 'select');
    await page.keyboard.press('Enter');
    await expect(chosen(page)).toHaveText('Half the page');
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
  });

  test('keeps the keyboard where it can go on: on the setting put back to its default, and on the File menu once closed', async ({ page }) => {
    const file = page.getByRole('button', { name: 'File' });
    for (const close of ['Done', 'Escape']) {
      await openSettings(page);
      await boxWidth(page).selectOption('A quarter of the page');
      await dialog(page).getByRole('button', { name: 'Use the default for Width of a new text box' }).focus();
      await page.keyboard.press('Enter');
      // The button is no use now, and cannot keep the keyboard.
      await expect(boxWidth(page)).toBeFocused();
      if (close === 'Done') await dialog(page).getByRole('button', { name: 'Done' }).click();
      else await page.keyboard.press('Escape');
      await expect(dialog(page)).toBeHidden();
      await expect(file, close).toBeFocused();
    }
  });

  test('gives the window its shortcuts back once closed, by Done or by Esc, and is not closed by a click outside it', async ({ page }) => {
    const tool = page.locator('.op-viewport');
    await openSettings(page);
    await dialog(page).getByRole('button', { name: 'Done' }).click();
    await page.keyboard.press('t');
    await expect(tool).toHaveAttribute('data-tool', 'text');

    await openSettings(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('e');
    await expect(tool).toHaveAttribute('data-tool', 'eraser');

    // Every change is made at once, so a click outside it would lose nothing; it is left open all the same, so that a
    // click meant for it that misses does not take it away.
    await openSettings(page);
    await page.mouse.click(5, 450);
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('h');
    await expect(tool).toHaveAttribute('data-tool', 'eraser');
  });

  test('shows the default for a value kept on this Mac that is not one the setting may have, and the app opens as ever', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('openpresent.settings', JSON.stringify({ 'text.newBoxWidth': 0.6, 'gone.addon': 1 })));
    await page.reload();
    expect(await newBoxShare(page)).toBeCloseTo(0.5, 2);
    await openSettings(page);
    await expect(chosen(page)).toHaveText('Half the page');
  });

  test('opens on a store that cannot be read as settings at all', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('openpresent.settings', '{not json'));
    await page.reload();
    expect(await newBoxShare(page)).toBeCloseTo(0.5, 2);
    await openSettings(page);
    await expect(chosen(page)).toHaveText('Half the page');
  });
});

test.describe('the Settings screen over a polygon being drawn corner by corner', () => {
  /** What is shown over the page while a polygon is drawn corner by corner. */
  const guide = (page: Page) => page.locator('.op-polygon-guide');

  test.beforeEach(async ({ page }) => {
    await page.keyboard.press('u');
    await page.getByRole('region', { name: 'Shape' }).getByRole('button', { name: 'Freeform' }).click();
    for (const place of [[100, 100], [300, 180], [100, 260]] as Array<[number, number]>) await page.mouse.click(...(await pointOnScreen(page, ...place)));
    await expect(guide(page)).toHaveCount(1);
    await openSettings(page);
  });

  test('takes Esc to close itself, and leaves the drawing for the next Esc', async ({ page }) => {
    // With a button and not a list in hand, which keeps every key of its own.
    await dialog(page).getByRole('button', { name: 'Export' }).focus();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(guide(page)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(guide(page)).toHaveCount(0);
    // Nothing was added to the lesson.
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });

  test('takes Return for the button that has the keyboard, and leaves the drawing as it was', async ({ page }) => {
    await boxWidth(page).selectOption('A quarter of the page');
    await dialog(page).getByRole('button', { name: 'Use the default for Width of a new text box' }).focus();
    await page.keyboard.press('Enter');
    await expect(chosen(page)).toHaveText('Half the page');
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Done' }).focus();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeHidden();
    await expect(guide(page)).toHaveCount(1);
    // Nothing was added to the lesson.
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });
});

test.describe('when the settings were last changed', () => {
  const changedAt = async (page: Page): Promise<number | null> => {
    const kept = await page.evaluate(() => localStorage.getItem('openpresent.settingsChanged'));
    return kept === null ? null : Number(kept);
  };
  const now = (page: Page) => page.evaluate(() => Date.now());

  test('is kept on this Mac with each change, and not for choosing again what a setting is already', async ({ page }) => {
    expect(await changedAt(page)).toBeNull();
    await openSettings(page);
    await boxWidth(page).selectOption('Half the page');
    expect(await changedAt(page)).toBeNull();

    const before = await now(page);
    await boxWidth(page).selectOption('A quarter of the page');
    const at = (await changedAt(page))!;
    expect(at).toBeGreaterThanOrEqual(before);
    expect(at).toBeLessThanOrEqual(await now(page));
    // Fixed wait (time itself): so that a time taken now would not be the time taken before.
    await page.waitForTimeout(5);
    await boxWidth(page).selectOption('A quarter of the page');
    expect(await changedAt(page)).toBe(at);
    await dialog(page).getByRole('button', { name: 'Use the default for Width of a new text box' }).click();
    expect(await changedAt(page)).toBeGreaterThan(at);
  });

  test('is kept by an import, which is a change made then', async ({ page }) => {
    await openSettings(page);
    const before = await now(page);
    await dialog(page)
      .locator('input[type="file"]')
      .setInputFiles({ name: 'S.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ openpresent: 'settings', version: 1, settings: { 'eraser.size': 24 }, changed: '2020-01-01T00:00:00.000Z' })) });
    await expect(dialog(page).getByRole('status')).toHaveText('The settings in “S.json” are this Mac’s now.');
    expect(await changedAt(page)).toBeGreaterThanOrEqual(before);
  });
});

test.describe('two windows open at once', () => {
  test('keep each other’s changes', async ({ page, context }) => {
    const other = await context.newPage();
    await other.goto('./');
    await openSettings(page);
    await dialog(page).getByRole('combobox', { name: 'Size of the eraser' }).selectOption('Large');
    // The other window opened before the eraser was changed.
    await openSettings(other);
    await boxWidth(other).selectOption('A quarter of the page');
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('openpresent.settings')))!)).toEqual({
      'eraser.size': 24,
      'text.newBoxWidth': 0.25,
    });
  });

  test('each show at once what the other set, on the Settings screen and in what it does', async ({ page, context }) => {
    const other = await context.newPage();
    await other.goto('./');
    await openSettings(other);
    await openSettings(page);
    await boxWidth(page).selectOption('Three quarters of the page');
    await dialog(page).getByRole('combobox', { name: 'Size of the eraser' }).selectOption('Large');
    await expect(chosen(other)).toHaveText('Three quarters of the page');
    await expect(dialog(other).getByRole('combobox', { name: 'Size of the eraser' }).locator('option:checked')).toHaveText('Large');
    await dialog(other).getByRole('button', { name: 'Done' }).click();
    expect(await newBoxShare(other)).toBeCloseTo(0.75, 2);
  });
});

test.describe('two windows open at once, where one could not keep its settings', () => {
  test('the one goes on holding what it could not keep, takes the other’s change to the rest, and says it is kept once the other keeps the same', async ({ page, context }) => {
    const other = await context.newPage();
    await other.goto('./');
    // This window alone is refused by the storage, as when it was full until the other made room.
    await page.evaluate(() => {
      localStorage.setItem = () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      };
    });
    await openSettings(page);
    await dialog(page).getByRole('combobox', { name: 'Size of the eraser' }).selectOption('Large');
    await expect(dialog(page)).toContainText(unkeptWarning);

    await openSettings(other);
    await boxWidth(other).selectOption('A quarter of the page');
    await expect(chosen(page)).toHaveText('A quarter of the page');
    await expect(eraserChosen(page)).toHaveText('Large');
    await expect(dialog(page)).toContainText(unkeptWarning);

    await dialog(other).getByRole('combobox', { name: 'Size of the eraser' }).selectOption('Large');
    await expect(dialog(page)).not.toContainText(unkeptWarning);
    await expect(eraserChosen(page)).toHaveText('Large');
  });
});

test.describe('the eraser’s size', () => {
  const eraserSize = (page: Page) => dialog(page).getByRole('combobox', { name: 'Size of the eraser' });
  const sizeButton = (page: Page, name: string) => page.getByRole('region', { name: 'Eraser' }).getByRole('group', { name: 'Eraser size' }).getByRole('button', { name });

  test('is a setting, the same one the eraser’s own buttons choose', async ({ page }) => {
    await openSettings(page);
    await expect(eraserSize(page).locator('option:checked')).toHaveText('Medium');
    await eraserSize(page).selectOption('Large');
    await dialog(page).getByRole('button', { name: 'Done' }).click();
    await page.keyboard.press('e');
    await expect(sizeButton(page, 'Large')).toHaveAttribute('aria-pressed', 'true');

    await sizeButton(page, 'Small').click();
    await openSettings(page);
    await expect(eraserSize(page).locator('option:checked')).toHaveText('Small');
    await dialog(page).getByRole('button', { name: 'Use the default for Size of the eraser' }).click();
    await page.keyboard.press('Escape');
    await expect(sizeButton(page, 'Medium')).toHaveAttribute('aria-pressed', 'true');
  });

  test('kept on this Mac before it was a setting is kept as the setting', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('openpresent.eraser', '24'));
    await page.reload();
    await page.keyboard.press('e');
    await expect(sizeButton(page, 'Large')).toHaveAttribute('aria-pressed', 'true');
    await openSettings(page);
    await expect(eraserSize(page).locator('option:checked')).toHaveText('Large');
  });
  test('kept on this Mac before it was a setting, and put back to its default in one window, is put back in another', async ({ page, context }) => {
    await page.evaluate(() => localStorage.setItem('openpresent.eraser', '24'));
    await page.reload();
    const other = await context.newPage();
    await other.goto('./');
    await openSettings(other);
    await expect(eraserChosen(other)).toHaveText('Large');
    await openSettings(page);
    await dialog(page).getByRole('button', { name: 'Use the default for Size of the eraser' }).click();
    await expect(eraserChosen(other)).toHaveText('Medium');
  });

});

test.describe('a settings file', () => {
  const importer = (page: Page) => dialog(page).getByLabel('Settings file to import');
  const said = (page: Page) => dialog(page).getByRole('status');
  const file = (settings: unknown, name = 'Settings.json') => ({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ openpresent: 'settings', version: 1, settings })),
  });
  const keptHere = (page: Page) => page.evaluate(() => localStorage.getItem('openpresent.settings'));

  test('is exported with what is set on this Mac, and imported on another to match it', async ({ page }) => {
    await openSettings(page);
    await boxWidth(page).selectOption('A quarter of the page');
    const downloading = page.waitForEvent('download');
    await dialog(page).getByRole('button', { name: 'Export' }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe('OpenPresent Settings.json');
    const exported = await readFile((await download.path())!, 'utf8');
    expect(JSON.parse(exported)).toEqual({ openpresent: 'settings', version: 1, settings: { 'text.newBoxWidth': 0.25 } });

    // Another Mac, as this one with nothing kept.
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await openSettings(page);
    await expect(chosen(page)).toHaveText('Half the page');
    await importer(page).setInputFiles({ name: 'OpenPresent Settings.json', mimeType: 'application/json', buffer: Buffer.from(exported) });
    await expect(said(page)).toHaveText('The settings in “OpenPresent Settings.json” are this Mac’s now.');
    await expect(chosen(page)).toHaveText('A quarter of the page');
    await dialog(page).getByRole('button', { name: 'Done' }).click();
    expect(await newBoxShare(page)).toBeCloseTo(0.25, 2);
    await page.reload();
    expect(await newBoxShare(page)).toBeCloseTo(0.25, 2);
  });

  test('that is not one is refused, and nothing on this Mac is changed', async ({ page }) => {
    await openSettings(page);
    await boxWidth(page).selectOption('Three quarters of the page');
    const before = await keptHere(page);
    for (const bad of [
      { name: 'Lesson.op', mimeType: 'application/octet-stream', buffer: Buffer.from('PK\u0003\u0004 not settings') },
      { name: 'Other.json', mimeType: 'application/json', buffer: Buffer.from('{"settings": {"text.newBoxWidth": 0.25}}') },
    ]) {
      await importer(page).setInputFiles(bad);
      await expect(said(page)).toHaveText(`“${bad.name}” was not imported. This is not an OpenPresent settings file. Nothing was changed.`);
      await expect(chosen(page)).toHaveText('Three quarters of the page');
      expect(await keptHere(page)).toBe(before);
    }
  });

  test('of another version, or with no settings in it, is refused', async ({ page }) => {
    await openSettings(page);
    await importer(page).setInputFiles({ name: 'New.json', mimeType: 'application/json', buffer: Buffer.from('{"openpresent":"settings","version":2,"settings":{}}') });
    await expect(said(page)).toHaveText('“New.json” was not imported. This settings file is of a kind this version of OpenPresent cannot read. Nothing was changed.');
    await importer(page).setInputFiles({ name: 'Bare.json', mimeType: 'application/json', buffer: Buffer.from('{"openpresent":"settings","version":1}') });
    await expect(said(page)).toHaveText('“Bare.json” was not imported. This settings file is damaged: it has no settings in it to read. Nothing was changed.');
  });

  test('is taken in part, by a rule said on the screen: each setting it gives a value it cannot have is named, and put back to its default', async ({ page }) => {
    await openSettings(page);
    await expect(dialog(page)).toContainText(
      'Import makes this Mac’s settings those in the file. A setting the file leaves out, or gives a value it cannot have, goes back to its default.',
    );
    await boxWidth(page).selectOption('Three quarters of the page');
    await importer(page).setInputFiles(file({ 'text.newBoxWidth': 0.6, 'an-addon.thing': 'on', 'another.thing': 2 }));
    await expect(said(page)).toHaveText(
      'The settings in “Settings.json” are this Mac’s now, but for Width of a new text box, which it gives a value it cannot have: that is back to its default. 2 more in it are for nothing on this Mac now, such as an add-on that is off, and are kept as they are.',
    );
    await expect(chosen(page)).toHaveText('Half the page');
    expect(JSON.parse((await keptHere(page))!)).toEqual({ 'an-addon.thing': 'on', 'another.thing': 2 });
  });

  test('that leaves a setting out puts it back to its default, as the file is all the settings of the Mac it came from', async ({ page }) => {
    await openSettings(page);
    await boxWidth(page).selectOption('Three quarters of the page');
    await importer(page).setInputFiles(file({}));
    await expect(said(page)).toHaveText('The settings in “Settings.json” are this Mac’s now.');
    await expect(chosen(page)).toHaveText('Half the page');
    expect(await keptHere(page)).toBeNull();
  });

  test('too large to be one is refused without being read', async ({ page }) => {
    await openSettings(page);
    await importer(page).setInputFiles({ name: 'Big.json', mimeType: 'application/json', buffer: Buffer.alloc(1024 * 1024 + 1, 32) });
    await expect(said(page)).toHaveText(
      '“Big.json” was not imported. This file is too large to be a settings file, which is never more than a mebibyte. Nothing was changed.',
    );
  });

  test('that cannot be read once chosen is said not to have been imported, and nothing is changed', async ({ page }) => {
    // As when the file is moved or deleted between being chosen and being read.
    await page.evaluate(() => {
      File.prototype.text = () => Promise.reject(new DOMException('The file could not be read.', 'NotReadableError'));
    });
    await openSettings(page);
    await importer(page).setInputFiles(file({ 'text.newBoxWidth': 1 }, 'Gone.json'));
    await expect(said(page)).toHaveText('“Gone.json” was not imported. It could not be read: it may have been moved or deleted. Nothing was changed.');
    await expect(chosen(page)).toHaveText('Half the page');
  });
});

test.describe('settings this Mac’s storage will not take, as when it is full,', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key === 'openpresent.settings') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        setItem.call(this, key, value);
      };
    });
    await page.reload();
  });


  test('hold in this window, and the screen says they are not kept', async ({ page }) => {
    await openSettings(page);
    await expect(dialog(page)).not.toContainText(unkeptWarning);
    await boxWidth(page).selectOption('Three quarters of the page');
    await expect(dialog(page)).toContainText(unkeptWarning);
    await dialog(page).getByRole('button', { name: 'Done' }).click();
    expect(await newBoxShare(page)).toBeCloseTo(0.75, 2);
  });

  test('hold in this window one after another, a change not losing the one before it', async ({ page }) => {
    await openSettings(page);
    await dialog(page).getByRole('combobox', { name: 'Size of the eraser' }).selectOption('Large');
    await boxWidth(page).selectOption('Three quarters of the page');
    await expect(eraserChosen(page)).toHaveText('Large');
    await expect(chosen(page)).toHaveText('Three quarters of the page');
    await expect(dialog(page)).toContainText(unkeptWarning);
  });

  test('imported hold in this window when a setting is changed after', async ({ page }) => {
    await openSettings(page);
    await dialog(page).getByLabel('Settings file to import').setInputFiles({
      name: 'Settings.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ openpresent: 'settings', version: 1, settings: { 'text.newBoxWidth': 1 } })),
    });
    await expect(chosen(page)).toHaveText('As far as the page’s right edge');
    await dialog(page).getByRole('combobox', { name: 'Size of the eraser' }).selectOption('Large');
    await expect(chosen(page)).toHaveText('As far as the page’s right edge');
    await expect(eraserChosen(page)).toHaveText('Large');
  });

  test('imported are said to be this window’s alone', async ({ page }) => {
    await openSettings(page);
    await dialog(page).getByLabel('Settings file to import').setInputFiles({
      name: 'Settings.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ openpresent: 'settings', version: 1, settings: { 'text.newBoxWidth': 1 } })),
    });
    await expect(dialog(page).getByRole('status')).toHaveText(
      'The settings in “Settings.json” are in force in this window, but could not be kept on this Mac, so they go when it is closed.',
    );
    await expect(chosen(page)).toHaveText('As far as the page’s right edge');
  });
});

