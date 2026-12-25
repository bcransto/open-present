import { createHash } from 'node:crypto';
import { chmodSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UsageError } from '../../../cli/engine.ts';
import { DriveStore } from '../../../mcp/drive-store.ts';
import { GoogleAccess, SignedOut, writeSignIn } from '../../../mcp/google.ts';
import { asTold } from '../../../mcp/outcome.ts';
import { Unavailable } from '../../../mcp/store.ts';
import { DOCUMENT, FakeGoogle, SHORTCUT } from '../../helpers/fake-google.ts';
import { bytes, lessonStoreContract, refusal, text } from './store-contract.ts';

/** The revision of a lesson that holds these words: the MD5 of its bytes. */
const revisionOf = (words: string): string => createHash('md5').update(bytes(words)).digest('hex');

/**
 * The lessons in a folder in Google Drive, against a Google of the tests'
 * own that answers as Drive does. Nothing here reaches the real Google.
 */

/** A Drive with a folder of lessons holding Energy.op, another folder beside it, and a store on the first, signed in. */
async function makeDrive(options: { seconds?: number; maxBytes?: number } = {}) {
  const google = await FakeGoogle.start();
  const place = mkdtempSync(join(tmpdir(), 'op-drive-'));
  const signInFile = join(place, 'sign-in.json');
  const refreshToken = google.signedIn();
  await writeSignIn(signInFile, { clientId: google.clientId, clientSecret: google.clientSecret, refreshToken });
  const lessons = google.folder('openPresent');
  const elsewhere = google.folder('Elsewhere');
  const energy = google.file('Energy.op', bytes('energy'), { parent: lessons });
  const raw = DriveStore.on({ folder: lessons, access: new GoogleAccess(signInFile, google.endpoints, 20), drive: google.endpoints.drive, seconds: options.seconds ?? 10, maxBytes: options.maxBytes ?? 1024 * 1024 });
  // As the tools tell it: what was saved, with its note, or the refusal of one not saved or not known to be.
  const store = {
    where: raw.where,
    checkFolder: () => raw.checkFolder(),
    list: () => raw.list(),
    read: (id: string) => raw.read(id),
    replace: async (id: string, saved: Uint8Array, revision: string) => asTold('change_lesson', await raw.replace(id, saved, revision)),
    create: async (name: string, saved: Uint8Array) => {
      const made = asTold('create_lesson', await raw.create(name, saved));
      return { ...made, id: made.id! };
    },
  };
  return {
    google,
    raw,
    store,
    lessons,
    elsewhere,
    energy,
    signInFile,
    refreshToken,
    /** What every file of a name in the folder holds now, binned ones apart. */
    contentsOf: (name: string) =>
      google
        .named(name, lessons)
        .filter((file) => !file.trashed)
        .map((file) => file.revisions.at(-1)!.bytes),
    end: async () => {
      await google.close();
      rmSync(place, { recursive: true, force: true });
    },
  };
}

lessonStoreContract('a folder in Google Drive', async () => {
  const drive = await makeDrive();
  await drive.store.checkFolder();
  return {
    store: drive.raw,
    put: async (name, saved) => {
      const [there] = drive.google.named(name, drive.lessons);
      if (there) drive.google.saveElsewhere(there.id, saved);
      else drive.google.file(name, saved, { parent: drive.lessons });
    },
    contentsOf: async (name) => drive.contentsOf(name),
    names: async () =>
      [...drive.google.files.values()]
        .filter((file) => file.parents.includes(drive.lessons) && !file.trashed)
        .map((file) => file.name)
        .sort(),
    end: drive.end,
  };
});

describe('a folder in Google Drive', () => {
  let drive: Awaited<ReturnType<typeof makeDrive>>;
  beforeEach(async () => {
    drive = await makeDrive();
  });
  afterEach(() => drive.end());

  it('finds its folder, and says what is to be done when it cannot see it, or it is no folder, or is in the bin', async () => {
    expect(await drive.store.checkFolder()).toBe('openPresent');
    expect(drive.store.where).toBe(`the Google Drive folder ${drive.lessons}`);
    const on = (folder: string) => DriveStore.on({ folder, access: new GoogleAccess(drive.signInFile, drive.google.endpoints, 20), drive: drive.google.endpoints.drive, seconds: 10, maxBytes: 1024 });
    const unseen = drive.google.folder('openPresent', { visible: false });
    const notSeen = (await refusal(on(unseen).checkFolder())) as Error;
    expect(notSeen).toBeInstanceOf(UsageError);
    expect(notSeen.message).toContain(`The server cannot see the Google Drive folder ${unseen}.`);
    expect(notSeen.message).toContain('In OpenPresent, save a lesson to Google Drive into that folder, choosing it in Google');
    // And nothing is listed from it as if it were empty.
    expect(await refusal(on(unseen).list())).toBeInstanceOf(UsageError);
    expect(((await refusal(on(drive.energy).checkFolder())) as Error).message).toContain('which is a file and not a folder');
    expect(((await refusal(on(drive.google.folder('Old', { trashed: true })).checkFolder())) as Error).message).toContain('is in the trash');
    expect(() => on("x' or '1' = '1")).toThrow('is not the id of a folder in Google Drive');
  });

  it('lists no file in the bin, no shortcut, folder or Google Doc, nothing it cannot see and nothing outside its folder, and reads and saves over none of them by its id', async () => {
    const { google, lessons, elsewhere } = drive;
    const others = [
      google.file('Binned.op', bytes('binned'), { parent: lessons, trashed: true }),
      google.file('Shortcut.op', bytes(''), { parent: lessons, mimeType: SHORTCUT }),
      google.folder('Folder.op', { parents: [lessons] }),
      google.file('Document.op', bytes(''), { parent: lessons, mimeType: DOCUMENT }),
      google.file('Unseen.op', bytes('unseen'), { parent: lessons, visible: false }),
      google.file('Secret.op', bytes('secret'), { parent: elsewhere }),
      google.file('Notes.txt', bytes('notes'), { parent: lessons }),
      google.file('.Hidden.op', bytes('hidden'), { parent: lessons }),
    ];
    expect((await drive.store.list()).map((lesson) => lesson.name)).toEqual(['Energy.op']);
    for (const id of [...others, lessons, elsewhere]) {
      const before = google.files.get(id)!.revisions.length;
      expect(((await refusal(drive.store.read(id))) as Error).message).toContain('There is no lesson');
      expect(((await refusal(drive.store.replace(id, bytes('from Claude'), 'whatever'))) as Error).message).toContain('There is no lesson');
      expect(google.files.get(id)!.revisions).toHaveLength(before);
    }
    expect(google.count('start')).toBe(0);
  });

  it('sends Drive nothing of an id that is not one of Drive’s', async () => {
    await drive.store.checkFolder();
    const asked = drive.google.asked.length;
    for (const id of ["x' or name contains '", 'x?alt=media', 'x/../y', '../Elsewhere', '%2e%2e', 'a b']) {
      await refusal(drive.store.read(id));
    }
    expect(drive.google.asked.slice(asked)).toEqual([]);
  });

  it('lists two lessons of one name, each by its own id, and makes no third of that name, nor one that differs from it only in capitals', async () => {
    const twin = drive.google.file('Energy.op', bytes('the other'), { parent: drive.lessons });
    const listed = await drive.store.list();
    expect(listed.map((lesson) => lesson.name)).toEqual(['Energy.op', 'Energy.op']);
    expect(listed.map((lesson) => lesson.id).sort()).toEqual([drive.energy, twin].sort());
    expect(text((await drive.store.read(twin)).bytes)).toBe('the other');
    for (const name of ['Energy.op', 'ENERGY.OP', 'energy.op']) {
      expect(((await refusal(drive.store.create(name, bytes('a third')))) as Error).message, name).toContain('There is a lesson called');
    }
    expect(drive.google.count('start')).toBe(0);
  });

  it('lists every lesson in a folder with more than one page of them', async () => {
    drive.google.pageMost = 2;
    for (const name of ['Atoms', 'Bonds', 'Cells', 'Density', 'Forces']) drive.google.file(`${name}.op`, bytes(name), { parent: drive.lessons });
    expect((await drive.store.list()).map((lesson) => lesson.name)).toEqual(['Atoms.op', 'Bonds.op', 'Cells.op', 'Density.op', 'Energy.op', 'Forces.op']);
    expect(drive.google.count('list')).toBe(3);
  });

  it('reads no lesson larger than it may, and refuses it before any of it is downloaded', async () => {
    const small = await makeDrive({ maxBytes: 5 });
    try {
      const refused = (await refusal(small.store.read(small.energy))) as Error;
      expect(refused).toBeInstanceOf(UsageError);
      expect(refused.message).toBe('Energy.op is 6 bytes, and the server reads no lesson larger than 5 bytes, so it was not read.');
      expect(small.google.count('media')).toBe(0);
    } finally {
      await small.end();
    }
  });

  it('asks again for a lesson that came cut short, or changed as it came, and never takes part of one for the lesson', async () => {
    drive.google.misbehave('media', { cut: true });
    const read = await drive.store.read(drive.energy);
    expect(text(read.bytes)).toBe('energy');
    expect(drive.google.count('media')).toBe(2);

    // Saved in the app since it was read, so that it is downloaded, and saved again between Drive saying what it held and its bytes coming.
    drive.google.saveElsewhere(drive.energy, bytes('changed once'));
    drive.google.misbehave('media', { before: () => drive.google.saveElsewhere(drive.energy, bytes('changed in the app')) });
    const changed = await drive.store.read(drive.energy);
    expect(text(changed.bytes)).toBe('changed in the app');
    expect(changed.revision).not.toBe(read.revision);

    // Changed again, and cut short each time it comes: what was read before is not given in its place.
    drive.google.saveElsewhere(drive.energy, bytes('changed once again'));
    drive.google.misbehave('media', { cut: true }, { cut: true }, { cut: true });
    const refused = (await refusal(drive.store.read(drive.energy))) as Unavailable;
    expect(refused).toBeInstanceOf(Unavailable);
    expect(refused.message).toBe('Energy.op came from Google Drive cut short, or other than Drive said it was, each time it was asked for, so it was not read. Ask again in a while.');
    expect(refused.detail).toContain('it stopped after 9 of 18 bytes');
  });

  it('keeps the lesson it read last, and downloads it again only when Drive says it holds other bytes', async () => {
    const { google, store, energy, lessons } = drive;
    const first = await store.read(energy);
    expect(google.count('media')).toBe(1);

    // Drive is asked what the lesson is now, every time. Unchanged, its bytes are not asked for again.
    const looks = google.count('about');
    expect(await store.read(energy)).toEqual(first);
    expect(google.count('about')).toBe(looks + 1);
    expect(google.count('media')).toBe(1);

    // Renamed in Drive, it is the same bytes, under the name Drive gives it now.
    google.files.get(energy)!.name = 'Energy Transfer.op';
    expect(await store.read(energy)).toEqual({ ...first, name: 'Energy Transfer.op' });
    expect(google.count('media')).toBe(1);

    // Changed, in the app or by the server, it is downloaded.
    google.saveElsewhere(energy, bytes('changed in the app'));
    const changed = await store.read(energy);
    expect(text(changed.bytes)).toBe('changed in the app');
    expect(changed.revision).toBe(revisionOf('changed in the app'));
    expect(google.count('media')).toBe(2);
    await store.replace(energy, bytes('changed by the server'), changed.revision);
    expect(text((await store.read(energy)).bytes)).toBe('changed by the server');
    expect(google.count('media')).toBe(3);

    // One lesson is kept, the last read: another read since, the first is downloaded again.
    const forces = google.file('Forces.op', bytes('forces'), { parent: lessons });
    expect(text((await store.read(forces)).bytes)).toBe('forces');
    expect(text((await store.read(energy)).bytes)).toBe('changed by the server');
    expect(google.count('media')).toBe(5);

    // What is given back is the caller's own: changing it changes nothing of what is kept.
    (await store.read(energy)).bytes.fill(0);
    expect(text((await store.read(energy)).bytes)).toBe('changed by the server');
    expect(google.count('media')).toBe(5);

    // Kept or not, a lesson put in the bin is no lesson, as Drive is asked each time.
    google.files.get(energy)!.trashed = true;
    expect(((await refusal(store.read(energy))) as Error).message).toContain('There is no lesson');
  });

  it('keeps no bytes that are not what Drive said the lesson holds, though as many came', async () => {
    const { google, store, lessons } = drive;
    const forces = google.file('Forces.op', bytes('forces'), { parent: lessons });
    // Other bytes of the same length come, and by the time Drive is asked again the lesson is what it was, under the MD5 it had.
    google.misbehave('media', {
      before: () => {
        google.saveElsewhere(forces, bytes('secure'));
        google.misbehave('about', { before: () => google.saveElsewhere(forces, bytes('forces')) });
      },
    });
    const read = await store.read(forces);
    // What came the first time is not kept for that MD5 and given: the lesson is downloaded again.
    expect(text(read.bytes)).toBe('forces');
    expect(read.revision).toBe(revisionOf('forces'));
    expect(google.count('media')).toBe(2);
    expect(text((await store.read(forces)).bytes)).toBe('forces');
    expect(google.count('media')).toBe(2);
  });

  it('reads no lesson it kept once the sign-in is taken back', async () => {
    await drive.store.read(drive.energy);
    drive.google.refreshTokens.clear();
    drive.google.expireAccessTokens();
    expect(await refusal(drive.store.read(drive.energy))).toBeInstanceOf(SignedOut);
  });

  it('asks again when Drive is busy, failing or turns down a token that has run out, and gets a new token for it', async () => {
    drive.google.misbehave('about', { status: 403, reason: 'userRateLimitExceeded' }, { status: 500 });
    drive.google.misbehave('media', { status: 503 });
    expect(text((await drive.store.read(drive.energy)).bytes)).toBe('energy');
    drive.google.expireAccessTokens();
    expect(await drive.store.list()).toHaveLength(1);
    expect(drive.google.count('token')).toBe(2);
  });

  it('says it must be signed in again when the sign-in is taken back, and goes on once it has been', async () => {
    await drive.store.list();
    drive.google.refreshTokens.clear();
    drive.google.expireAccessTokens();
    const refused = (await refusal(drive.store.list())) as SignedOut;
    expect(refused).toBeInstanceOf(SignedOut);
    expect(refused.message).toContain('npm run mcp -- sign-in');
    await writeSignIn(drive.signInFile, { clientId: drive.google.clientId, clientSecret: drive.google.clientSecret, refreshToken: drive.google.signedIn() });
    expect(await drive.store.list()).toHaveLength(1);
  });

  it('gives up on Drive not answering within the time it has, in plain words', async () => {
    const quick = await makeDrive({ seconds: 2 });
    try {
      await quick.store.list();
      quick.google.misbehave('about', { hang: true }, { hang: true }, { hang: true });
      const started = Date.now();
      const refused = (await refusal(quick.store.read(quick.energy))) as Error;
      expect(refused).toBeInstanceOf(Unavailable);
      expect(refused.message).toContain('so the server could not look at the lesson. Ask again in a while.');
      expect(Date.now() - started).toBeLessThan(3500);
    } finally {
      await quick.end();
    }
  });

  it('saves over a lesson whose answer is lost, finding out from Drive that it was saved, and saves it once', async () => {
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('upload', { lose: true });
    const saved = await drive.store.replace(drive.energy, bytes('changed'), revision);
    expect(drive.contentsOf('Energy.op').map(text)).toEqual(['changed']);
    expect(drive.google.files.get(drive.energy)!.revisions).toHaveLength(2);
    expect(saved.revision).toBe((await drive.store.read(drive.energy)).revision);
    expect(saved.note).toBeUndefined();
  });

  it('sends again what did not come when Drive fails part way through a save, from where it got to', async () => {
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('upload', { status: 503 }, { status: 500 });
    await drive.store.replace(drive.energy, bytes('changed'), revision);
    expect(drive.contentsOf('Energy.op').map(text)).toEqual(['changed']);
    expect(drive.google.files.get(drive.energy)!.revisions).toHaveLength(2);
  });

  it('says it is not known whether a lesson was saved when its answer is lost and Drive cannot be asked in time, and then a change sent again is made once', async () => {
    const quick = await makeDrive({ seconds: 2 });
    try {
      const { revision } = await quick.store.read(quick.energy);
      quick.google.misbehave('upload', { lose: true }, { hang: true }, { hang: true }, { hang: true }, { hang: true });
      const refused = (await refusal(quick.store.replace(quick.energy, bytes('changed'), revision))) as Unavailable;
      expect(refused).toBeInstanceOf(Unavailable);
      expect(refused.message).toContain('It is not known whether Energy.op was saved');
      expect(refused.message).toContain('it can be sent again as it was');
      // It was saved: sent again with the same revision, it is refused, and the change is not made twice.
      expect(quick.contentsOf('Energy.op').map(text)).toEqual(['changed']);
      expect(((await refusal(quick.store.replace(quick.energy, bytes('changed twice'), revision))) as Error).message).toContain('is not that revision');
      expect(quick.google.files.get(quick.energy)!.revisions).toHaveLength(2);
    } finally {
      await quick.end();
    }
  });

  it('refuses a save when the lesson changes after it is looked at, as late as it can be, and says so when it changes later still', async () => {
    const { revision } = await drive.store.read(drive.energy);
    // Saved in the app while Drive was being asked where to send the lesson: seen in the last look, and refused.
    drive.google.misbehave('start', { before: () => drive.google.saveElsewhere(drive.energy, bytes('changed in the app')) });
    expect(((await refusal(drive.store.replace(drive.energy, bytes('from Claude'), revision))) as Error).message).toContain('Energy.op is not that revision');
    expect(drive.contentsOf('Energy.op').map(text)).toEqual(['changed in the app']);

    // Saved in the app after the last look, as the lesson was being sent: Drive takes no condition, so it is
    // saved over, and the caller is told where what the app saved is.
    const now = (await drive.store.read(drive.energy)).revision;
    drive.google.misbehave('upload', { before: () => drive.google.saveElsewhere(drive.energy, bytes('changed in the app again')) });
    const saved = await drive.store.replace(drive.energy, bytes('from Claude'), now);
    expect(drive.contentsOf('Energy.op').map(text)).toEqual(['from Claude']);
    expect(saved.note).toContain('Another save of Energy.op came in Drive at the same moment as this one');
    expect(saved.note).toContain('version history');
    expect(text(drive.google.files.get(drive.energy)!.revisions.at(-2)!.bytes)).toBe('changed in the app again');
  });

  it('asks Drive what a lesson is once saved or made if the answer to the saving does not say', async () => {
    drive.google.uploadAnswerFields = ['id', 'name'];
    const { revision } = await drive.store.read(drive.energy);
    const saved = await drive.store.replace(drive.energy, bytes('changed'), revision);
    expect(saved.revision).toBe((await drive.store.read(drive.energy)).revision);
    expect(saved.note).toBeUndefined();
    const made = await drive.store.create('Momentum.op', bytes('momentum'));
    expect(made.revision).toBe((await drive.store.read(made.id)).revision);
  });

  it('refuses a save Drive will not take, in plain words, and saves nothing', async () => {
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('upload', { status: 403, reason: 'storageQuotaExceeded' });
    expect(((await refusal(drive.store.replace(drive.energy, bytes('changed'), revision))) as Error).message).toBe(
      'The Google Drive the lessons are in is full, so Energy.op was not saved.',
    );
    expect(drive.contentsOf('Energy.op').map(text)).toEqual(['energy']);
  });

  it('says a save was not made as the Drive is full, and not to ask again, when Drive says so to a request after the first', async () => {
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('upload', { drop: true }, { status: 403, reason: 'storageQuotaExceeded' });
    const message = ((await refusal(drive.store.replace(drive.energy, bytes('changed'), revision))) as Error).message;
    expect(message).toBe('The Google Drive the lessons are in is full, so Energy.op was not saved.');
    expect(drive.contentsOf('Energy.op').map(text)).toEqual(['energy']);
  });

  it('says the sign-in file is the trouble, and how to put it right, when it cannot be used part way through a save', async () => {
    const { revision } = await drive.store.read(drive.energy);
    // The answer lost; then, before Drive is asked how it went, the token runs out and the sign-in is made readable by others.
    drive.google.misbehave('upload', { lose: true }, {
      before: () => {
        chmodSync(drive.signInFile, 0o644);
        drive.google.expireAccessTokens();
      },
    });
    const message = ((await refusal(drive.store.replace(drive.energy, bytes('changed'), revision))) as Error).message;
    expect(message).toContain('It is not known whether Energy.op was saved: the sign-in could not be used part way through saving it');
    expect(message).toContain('could be read or changed by someone other than you');
    expect(message).not.toContain('in time');
  });

  it('sends the caller to the list of lessons, when a lesson whose save was lost and not made was put in the bin meanwhile', async () => {
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('upload', { drop: true }, { status: 404, reason: 'notFound' });
    drive.google.misbehave('about', { slow: 0 }, { slow: 0 }, { before: () => (drive.google.files.get(drive.energy)!.trashed = true) });
    const message = ((await refusal(drive.store.replace(drive.energy, bytes('changed'), revision))) as Error).message;
    expect(message).toContain('the change was not saved');
    expect(message).toContain('Energy.op is no longer among the lessons');
    expect(message).toContain('list_lessons gives those there are');
    expect(message).not.toContain('Ask again');
  });

  it('sends the caller to the list of lessons, and says why, when a lesson whose save was lost has left the folder', async () => {
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('upload', { drop: true }, { status: 404, reason: 'notFound' });
    // The two looks before it is sent, and then the lesson is gone.
    drive.google.misbehave('about', { slow: 0 }, { slow: 0 }, { before: () => drive.google.files.delete(drive.energy) });
    const message = ((await refusal(drive.store.replace(drive.energy, bytes('changed'), revision))) as Error).message;
    expect(message).toContain('It is not known whether Energy.op was saved');
    expect(message).toContain('Energy.op is no longer among the lessons');
    expect(message).toContain('List the lessons to see');
    expect(message).not.toContain('in time');
    expect(message).not.toContain('Describe the lesson');
  });

  it('sends the rest of a lesson from the byte after the last that came, when Drive takes only part of it, and the lesson is whole', async () => {
    const { revision } = await drive.store.read(drive.energy);
    const sent = bytes('a change long enough to come in parts');
    drive.google.misbehave('upload', { partly: 5 }, { partly: 9 });
    const saved = await drive.store.replace(drive.energy, sent, revision);
    expect(saved.revision).toBe((await drive.store.read(drive.energy)).revision);
    expect(drive.contentsOf('Energy.op').map(text)).toEqual(['a change long enough to come in parts']);
    const size = sent.byteLength;
    expect(drive.google.asked.filter((each) => each.route === 'upload').map((each) => each.range)).toEqual([`bytes 0-${size - 1}/${size}`, `bytes 5-${size - 1}/${size}`, `bytes 14-${size - 1}/${size}`]);
  });

  it('asks how a save went when Drive says all of it has come and not that it was saved, and sends nothing that is not a range', async () => {
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('upload', { notYet: true });
    const saved = await drive.store.replace(drive.energy, bytes('changed'), revision);
    expect(drive.contentsOf('Energy.op').map(text)).toEqual(['changed']);
    expect(saved.revision).toBe((await drive.store.read(drive.energy)).revision);
    expect(drive.google.files.get(drive.energy)!.revisions).toHaveLength(2);
  });

  it('looks a lesson up by the id it has when the answer to saving it leaves the id out, and a new one by the id Drive gave out for it', async () => {
    drive.google.uploadAnswerFields = ['name'];
    const { revision } = await drive.store.read(drive.energy);
    expect((await drive.store.replace(drive.energy, bytes('changed'), revision)).revision).toBe((await drive.store.read(drive.energy)).revision);
    const made = await drive.store.create('Momentum.op', bytes('momentum'));
    expect(made.id).toBe(drive.google.named('Momentum.op', drive.lessons)[0]!.id);
    expect(drive.google.generated.has(made.id)).toBe(true);
  });

  it('makes a lesson with an id Drive gave out for it, and finds out by that id whether one whose answer was lost was made', async () => {
    drive.google.misbehave('upload', { lose: true }, { status: 404, reason: 'notFound' });
    const made = await drive.store.create('Momentum.op', bytes('momentum'));
    expect(drive.google.generated.has(made.id)).toBe(true);
    expect(drive.google.named('Momentum.op', drive.lessons).map((file) => file.id)).toEqual([made.id]);
  });

  it('takes no other file of the name and bytes for one it made whose answer was lost, and says it is not known whether it was made', async () => {
    drive.google.misbehave('upload', { drop: true }, { status: 404, reason: 'notFound' });
    // Looked at for the folder first; another writer's file of the name and bytes comes just before the lesson's own id is looked up.
    drive.google.misbehave('about', { slow: 0 }, { before: () => drive.google.file('Momentum.op', bytes('momentum'), { parent: drive.lessons }) });
    const refused = (await refusal(drive.store.create('Momentum.op', bytes('momentum')))) as Unavailable;
    expect(refused).toBeInstanceOf(Unavailable);
    // Drive may have made it under an id of its own, which the server cannot know.
    expect(refused.message).toContain('It is not known whether Momentum.op was made');
  });

  it('says it is not known whether a lesson was made, and how to find out, when what a lost answer left cannot be looked at', async () => {
    drive.google.misbehave('upload', { drop: true }, { status: 404, reason: 'notFound' });
    drive.google.misbehave('about', { slow: 0 }, { before: () => (drive.google.refreshTokens.clear(), drive.google.expireAccessTokens()) });
    const signedOut = (await refusal(drive.store.create('Momentum.op', bytes('momentum')))) as Unavailable;
    expect(signedOut.message).toContain("The server's sign-in to Google Drive was turned down");
    expect(signedOut.message).toContain('It is not known whether Momentum.op was made');
    expect(signedOut.message).toContain('List the lessons to see.');
    await writeSignIn(drive.signInFile, { clientId: drive.google.clientId, clientSecret: drive.google.clientSecret, refreshToken: drive.google.signedIn() });
    drive.google.misbehave('upload', { drop: true }, { status: 404, reason: 'notFound' });
    drive.google.misbehave('about', { slow: 0 }, ...Array.from({ length: 30 }, () => ({ status: 503 })));
    const unreached = (await refusal(drive.store.create('Waves.op', bytes('waves')))) as Unavailable;
    expect(unreached).toBeInstanceOf(Unavailable);
    expect(unreached.message).toContain('It is not known whether Waves.op was made');
  });

  it('asks again for what a lesson is when Drive does not yet say its MD5 just after it is saved', async () => {
    drive.google.uploadAnswerFields = ['id', 'name'];
    const { revision } = await drive.store.read(drive.energy);
    drive.google.md5Late = 2;
    const saved = await drive.store.replace(drive.energy, bytes('changed'), revision);
    expect(saved.revision).toBe((await drive.store.read(drive.energy)).revision);
  });

  it('finds out what Drive holds when the status of a lost save leaves out what the lesson now is', async () => {
    drive.google.statusAnswerFields = ['kind'];
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('upload', { lose: true });
    expect((await drive.store.replace(drive.energy, bytes('changed'), revision)).revision).toBe((await drive.store.read(drive.energy)).revision);
  });

  it('says a change was saved and then saved over when another save comes after it and before Drive is asked how it went', async () => {
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('upload', { lose: true }, { before: () => drive.google.saveElsewhere(drive.energy, bytes('changed in the app')) });
    const saved = await drive.store.replace(drive.energy, bytes('from Claude'), revision);
    expect(drive.contentsOf('Energy.op').map(text)).toEqual(['changed in the app']);
    expect(saved.note).toContain('This change was saved, and another save of Energy.op came in Drive just after it');
    // The revision given is that of what was sent, so that a change made from it, without describing the lesson again, is refused.
    expect(saved.revision).toBe(revisionOf('from Claude'));
    expect(saved.revision).not.toBe((await drive.store.read(drive.energy)).revision);
    await expect(drive.store.replace(drive.energy, bytes('more from Claude'), saved.revision)).rejects.toThrow('Energy.op is not that revision, so nothing was saved.');
  });

  it('says a change Drive said it saved was saved, and is saved over, when Drive gives no MD5 for it and another save comes before it is asked', async () => {
    drive.google.uploadAnswerFields = ['id', 'name'];
    const { revision } = await drive.store.read(drive.energy);
    // Looked at twice before it is sent; the look after it is saved finds another save come since, and its versions cannot be read.
    drive.google.misbehave('about', { slow: 0 }, { slow: 0 }, { before: () => drive.google.saveElsewhere(drive.energy, bytes('changed in the app')) });
    drive.google.misbehave('revisions', { status: 403, reason: 'insufficientPermissions' });
    const saved = await drive.store.replace(drive.energy, bytes('from Claude'), revision);
    expect(saved.note).toContain('This change was saved, and another save of Energy.op came in Drive just after it');
    expect(saved.revision).toBe(revisionOf('from Claude'));
  });

  it('does not take an old version that holds what was sent for the save, when the version it was sent to is not among those Drive lists', async () => {
    drive.google.saveElsewhere(drive.energy, bytes('newer'));
    const { revision } = await drive.store.read(drive.energy);
    drive.google.revisionsLeftOut.add(drive.google.files.get(drive.energy)!.revisions.at(-1)!.id);
    // Sends what the lesson held before, which is among its versions, and is not saved.
    drive.google.misbehave('upload', { drop: true }, { status: 404, reason: 'notFound' });
    const refused = (await refusal(drive.store.replace(drive.energy, bytes('energy'), revision))) as Unavailable;
    expect(refused).toBeInstanceOf(Unavailable);
    expect(refused.message).toContain('the change was not saved');
  });

  it('reads every page of a lesson\'s versions, and finds a save that came between on a later one', async () => {
    for (const each of ['one', 'two', 'three']) drive.google.saveElsewhere(drive.energy, bytes(each));
    drive.google.pageMost = 2;
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('upload', { before: () => drive.google.saveElsewhere(drive.energy, bytes('changed in the app')) });
    const saved = await drive.store.replace(drive.energy, bytes('from Claude'), revision);
    expect(saved.note).toContain('Another save of Energy.op came in Drive at the same moment as this one');
  });

  it('says it could not be found out whether another save came, when the versions run past the most pages read', async () => {
    for (let each = 0; each < 25; each += 1) drive.google.saveElsewhere(drive.energy, bytes(`save ${each}`));
    // Newest first, so that the pages read hold all a save needs, and the ones past them are left out unsaid.
    drive.google.revisionsBackwards = true;
    drive.google.pageMost = 1;
    const { revision } = await drive.store.read(drive.energy);
    const saved = await drive.store.replace(drive.energy, bytes('from Claude'), revision);
    expect(saved.note).toContain('It could not be found out whether another save of Energy.op came');
  });

  it('tells a save that came between from one that did not, in whatever order Drive lists the versions', async () => {
    drive.google.revisionsBackwards = true;
    const { revision } = await drive.store.read(drive.energy);
    expect((await drive.store.replace(drive.energy, bytes('changed'), revision)).note).toBeUndefined();
    drive.google.misbehave('upload', { before: () => drive.google.saveElsewhere(drive.energy, bytes('changed in the app')) });
    const saved = await drive.store.replace(drive.energy, bytes('from Claude'), (await drive.store.read(drive.energy)).revision);
    expect(saved.note).toContain('Another save of Energy.op came in Drive at the same moment as this one');
  });

  it('says the server must be signed in again, and that it is not known whether it was saved, when the sign-in is turned down part way through a save', async () => {
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('upload', { lose: true }, {
      before: () => {
        drive.google.refreshTokens.clear();
        drive.google.expireAccessTokens();
      },
    });
    const refused = (await refusal(drive.store.replace(drive.energy, bytes('changed'), revision))) as Unavailable;
    expect(refused).toBeInstanceOf(Unavailable);
    expect(refused.message).toContain("The server's sign-in to Google Drive was turned down");
    expect(refused.message).toContain('npm run mcp -- sign-in');
    expect(refused.message).toContain('It is not known whether Energy.op was saved');
  });

  it('says the server must be signed in again, and that it is not known whether it was saved, when the sign-in is turned down as it looks after a lost save', async () => {
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('upload', { drop: true }, { status: 404, reason: 'notFound' });
    // Looked at twice before it is sent; the sign-in is turned down as it is looked at after.
    drive.google.misbehave('about', { slow: 0 }, { slow: 0 }, { before: () => (drive.google.refreshTokens.clear(), drive.google.expireAccessTokens()) });
    const refused = (await refusal(drive.store.replace(drive.energy, bytes('changed'), revision))) as Unavailable;
    expect(refused).toBeInstanceOf(Unavailable);
    expect(refused.message).toContain("The server's sign-in to Google Drive was turned down");
    expect(refused.message).toContain('It is not known whether Energy.op was saved');
  });

  it('says a change Drive said it saved was saved, and that the server must be signed in again, when the sign-in is turned down as it asks what the lesson then is', async () => {
    drive.google.uploadAnswerFields = ['id', 'name'];
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('about', { slow: 0 }, { slow: 0 }, { before: () => (drive.google.refreshTokens.clear(), drive.google.expireAccessTokens()) });
    // Saved, as Drive said: the call has done what it was for.
    const saved = await drive.store.replace(drive.energy, bytes('changed'), revision);
    expect(saved.revision).toBe(revisionOf('changed'));
    expect(saved.note).toContain("The server's sign-in to Google Drive was turned down");
    expect(saved.note).toContain('The change to Energy.op was saved, but what Drive held once it was could not be looked at');
    expect(drive.contentsOf('Energy.op').map(text)).toEqual(['changed']);
  });

  it('says the server must be signed in again, and that it is not known whether it was saved, when Drive turns down even a token got anew part way through a save', async () => {
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('upload', { drop: true }, { status: 401, reason: 'authError' }, { status: 401, reason: 'authError' });
    const refused = (await refusal(drive.store.replace(drive.energy, bytes('changed'), revision))) as Unavailable;
    expect(refused).toBeInstanceOf(Unavailable);
    expect(refused.message).toContain('npm run mcp -- sign-in');
    expect(refused.message).toContain('It is not known whether Energy.op was saved');
  });

  it('finds out whether a lesson was saved when Drive forgets where it was being sent, and says which', async () => {
    const { revision } = await drive.store.read(drive.energy);
    // Saved, its answer lost, and its address forgotten when it is asked after.
    drive.google.misbehave('upload', { lose: true }, { status: 404, reason: 'notFound' });
    const saved = await drive.store.replace(drive.energy, bytes('changed'), revision);
    expect(saved.revision).toBe((await drive.store.read(drive.energy)).revision);
    // Not saved: the connection closed before any of it was taken, and the address forgotten.
    drive.google.misbehave('upload', { drop: true }, { status: 404, reason: 'notFound' });
    const refused = (await refusal(drive.store.replace(drive.energy, bytes('changed again'), saved.revision))) as Error;
    expect(refused).toBeInstanceOf(Unavailable);
    expect(refused.message).toBe('Google Drive lost what was being sent to save Energy.op, and the lesson does not hold it, so the change was not saved. Ask again.');
    expect(drive.contentsOf('Energy.op').map(text)).toEqual(['changed']);
  });

  it('lists nothing from its folder once the folder is in the bin or can no longer be seen, and makes nothing there', async () => {
    await drive.store.list();
    drive.google.files.get(drive.lessons)!.trashed = true;
    expect(((await refusal(drive.store.list())) as Error).message).toContain('is in the trash');
    expect(((await refusal(drive.store.create('Momentum.op', bytes('momentum')))) as Error).message).toContain('is in the trash');
    drive.google.files.get(drive.lessons)!.trashed = false;
    drive.google.files.get(drive.lessons)!.visible = false;
    expect(((await refusal(drive.store.list())) as Error).message).toContain('The server cannot see the Google Drive folder');
    expect(drive.google.named('Momentum.op', drive.lessons)).toEqual([]);
  });

  it('keeps no lessons in a shared drive, and says so in plain words', async () => {
    const shared = drive.google.folder('openPresent', { driveId: 'shared-drive-1' });
    const store = DriveStore.on({ folder: shared, access: new GoogleAccess(drive.signInFile, drive.google.endpoints, 20), drive: drive.google.endpoints.drive, seconds: 10, maxBytes: 1024 });
    const refused = (await refusal(store.checkFolder())) as Error;
    expect(refused).toBeInstanceOf(UsageError);
    expect(refused.message).toContain('is in a shared drive');
  });

  it('says nothing of the client secret or any token in what it refuses, logs or tells, whatever goes wrong', async () => {
    const told: string[] = [];
    const tell = (error: unknown): void => {
      told.push(error instanceof Error ? error.message : String(error), error instanceof Unavailable ? error.detail : '');
    };
    const { revision } = await drive.store.read(drive.energy);
    drive.google.misbehave('upload', { lose: true }, { before: () => drive.google.saveElsewhere(drive.energy, bytes('changed in the app')) });
    told.push((await drive.store.replace(drive.energy, bytes('from Claude'), revision)).note ?? '');
    drive.google.misbehave('list', ...Array.from({ length: 30 }, () => ({ status: 503 })));
    tell(await refusal(drive.store.list()));
    drive.google.behave('list');
    drive.google.misbehave('media', { redirect: `https://download.example.test/?access_token=${drive.google.issued.at(-1)}` });
    tell(await refusal(drive.store.read(drive.energy)));
    const now = (await drive.store.read(drive.energy)).revision;
    drive.google.misbehave('upload', { lose: true }, { before: () => (drive.google.refreshTokens.clear(), drive.google.expireAccessTokens()) });
    tell(await refusal(drive.store.replace(drive.energy, bytes('again'), now)));
    tell(await refusal(drive.store.list()));
    expect(told.filter((each) => each !== '').length).toBeGreaterThan(5);
    expect(drive.google.secretsIn(told.join('\n'))).toEqual([]);
  });

  it('follows no download Drive sends on to another address, and logs where it was sent', async () => {
    drive.google.misbehave('media', { redirect: 'https://download.example.test/secret/path?token=x' });
    const refused = (await refusal(drive.store.read(drive.energy))) as Error;
    expect(refused).not.toBeInstanceOf(UsageError);
    expect(refused.message).toContain('download.example.test');
    expect(refused.message).not.toContain('secret/path');
    expect(refused.message).not.toContain('token=x');
  });

  it('makes a lesson in its folder whose answer is lost once, finding out from Drive that it was made', async () => {
    drive.google.misbehave('upload', { lose: true });
    const made = await drive.store.create('Momentum.op', bytes('momentum'));
    expect(drive.google.named('Momentum.op', drive.lessons)).toHaveLength(1);
    expect(drive.google.files.get(made.id)!.parents).toEqual([drive.lessons]);
    expect(text((await drive.store.read(made.id)).bytes)).toBe('momentum');
  });

  it('says so when another lesson of the name is made at the same moment as one it makes, and keeps both', async () => {
    drive.google.misbehave('upload', { before: () => drive.google.file('Momentum.op', bytes('the app'), { parent: drive.lessons }) });
    const made = await drive.store.create('Momentum.op', bytes('momentum'));
    expect(made.note).toContain('Another lesson called Momentum.op was made in the folder at the same moment as this one. Both are kept');
    expect(drive.contentsOf('Momentum.op').map(text).sort()).toEqual(['momentum', 'the app']);
  });
});
