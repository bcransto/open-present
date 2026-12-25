import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Fetch } from '../../../../src/addons/drive-link/drive';
import { SETTINGS_NAME, readSettings, writeSettings } from '../../../../src/addons/drive-link/settings-file';
import { settingsFile } from '../../../../src/settings/file';
import { FakeGoogle } from '../../../helpers/fake-google';

let google: FakeGoogle;
let token: string;
/** The browser's `fetch`, sent to the fake Google in place of Google's own. */
let drive: Fetch;

beforeEach(async () => {
  google = await FakeGoogle.start();
  token = google.accessToken();
  drive = (url, init) => fetch(url.replace('https://www.googleapis.com', google.endpoints.drive), init as RequestInit);
});

afterEach(async () => {
  await google.close();
});

const text = (kept: Record<string, unknown>, changed?: number) => settingsFile(kept, changed);
const bytes = (value: string) => new TextEncoder().encode(value);
const MARK = { openpresent: 'settings' };
/** The app's settings files in the fake Drive, binned or not. */
const settingsFiles = () => [...google.files.values()].filter((file) => file.appProperties?.openpresent === 'settings' || file.name === SETTINGS_NAME);

describe('the settings in Google Drive, read', () => {
  it('are none while Drive has no file of them', async () => {
    expect(await readSettings(null, token, drive)).toMatchObject({ kind: 'none' });
  });

  it('are found wherever the file is and whatever it is called, by what the app set on it, with Google’s time', async () => {
    const folder = google.folder('openPresent');
    const id = google.file('Renamed.json', bytes(text({ 'eraser.size': 24 }, 5)), { parent: folder, mimeType: 'application/json', appProperties: MARK });
    const read = await readSettings(null, token, drive);
    expect(read).toMatchObject({ kind: 'found', text: text({ 'eraser.size': 24 }, 5), where: id, note: null });
    if (read.kind !== 'found') throw new Error('Not found.');
    expect(read.revision).toBe(google.files.get(id)!.revisions[0]!.id);
    expect(read.savedAt).toBe(Date.parse(google.files.get(id)!.revisions[0]!.modifiedTime));
    expect(Math.abs(read.now! - Date.now())).toBeLessThan(2000);
  });

  it('are found by the file’s name too', async () => {
    const id = google.file(SETTINGS_NAME, bytes(text({})), { parent: 'root', mimeType: 'application/json' });
    expect(await readSettings(null, token, drive)).toMatchObject({ kind: 'found', where: id });
  });

  it('are not found in a file the app may not see, as one uploaded by hand, or in the bin', async () => {
    google.file(SETTINGS_NAME, bytes(text({ 'eraser.size': 24 })), { parent: 'root', visible: false });
    google.file(SETTINGS_NAME, bytes(text({ 'eraser.size': 4 })), { parent: 'root', trashed: true, appProperties: MARK });
    expect(await readSettings(null, token, drive)).toMatchObject({ kind: 'none' });
  });

  it('say that the file this Mac matched with is in the bin, or gone, when there is no other', async () => {
    const id = google.file(SETTINGS_NAME, bytes(text({})), { parent: 'root', appProperties: MARK });
    google.files.get(id)!.trashed = true;
    expect(await readSettings(id, token, drive)).toMatchObject({ kind: 'gone', why: 'binned' });
    google.files.delete(id);
    expect(await readSettings(id, token, drive)).toMatchObject({ kind: 'gone', why: 'deleted' });
  });

  it('say that the file this Mac matched with is gone once it is no longer the teacher’s own, moved to a shared drive or given to another', async () => {
    for (const away of ['shared drive', 'given'] as const) {
      const id = google.file(SETTINGS_NAME, bytes(text({})), { parent: 'root', appProperties: MARK });
      const read = (await readSettings(id, token, drive)) as { revision: string };
      const file = google.files.get(id)!;
      if (away === 'shared drive') file.driveId = 'science';
      else file.owner = 'a colleague';
      expect(await readSettings(id, token, drive), away).toMatchObject({ kind: 'gone', why: 'deleted' });
      expect(await writeSettings(text({ 'eraser.size': 24 }), { where: id, revision: read.revision }, token, drive), away).toMatchObject({ kind: 'moved-on' });
      expect(file.revisions, away).toHaveLength(1);
      google.files.delete(id);
    }
  });

  it('are those of the file made first when there are several, every Mac alike, and say how many others there are, in words for the teacher', async () => {
    const first = google.file(SETTINGS_NAME, bytes(text({ 'eraser.size': 24 })), { parent: 'root', appProperties: MARK });
    google.file(SETTINGS_NAME, bytes(text({ 'eraser.size': 4 })), { parent: 'root', appProperties: MARK });
    google.file(SETTINGS_NAME, bytes(text({ 'eraser.size': 10 })), { parent: 'root', appProperties: MARK });
    expect(await readSettings(null, token, drive)).toMatchObject({
      kind: 'found',
      where: first,
      note: 'Google Drive has 2 more settings files of OpenPresent’s. The one made first is used, and the others are left as they are: put them in the trash.',
    });
  });

  it('are not found in a file that is not the teacher’s own, as a colleague’s shared with them or one in a shared drive', async () => {
    google.file(SETTINGS_NAME, bytes(text({ 'eraser.size': 24 })), { parent: 'root', appProperties: MARK, owner: 'a colleague' });
    google.file(SETTINGS_NAME, bytes(text({ 'eraser.size': 4 })), { parent: google.folder('Science', { driveId: 'science' }), appProperties: MARK, driveId: 'science' });
    expect(await readSettings(null, token, drive)).toMatchObject({ kind: 'none' });
    const mine = google.file(SETTINGS_NAME, bytes(text({})), { parent: 'root', appProperties: MARK });
    expect(await readSettings(null, token, drive)).toMatchObject({ kind: 'found', where: mine, note: null });
  });

  it('are those of the file made first however many there are, which Drive is asked to give first', async () => {
    const first = google.file(SETTINGS_NAME, bytes(text({ 'eraser.size': 24 })), { parent: 'root', appProperties: MARK });
    google.file(SETTINGS_NAME, bytes(text({ 'eraser.size': 4 })), { parent: 'root', appProperties: MARK });
    google.file(SETTINGS_NAME, bytes(text({ 'eraser.size': 10 })), { parent: 'root', appProperties: MARK });
    google.pageMost = 2;
    expect(await readSettings(null, token, drive)).toMatchObject({
      kind: 'found',
      where: first,
      note: 'Google Drive has at least 2 more settings files of OpenPresent’s. The one made first is used, and the others are left as they are: put them in the trash.',
    });
  });

  it('are not matched when Drive says it could not search all of it', async () => {
    google.file(SETTINGS_NAME, bytes(text({})), { parent: 'root', appProperties: MARK });
    google.searchIncomplete = true;
    expect(await readSettings(null, token, drive)).toEqual({ kind: 'failed', message: 'Google Drive could not look everywhere for the settings file just now.', now: null });
  });

  it('are not matched with a file of which Drive says nothing to tell one saving from the next, as it cannot be saved over safely', async () => {
    const id = google.file(SETTINGS_NAME, bytes(text({})), { parent: 'root', appProperties: MARK });
    // Neither a head revision nor when it was last saved, as Drive gives for no file with content of its own.
    google.files.get(id)!.revisions = [];
    expect(await readSettings(id, token, drive)).toEqual({
      kind: 'failed',
      message: 'Google Drive did not say which saving of the settings file it holds, so it cannot be matched with safely.',
      now: null,
    });
  });

  it('are not fetched from a file far larger than settings ever are, which is read as nothing', async () => {
    google.file(SETTINGS_NAME, new Uint8Array(1024 * 1024 + 1), { parent: 'root', appProperties: MARK });
    expect(await readSettings(null, token, drive)).toMatchObject({ kind: 'found', text: '' });
    expect(google.count('media')).toBe(0);
  });

  it('say when the sign-in has run out, or Drive says no or cannot be reached', async () => {
    google.expireAccessTokens();
    expect(await readSettings(null, token, drive)).toEqual({ kind: 'signed-out', now: null });
    token = google.accessToken();
    google.misbehave('list', { status: 500, reason: 'backendError' }, { drop: true });
    expect(await readSettings(null, token, drive)).toEqual({ kind: 'failed', message: 'Drive said backendError.', now: null });
    expect(await readSettings(null, token, drive)).toEqual({ kind: 'failed', message: 'Google Drive could not be reached.', now: null });
  });
});

describe('the settings in Google Drive, written', () => {
  it('are made into a file at the top of My Drive, which the app marks as its own, when there is none', async () => {
    const written = await writeSettings(text({ 'eraser.size': 24 }, 5), null, token, drive);
    const [file] = settingsFiles();
    expect(written).toMatchObject({ kind: 'written', where: file!.id });
    expect(file).toMatchObject({ name: SETTINGS_NAME, parents: ['root'], mimeType: 'application/json', appProperties: MARK });
    expect(new TextDecoder().decode(file!.revisions[0]!.bytes)).toBe(text({ 'eraser.size': 24 }, 5));
  });

  it('say which revision was written, which the next read gives while no one has saved it since', async () => {
    const made = (await writeSettings(text({ 'eraser.size': 24 }), null, token, drive)) as { where: string; revision: string };
    expect(await readSettings(made.where, token, drive)).toMatchObject({ revision: made.revision });
    const saved = (await writeSettings(text({ 'eraser.size': 4 }), made, token, drive)) as { revision: string };
    expect(saved.revision).not.toBe(made.revision);
    expect(await readSettings(made.where, token, drive)).toMatchObject({ revision: saved.revision });
  });

  it('are not made into a second file when one has come since it was read', async () => {
    google.file(SETTINGS_NAME, bytes(text({})), { parent: 'root', appProperties: MARK });
    expect(await writeSettings(text({ 'eraser.size': 24 }), null, token, drive)).toMatchObject({ kind: 'moved-on' });
    expect(settingsFiles()).toHaveLength(1);
  });

  it('made into a file just as another Mac made one before, say so, so that the one made first is matched with', async () => {
    let other = '';
    google.misbehave('start', { before: () => void (other = google.file(SETTINGS_NAME, bytes(text({})), { parent: 'root', appProperties: MARK })) });
    expect(await writeSettings(text({ 'eraser.size': 24 }), null, token, drive)).toMatchObject({ kind: 'moved-on' });
    expect((await readSettings(null, token, drive)) as { where: string }).toMatchObject({
      where: other,
      note: 'Google Drive has another settings file of OpenPresent’s. The one made first is used, and the other is left as it is: put it in the trash.',
    });
  });

  it('are saved over the file read, where it is, leaving its name, its folder and what marks it as they are', async () => {
    const folder = google.folder('openPresent');
    const id = google.file('Mine.json', bytes(text({})), { parent: folder, mimeType: 'application/json', appProperties: MARK });
    const read = (await readSettings(id, token, drive)) as { revision: string };
    expect(await writeSettings(text({ 'eraser.size': 24 }, 9), { where: id, revision: read.revision }, token, drive)).toMatchObject({ kind: 'written', where: id });
    const file = google.files.get(id)!;
    expect(file).toMatchObject({ name: 'Mine.json', parents: [folder], appProperties: MARK });
    expect(new TextDecoder().decode(file.revisions.at(-1)!.bytes)).toBe(text({ 'eraser.size': 24 }, 9));
  });

  it('are not saved over a file that another saved since it was read, nor one in the bin or gone', async () => {
    const id = google.file(SETTINGS_NAME, bytes(text({})), { parent: 'root', appProperties: MARK });
    const read = (await readSettings(id, token, drive)) as { revision: string };
    google.saveElsewhere(id, bytes(text({ 'text.newBoxWidth': 1 })));
    expect(await writeSettings(text({ 'eraser.size': 24 }), { where: id, revision: read.revision }, token, drive)).toMatchObject({ kind: 'moved-on' });
    expect(google.count('start')).toBe(0);
    const now = google.files.get(id)!.revisions.at(-1)!.id;
    google.files.get(id)!.trashed = true;
    expect(await writeSettings(text({ 'eraser.size': 24 }), { where: id, revision: now }, token, drive)).toMatchObject({ kind: 'moved-on' });
    google.files.delete(id);
    expect(await writeSettings(text({ 'eraser.size': 24 }), { where: id, revision: now }, token, drive)).toMatchObject({ kind: 'moved-on' });
    expect(google.count('start')).toBe(0);
  });

  it('saved over just before another Mac saved, say it has moved on, so that what holds now is matched with', async () => {
    const id = google.file(SETTINGS_NAME, bytes(text({})), { parent: 'root', appProperties: MARK });
    const read = (await readSettings(id, token, drive)) as { revision: string };
    // Looked at as ever before it is sent; another Mac's save comes straight after it is done, before it is looked at again.
    google.misbehave('about', { slow: 0 }, { before: () => google.saveElsewhere(id, bytes(text({ 'text.newBoxWidth': 1 }))) });
    expect(await writeSettings(text({ 'eraser.size': 24 }), { where: id, revision: read.revision }, token, drive)).toMatchObject({ kind: 'moved-on' });
  });

  it('say when the sign-in has run out while they were written, or Drive said no', async () => {
    const id = google.file(SETTINGS_NAME, bytes(text({})), { parent: 'root', appProperties: MARK });
    const read = (await readSettings(id, token, drive)) as { revision: string };
    google.misbehave('start', { status: 401 });
    expect(await writeSettings(text({ 'eraser.size': 24 }), { where: id, revision: read.revision }, token, drive)).toEqual({ kind: 'signed-out', now: null });
    google.misbehave('start', { status: 403, reason: 'storageQuotaExceeded' });
    expect(await writeSettings(text({ 'eraser.size': 24 }), null, token, drive)).toMatchObject({ kind: 'moved-on' });
    google.files.delete(id);
    google.misbehave('start', { status: 403, reason: 'storageQuotaExceeded' });
    expect(await writeSettings(text({ 'eraser.size': 24 }), null, token, drive)).toEqual({ kind: 'failed', message: 'Drive said storageQuotaExceeded.', now: null });
  });
});
