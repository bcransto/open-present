import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { FakeGoogle } from '../helpers/fake-google.ts';

/**
 * The settings kept in Google Drive by the Drive add-on, in a browser, against a Google of the tests' own that
 * answers as Drive does: signing in sends the page to Google and back, as the real one does, and every request the
 * page makes of Google's API is answered by the fake. Each browser context is a Mac of its own. Nothing here reaches
 * the real Google.
 */

let google: FakeGoogle;

test.beforeEach(async () => {
  google = await FakeGoogle.start();
});

test.afterEach(async () => {
  await google.close();
});

const API = 'https://www.googleapis.com';
const NAME = 'OpenPresent Settings.json';

/** Sends what the page asks of Google to the fake, as if it were Google, and Google's sign-in straight back signed in. */
async function throughFakeGoogle(context: BrowserContext): Promise<void> {
  await context.route(`${API}/**`, async (route) => {
    const request = route.request();
    const origin = request.headers()['origin'] ?? '*';
    const cors = {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'DELETE,GET,HEAD,OPTIONS,PATCH,POST,PUT',
      'access-control-allow-headers': 'authorization,content-type,x-upload-content-type,x-upload-content-length',
      'access-control-expose-headers': 'date,location',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const headers = { ...request.headers() };
    delete headers['host'];
    const body = request.postDataBuffer();
    let answer: Response;
    try {
      answer = await fetch(request.url().replace(API, google.endpoints.drive), { method: request.method(), headers, body: body ? new Uint8Array(body) : undefined, redirect: 'manual' });
    } catch {
      return route.abort('connectionfailed');
    }
    const given: Record<string, string> = { ...cors };
    answer.headers.forEach((value, key) => {
      // The address to send an upload to is the fake's, and is Google's as the page sees it.
      given[key] = key === 'location' ? value.replace(google.endpoints.drive, API) : value;
    });
    delete given['content-length'];
    await route.fulfill({ status: answer.status, headers: given, body: Buffer.from(await answer.arrayBuffer()) });
  });
  await context.route('https://accounts.google.com/**', async (route) => {
    const asked = new URL(route.request().url());
    expect(asked.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/drive.file');
    const back = new URLSearchParams({ access_token: google.accessToken(), token_type: 'Bearer', expires_in: '3600', state: asked.searchParams.get('state') ?? '' });
    await route.fulfill({ status: 302, headers: { location: `${asked.searchParams.get('redirect_uri')}#${back}` } });
  });
}

/** A Mac with the Drive add-on turned on, as one that has opened a lesson from Drive before, and the app open in it. */
async function mac(context: BrowserContext): Promise<Page> {
  await throughFakeGoogle(context);
  await context.addInitScript(() => {
    if (localStorage.getItem('openpresent.addons') === null) localStorage.setItem('openpresent.addons', '["drive-link"]');
  });
  const page = await context.newPage();
  await page.goto('./');
  await expect(page.getByRole('button', { name: 'File' })).toBeVisible();
  return page;
}

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Settings' });
const section = (page: Page) => dialog(page).getByRole('region', { name: 'Kept in Google Drive' });
const eraser = (page: Page) => dialog(page).getByRole('combobox', { name: 'Size of the eraser' });
const matched = (page: Page) => section(page).locator('.matched');
const notice = (page: Page) => page.getByRole('alert');

async function openSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Settings…' }).click();
  await expect(dialog(page)).toBeVisible();
}

/** The app's settings files in the fake Drive, not in the bin. */
const settingsFiles = () => [...google.files.values()].filter((file) => file.name === NAME && !file.trashed);
/** What the one settings file in Drive holds, read. */
function inDrive(): { settings: Record<string, unknown>; changed?: string } {
  const files = settingsFiles();
  expect(files).toHaveLength(1);
  return JSON.parse(new TextDecoder().decode(files[0]!.revisions.at(-1)!.bytes)) as { settings: Record<string, unknown>; changed?: string };
}

/** Turns on keeping the settings in Drive, which signs in first, and comes back to the app to match them. */
async function turnOn(page: Page): Promise<void> {
  await openSettings(page);
  await section(page).getByRole('button', { name: 'Keep in Google Drive' }).click();
  await expect(notice(page)).toContainText('Matched with Google Drive at');
}

test.describe('the settings kept in Google Drive', () => {
  test('are offered on the Settings screen, and nothing is asked of Drive until they are turned on', async ({ page }) => {
    page = await mac(page.context());
    await openSettings(page);
    await expect(section(page)).toContainText('These can be kept in Google Drive too, in “OpenPresent Settings.json”');
    await eraser(page).selectOption('Large');
    await page.waitForTimeout(6000);
    expect(google.asked).toEqual([]);
  });

  test('turned on, sign in, and put this Mac’s settings in a file at the top of My Drive', async ({ page }) => {
    page = await mac(page.context());
    await openSettings(page);
    await eraser(page).selectOption('Large');
    await section(page).getByRole('button', { name: 'Keep in Google Drive' }).click();
    await expect(notice(page)).toContainText('Google Drive had none, so this Mac’s are there now.');
    expect(inDrive().settings).toEqual({ 'eraser.size': 24 });
    expect(settingsFiles()[0]!.parents).toEqual(['root']);
    await openSettings(page);
    await expect(matched(page)).toContainText('Google Drive had none, so this Mac’s are there now.');
    await expect(section(page).getByRole('button', { name: 'Match Now' })).toBeVisible();
  });

  test('follow the teacher to another Mac, which takes them, and back, a few seconds after a change', async ({ page, browser }) => {
    page = await mac(page.context());
    await openSettings(page);
    await eraser(page).selectOption('Large');
    await section(page).getByRole('button', { name: 'Keep in Google Drive' }).click();
    await expect(notice(page)).toContainText('this Mac’s are there now');

    const other = await mac(await browser.newContext({ baseURL: test.info().project.use.baseURL }));
    await turnOn(other);
    // A Mac that has never changed a setting says nothing of when.
    await expect(notice(other)).toContainText('this Mac’s settings say nothing of when they were changed, so those in Google Drive, changed at');
    await expect(notice(other)).toContainText('are this Mac’s now.');
    await openSettings(other);
    await expect(eraser(other).locator('option:checked')).toHaveText('Large');

    // Changed on the other Mac, matched a few seconds after, and taken by the first when it matches.
    await eraser(other).selectOption('Small');
    await expect.poll(() => inDrive().settings, { timeout: 10_000 }).toEqual({ 'eraser.size': 4 });
    await openSettings(page);
    await section(page).getByRole('button', { name: 'Match Now' }).click();
    await expect(matched(page)).toContainText('only the settings in Google Drive, changed at');
    await expect(matched(page)).toContainText('had changed since they were last matched, and are this Mac’s now.');
    await expect(eraser(page).locator('option:checked')).toHaveText('Small');
  });

  test('changed on this Mac after Drive’s were, are given to Drive when it signs in', async ({ page }) => {
    google.file(NAME, new TextEncoder().encode(JSON.stringify({ openpresent: 'settings', version: 1, changed: '2026-01-01T00:00:00.000Z', settings: { 'eraser.size': 4 } })), {
      parent: 'root',
      mimeType: 'application/json',
      appProperties: { openpresent: 'settings' },
    });
    page = await mac(page.context());
    await openSettings(page);
    await eraser(page).selectOption('Large');
    await section(page).getByRole('button', { name: 'Keep in Google Drive' }).click();
    await expect(notice(page)).toContainText('this Mac’s settings, changed at');
    await expect(notice(page)).toContainText('were the newer, and are in Google Drive now.');
    expect(inDrive().settings).toEqual({ 'eraser.size': 24 });
  });

  test('say so, and are matched again with Sign In and Match Now, when the sign-in has run out', async ({ page }) => {
    page = await mac(page.context());
    await turnOn(page);
    google.expireAccessTokens();
    await openSettings(page);
    await section(page).getByRole('button', { name: 'Match Now' }).click();
    await expect(matched(page)).toContainText('the sign-in had run out. Sign In and Match Now matches them.');
    await section(page).getByRole('button', { name: 'Sign In and Match Now' }).click();
    await expect(notice(page)).toContainText('the settings here and in Google Drive were the same.');
  });

  test('in the bin are said to be, are not made again by a change, and are made again with Match Now', async ({ page }) => {
    page = await mac(page.context());
    await turnOn(page);
    settingsFiles()[0]!.trashed = true;
    await openSettings(page);
    await eraser(page).selectOption('Large');
    await expect(matched(page)).toContainText('the settings file in Google Drive is in its bin. Take it out of the bin, or Match Now makes a new one.', { timeout: 10_000 });
    expect(settingsFiles()).toHaveLength(0);
    await section(page).getByRole('button', { name: 'Match Now' }).click();
    await expect(matched(page)).toContainText('Google Drive had none, so this Mac’s are there now.');
    expect(inDrive().settings).toEqual({ 'eraser.size': 24 });
  });

  test('in a file that is damaged, or of a newer version, are left as they are, and nothing on this Mac changes', async ({ page }) => {
    const damaged = new TextEncoder().encode('{"openpresent":"settings","version":2,"settings":{"eraser.size":4}}');
    const id = google.file(NAME, damaged, { parent: 'root', mimeType: 'application/json', appProperties: { openpresent: 'settings' } });
    page = await mac(page.context());
    await openSettings(page);
    await eraser(page).selectOption('Large');
    await section(page).getByRole('button', { name: 'Keep in Google Drive' }).click();
    await expect(notice(page)).toContainText('the settings file in Google Drive could not be read. This settings file is of a kind this version of OpenPresent cannot read. It is left as it is, and nothing here was changed.');
    expect(google.files.get(id)!.revisions).toHaveLength(1);
    await openSettings(page);
    await expect(eraser(page).locator('option:checked')).toHaveText('Large');
  });

  test('are neither taken nor given while this Mac’s clock is off from Google’s', async ({ page }) => {
    page = await mac(page.context());
    google.clockOff = -3 * 3_600_000;
    await openSettings(page);
    await section(page).getByRole('button', { name: 'Keep in Google Drive' }).click();
    await expect(notice(page)).toContainText('this Mac’s clock is 3 hours ahead of Google Drive’s, so which settings are the newer cannot be told.');
    expect(settingsFiles()).toHaveLength(0);
  });

  test('say plainly when Google Drive cannot be reached, and the app goes on', async ({ page }) => {
    page = await mac(page.context());
    await turnOn(page);
    google.misbehave('list', { drop: true });
    await openSettings(page);
    await section(page).getByRole('button', { name: 'Match Now' }).click();
    await expect(matched(page)).toContainText('Not matched with Google Drive at');
    await expect(matched(page)).toContainText('Google Drive could not be reached. Nothing here was changed, and they are matched the next time.');
    await eraser(page).selectOption('Small');
    await expect(eraser(page).locator('option:checked')).toHaveText('Small');
  });

  test('say which of two files in Drive is used, and leave the other alone', async ({ page }) => {
    const file = (size: number) =>
      google.file(NAME, new TextEncoder().encode(JSON.stringify({ openpresent: 'settings', version: 1, settings: { 'eraser.size': size } })), {
        parent: 'root',
        appProperties: { openpresent: 'settings' },
      });
    file(24);
    const second = file(4);
    page = await mac(page.context());
    await turnOn(page);
    await expect(notice(page)).toContainText('Google Drive has another settings file of OpenPresent’s. The one made first is used, and the other is left as it is: put it in the bin.');
    await openSettings(page);
    await expect(eraser(page).locator('option:checked')).toHaveText('Large');
    expect(google.files.get(second)!.revisions).toHaveLength(1);
  });

  test('turned off, are no longer matched, and the file in Drive is left as it is', async ({ page }) => {
    page = await mac(page.context());
    await turnOn(page);
    const before = inDrive();
    await openSettings(page);
    await section(page).getByRole('button', { name: 'Stop Keeping in Google Drive' }).click();
    await expect(section(page)).toContainText('They are no longer matched with Google Drive on this Mac. The file there is left as it is');
    await expect(section(page).getByRole('button', { name: 'Keep in Google Drive' })).toBeVisible();
    await eraser(page).selectOption('Large');
    await page.waitForTimeout(6000);
    expect(inDrive()).toEqual(before);
    expect(await page.evaluate(() => localStorage.getItem('openpresent.settingsPlace'))).toBeNull();
  });

  test('are matched again as a window signed in is reloaded, with no notice, and Drive’s changes taken', async ({ page }) => {
    page = await mac(page.context());
    await turnOn(page);
    // Changed in Drive by another Mac, later than this Mac's.
    google.saveElsewhere(settingsFiles()[0]!.id, new TextEncoder().encode(JSON.stringify({ openpresent: 'settings', version: 1, changed: new Date().toISOString(), settings: { 'text.newBoxWidth': 1 } })));
    await page.reload();
    await openSettings(page);
    await expect(matched(page)).toContainText('the settings in Google Drive, changed at');
    await expect(dialog(page).getByRole('combobox', { name: 'Width of a new text box' }).locator('option:checked')).toHaveText('As far as the page’s right edge');
    await expect(notice(page)).toHaveCount(0);
  });

  test('taken from Drive in a window whose storage would not keep them, are not remembered as matched, so that this Mac’s older set never goes over Drive’s', async ({ page }) => {
    page = await mac(page.context());
    await openSettings(page);
    await eraser(page).selectOption('Large');
    await section(page).getByRole('button', { name: 'Keep in Google Drive' }).click();
    await expect(notice(page)).toContainText('this Mac’s are there now');
    // Changed in Drive by another Mac, later than this Mac's.
    const later = JSON.stringify({ openpresent: 'settings', version: 1, changed: new Date().toISOString(), settings: { 'text.newBoxWidth': 1 } });
    google.saveElsewhere(settingsFiles()[0]!.id, new TextEncoder().encode(later));
    // This window's storage takes nothing more for the settings, as when it is full.
    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key === 'openpresent.settings') throw new DOMException('Full.', 'QuotaExceededError');
        setItem.call(this, key, value);
      };
    });
    await openSettings(page);
    await section(page).getByRole('button', { name: 'Match Now' }).click();
    await expect(matched(page)).toContainText('are this Mac’s now');
    // Opened again, the window has what this Mac kept, the older set, and matches as it opens.
    await page.reload();
    await openSettings(page);
    await expect(matched(page)).toContainText('the settings in Google Drive, changed at');
    expect(inDrive().settings).toEqual({ 'text.newBoxWidth': 1 });
    await expect(dialog(page).getByRole('combobox', { name: 'Width of a new text box' }).locator('option:checked')).toHaveText('As far as the page’s right edge');
  });

  test('asked to match once this browser’s data was cleared under the window, say they are no longer kept there, and go nowhere', async ({ page }) => {
    page = await mac(page.context());
    await turnOn(page);
    // Cleared as by the browser's own settings, of which the window hears nothing.
    await page.evaluate(() => {
      for (const key of Object.keys(localStorage)) if (key !== 'openpresent.addons') localStorage.removeItem(key);
    });
    await openSettings(page);
    const asked = google.count('list');
    await section(page).getByRole('button', { name: 'Match Now' }).click();
    await expect(section(page)).toContainText('They are no longer kept in Google Drive on this Mac: that was turned off in another window, or this browser’s data was cleared.');
    await expect(section(page).getByRole('button', { name: 'Keep in Google Drive' })).toBeVisible();
    expect(google.count('list')).toBe(asked);
  });

  test('matched in one window are said to be in every other window of this Mac', async ({ page }) => {
    page = await mac(page.context());
    const other = await page.context().newPage();
    await other.goto('./');
    await turnOn(page);
    await openSettings(other);
    await expect(matched(other)).toContainText('Google Drive had none, so this Mac’s are there now.');
  });
});
