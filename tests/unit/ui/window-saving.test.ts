import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readLessonFile, writeLessonFile } from '../../../src/format';
import type { LessonFile } from '../../../src/format';
import { CORE_SETTINGS } from '../../../src/settings/core';
import { contentHash } from '../../../src/addons/drive-link/drive';
import type { DriveFile, Fetch } from '../../../src/addons/drive-link/drive';
import { keepToken } from '../../../src/addons/drive-link/kept';
import { LessonInDrive } from '../../../src/addons/drive-link/lesson-in-drive';
import { SAVE_AS } from '../../../src/addons/drive-link/telling';
import { FilesOnThisMac, SLOW_AFTER } from '../../../src/storage/disk';
import { Autosaver } from '../../../src/ui/autosaver';
import type { Elsewhere, NewPlace } from '../../../src/ui/elsewhere';
import { Files } from '../../../src/ui/files';
import { Session } from '../../../src/ui/session.svelte';
import { Settings } from '../../../src/ui/settings.svelte';
import { measureText } from '../../helpers/editing';
import { answer, fakeTab } from '../addons/drive-link/stand-ins';
import type { Answer } from '../addons/drive-link/stand-ins';
import { aStep, firstWrongOf, seeds } from '../saving/runs';
import { play } from '../saving/world';
import type { Asked, Lesson, Place, Step, Window } from '../saving/world';
import { browser, fileOf, handleTo } from './this-mac';
import type { Disk, MacFile } from './this-mac';

/**
 * The app's own saving, played at random in the world the rule of saving is played in, against the same
 * checker (`../saving/world.ts`). The rule is held to its contract by a test of its own. This is the test that
 * what carries the rule out keeps the contract too, where the rule cannot see: in how a place comes to be one
 * place.
 *
 * What is real here is the session, the File menu's actions (`Files`), the code that reaches the disk
 * (`src/storage/disk.ts`), and what decides when the lesson is stored in the browser and brings it back
 * (`Autosaver`). What stands in is the browser's Open and Save windows and its handles to files, which are a
 * new handle each time a file is come by, so that only the browser can say two are one file; and the app's
 * own code that reads and writes the browser's storage (`src/storage/autosave.ts`), in whose place is a
 * plain stand-in that holds one lesson (`this-mac.ts`). So that code is not held here: the app's tests hold it. The world is told of
 * every write by the FILE it is to, whichever handle it was made through, and of where the lesson that was
 * written stood, as read from the bytes.
 *
 * A window is reloaded with no warning, so it comes back with what was last stored. A change to the lesson is
 * taken to have been stored, as it is after the app's short wait. What a save changes is stored only if the
 * session has it stored at once, as the rule says: so a save whose record was not stored is found out.
 *
 * In one of the runs the add-on's places are Drive files, kept by the Drive add-on's own code. There a file is
 * a new thing each time it is opened, as a handle is, and what makes it one place is that code.
 */

vi.mock('../../../src/storage/autosave', async () => ({ Autosave: (await import('./this-mac')).Autosave }));

// What the app writes down for whoever mends it, of a window that could not be shown, is not this test's.
beforeAll(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));

// Time passes only when the test says: the short wait before a lesson is stored, and the long one before a write is said to be slow.
beforeAll(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));

/** An error written for the teacher, as an add-on's are. */
const forTeacher = (message: string, advice: string): Error => Object.assign(new Error(message), { advice });

/** How many of the browser's own hashings are under way. A hashing ends in a turn of its own, which a test must wait for. */
let hashing = 0;
beforeAll(() => {
  const digest = crypto.subtle.digest.bind(crypto.subtle);
  vi.spyOn(crypto.subtle, 'digest').mockImplementation(async (...asked) => {
    hashing += 1;
    try {
      return await digest(...asked);
    } finally {
      hashing -= 1;
    }
  });
});

/** A place of the add-on's, as the world calls it, for the name its lesson has there. */
const keyOf = (elsewhere: Elsewhere): string => elsewhere.name.replace(/\.op$/, '');

/**
 * The app's window, as the world plays one.
 *
 * @param keepsNew whether an add-on that keeps new lessons is on: Save on a lesson kept nowhere then goes to it
 * @param inDrive whether the add-on's places are Drive files, kept by the Drive add-on's own code for a lesson
 *   in Drive (`LessonInDrive`), with a Drive of the test's own behind it. A file is then a new thing each time
 *   it is opened, and only that code makes it one place. Otherwise each place is a plain stand-in.
 */
function app(keepsNew: boolean, inDrive = false) {
  return (first: Lesson, _kept: Place | null, _saved: boolean, asked: Asked): Window => {
    browser.stored = null;
    /** Each lesson the world has put in the window, by a mark the session writes into every file of it, and how many changes it was opened with. */
    const lessons = new Map<string, { lesson: Lesson; changedBefore: number }>();
    const mark = (lesson: Lesson): string => {
      const id = `p${1000 + lessons.size}`;
      lessons.set(id, { lesson, changedBefore: 0 });
      return id;
    };
    let tokens = 0;
    const ends = new Map<number, (how: { worked: true } | { worked: false; message: string; advice: string }) => void>();
    const asks = new Map<number, (place: Place | null, cannot?: string) => void>();
    /** Sends a write to the world, saying which lesson was written and where it stood, as read from what was written. It ends as the world then says. */
    const written = (to: Place, bytes: Uint8Array): Promise<void> =>
      new Promise((works, fails) => {
        const token = (tokens += 1);
        ends.set(token, (how) => (how.worked ? works() : fails(forTeacher(how.message, how.advice))));
        const { pages } = readLessonFile(bytes).lesson;
        const { lesson, changedBefore } = lessons.get(pages[0]!.id)!;
        // Each change the world makes is one more page.
        asked.write(token, to, lesson, pages.length - 1 - changedBefore);
      });
    const asking = <T>(how: 'save-as' | 'save-new', given: (place: Place) => T): Promise<T | null> =>
      new Promise((answer, fails) => {
        const token = (tokens += 1);
        // A window that cannot be shown fails in a way of its own, which is not the way of one that was closed.
        asks.set(token, (place, cannot) => (cannot ? fails(new TypeError('The window could not be shown.')) : answer(place === null ? null : given(place))));
        asked.ask(token, how);
      });

    // ---- The Mac, and the browser's windows on it ----
    const macFiles = new Map<string, MacFile>();
    const macFile = (name: string): MacFile => macFiles.get(name) ?? (macFiles.set(name, { name }), macFiles.get(name)!);
    /** The file the Open window is next to give, and what is in it. */
    let opening: { file: MacFile; bytes: Uint8Array } | null = null;
    const disk: Disk = { written: (file, bytes) => written(file.name, bytes), read: () => opening!.bytes };
    vi.stubGlobal('window', {
      confirm: () => true,
      showOpenFilePicker: async () => [handleTo(opening!.file, disk)],
      // Closed without a choice, Chrome's Save window fails in this way.
      showSaveFilePicker: async () => (await asking('save-as', (to) => handleTo(macFile(to as string), disk))) ?? Promise.reject(new DOMException('', 'AbortError')),
    });

    // ---- Google Drive: its files, by ID, and what it answers the add-on ----
    const driveFiles = new Map<string, { key: string; revision: number; sha256: string | null }>();
    const idFor = (key: string): string => key.replace(/[^A-Za-z0-9]/g, '-');
    const driveFile = (key: string): DriveFile => {
      const id = idFor(key);
      if (!driveFiles.has(id)) driveFiles.set(id, { key, revision: 1, sha256: null });
      const { revision, sha256 } = driveFiles.get(id)!;
      return { id, name: `${key}.op`, mimeType: 'application/octet-stream', revision: `rev-${revision}`, canEdit: true, trashed: false, sha256 };
    };
    const driveSays = (key: string): Answer => {
      const { id, name, mimeType, revision, sha256 } = driveFile(key);
      return answer(200, { id, name, mimeType, headRevisionId: revision, sha256Checksum: sha256 });
    };
    /** Drive takes a file when the world says the write has ended, and is not reached at all when the world says it failed. */
    const drive: Fetch = async (url, init) => {
      const { key } = driveFiles.get(/\/(Drive-[A-Za-z0-9-]+)(\?|$)/.exec(url)![1]!)!;
      if (init?.method === undefined) return driveSays(key);
      if (init.method === 'PATCH') return answer(200, {}, { Location: `https://upload.example/${idFor(key)}` });
      const bytes = init.body as Uint8Array;
      await written(key, bytes);
      Object.assign(driveFiles.get(idFor(key))!, { revision: driveFiles.get(idFor(key))!.revision + 1, sha256: await contentHash(bytes) });
      return driveSays(key);
    };

    // ---- An add-on's places ----
    /** The Drive add-on's own keeping of a lesson in a Drive file, for the page as it is loaded now. */
    let lessonInDrive!: LessonInDrive;
    const places = new Map<string, Elsewhere>();
    const placeCalled = (key: string): Elsewhere => {
      // Each time, the file as Drive now has it: that it is the one place is the add-on's to see to.
      if (inDrive) return lessonInDrive.keptIn(driveFile(key));
      if (!places.has(key)) places.set(key, { name: key, kept: { by: 'an-add-on', where: key }, save: (bytes) => written(key, bytes) });
      return places.get(key)!;
    };
    const newPlace = (to: Place): NewPlace => {
      const { as } = to as { as: string };
      return { name: inDrive ? `${as}.op` : as, make: async (bytes) => (await written(to, bytes), { place: placeCalled(as) }) };
    };

    // ---- The window ----
    let session!: Session;
    let files!: Files;
    let autosaver!: Autosaver;
    /** Whatever the window was last told to do that takes turns of its own. */
    let doing: Promise<unknown> = Promise.resolve();
    /** A window as the app makes one as its page loads: `App.svelte`. */
    const load = (): Promise<void> => {
      session = new Session({ measureText, settings: new Settings(CORE_SETTINGS, () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} })) });
      const onThisMac = new FilesOnThisMac();
      files = new Files(session, onThisMac);
      autosaver = new Autosaver(session, onThisMac);
      session.whenSaved(() => void autosaver.flush());
      if (keepsNew) session.offerToKeepNew(() => asking('save-new', newPlace));
      if (inDrive) {
        // Signed in, and answering OK to whatever the add-on asks: what it asks, and when, is held by its own tests.
        const tab = Object.assign(fakeTab(), { confirm: () => true });
        keepToken(tab, 'a-token', 3600);
        const choosing = { chooseLesson: async () => null, chooseFolder: async () => null };
        lessonInDrive = new LessonInDrive({ session, keepLesson: () => autosaver.keep(), addFileMenuItem: () => () => {}, tab, drive, choosing, stopped: () => false });
      }
      // The lesson is stored when the test says, and not by the app's short wait. The page that was here before, and whatever it was waiting on, is gone.
      return autosaver.start(() => false).then(() => void vi.clearAllTimers());
    };
    const put = (lessonFile: LessonFile, kept: Place | null, isSaved: boolean): void => {
      const where = kept === null ? null : (kept as string);
      if (where === null) return session.open(lessonFile, { unsaved: true });
      // As an add-on opens a lesson from a place of its own.
      if (where.startsWith('Drive')) return session.open(lessonFile, { elsewhere: placeCalled(where), readOnly: false, unsaved: !isSaved });
      // As the teacher opens a file with File > Open. It opens as it is in the file: one that is to have changes is changed once.
      opening = { file: macFile(where), bytes: writeLessonFile(lessonFile) };
      doing = files.open().then(() => {
        if (isSaved) return;
        lessons.get(lessonFile.lesson.pages[0]!.id)!.changedBefore = 1;
        session.duplicatePage();
      });
    };
    const opened = (lesson: Lesson, kept: Place | null, isSaved: boolean): void => {
      const pages = session.lesson.pages.slice(0, 1).map((page) => ({ ...page, id: mark(lesson) }));
      put({ lesson: { ...session.lesson, title: lesson.name, pages }, assets: new Map() }, kept, isSaved);
    };
    /**
     * The page is loaded again, with no warning: nothing is stored as it goes. The lesson comes back from the
     * browser's storage as it was last stored there, with a handle to its file that is not the one the window
     * had. An add-on that is on takes the lesson up again, as it starts, if the lesson says it is that add-on's.
     */
    const reload = async (): Promise<void> => {
      const was = { lessonFile: { lesson: session.lesson, assets: session.assets }, elsewhere: session.elsewhere };
      await load();
      if (browser.stored === null) {
        // Nothing is stored of a lesson that is saved and in no file on this Mac: one an add-on keeps, which opens it again, as it is kept.
        if (!was.elsewhere) throw new Error('A lesson that nothing keeps was not stored, and is lost.');
        session.open(was.lessonFile, { elsewhere: placeCalled(keyOf(was.elsewhere)), readOnly: false });
      } else if (was.elsewhere) takeUp();
    };
    /** The add-on takes up the lesson in the window, if the lesson says it is the add-on's and nothing keeps it. */
    const takeUp = (): void => {
      if (inDrive) return lessonInDrive.takeUp();
      if (session.keptElsewhere && !session.file && !session.elsewhere) session.keepElsewhere(placeCalled(session.keptElsewhere.where as string));
    };
    /** True once something has been done that the app stores after its short wait, which is taken to be over before the next thing happens. */
    let toStore = false;
    const storing = <Args extends unknown[]>(does: (...args: Args) => void) => (...args: Args): void => {
      toStore = true;
      does(...args);
    };

    // The first lesson is stored once the page has loaded, as after the app's short wait.
    doing = load().then(() => autosaver.flush());
    opened(first, null, false);
    return {
      press: (what) => (what === 'save' ? files.save() : what === 'save-as' ? files.saveAs() : session.saveNew()),
      choose: (token, to, _at, cannot) => asks.get(token)!(to, cannot),
      // Only Chrome's Save window: an add-on that cannot ask tells the teacher itself.
      cannotBeAsked: (how) => how === 'save-as',
      end: (token, how) => ends.get(token)!(how),
      open: storing(opened),
      letGo: storing((from) => (inDrive ? lessonInDrive.letGo() : session.leaveElsewhere(placeCalled(from as string)))),
      takeUp: storing(takeUp),
      wordsOnLettingGo: (place) => (inDrive ? `“${place as string}” in this window is no longer kept in Google Drive. Its file in Drive is as it was last saved. Save will ask where to keep this lesson.` : null),
      wordsOfFailure: (place) => (inDrive && typeof place === 'string' && place.startsWith('Drive') ? [`“${place}.op” could not be saved to Google Drive: Google Drive could not be reached.`, SAVE_AS] : null),
      dismiss: () => session.dismissNotice(),
      // The place a notice is of is the session's own name for where the lesson is kept.
      say: (text, about) => session.showNotice(text, { passing: about?.passing, saveTo: about?.saveTo === undefined ? undefined : (session.file ?? session.elsewhere ?? undefined) }),
      // Long enough for a write to this Mac to be said to be taking long.
      timePasses: () => vi.advanceTimersByTime(SLOW_AFTER),
      reload: () => void (doing = doing.then(reload)),
      changed: storing((what) => (what === 'edit' ? session.duplicatePage() : session.undo())),
      settled: async () => {
        await doing;
        do await new Promise((turn) => setImmediate(turn));
        while (hashing > 0);
        await new Promise((turn) => setImmediate(turn));
        // What a save changes is stored only as the rule of saving says to store it: `Session.whenSaved`.
        if (toStore) await autosaver.flush();
        toStore = false;
      },
      get kept() {
        return session.file ? fileOf(session.file).name : session.elsewhere ? keyOf(session.elsewhere) : null;
      },
      saved: () => !session.isDirty,
      get notice() {
        return session.notice;
      },
    };
  };
}

describe('the app’s own saving, played at random in the world the rule of saving is played in', () => {
  const playedFrom = seeds();
  /** @param waits whether time passes. It does not where the places are Drive's: Drive's own limits on silence are not the world's to play. */
  const stepFor = (keepsNew: boolean, waits = true) => (random: () => number): Step => {
    for (;;) {
      const step = aStep(random);
      if (!keepsNew && (step.a === 'save-new' || (step.a === 'choose' && step.place === 'new'))) continue;
      if (!waits && step.a === 'wait') continue;
      return step;
    }
  };

  it('keeps the contract through three thousand runs, with an add-on that keeps new lessons', async () => {
    expect(await firstWrongOf(playedFrom, 3000, (steps) => play(steps, app(true)), stepFor(true))).toBeNull();
  }, 120_000 * playedFrom.length);

  it('keeps the contract through three thousand runs, with no add-on, so that Save on a lesson kept nowhere asks for a file', async () => {
    expect(await firstWrongOf(playedFrom, 3000, (steps) => play(steps, app(false)), stepFor(false))).toBeNull();
  }, 120_000 * playedFrom.length);

  it('keeps the contract through two thousand runs, with the Drive add-on’s own keeping of a lesson in a Drive file, which is a new thing each time it is opened', async () => {
    expect(await firstWrongOf(playedFrom, 2000, (steps) => play(steps, app(true, true)), stepFor(true, false))).toBeNull();
  }, 120_000 * playedFrom.length);

  it('keeps it through: a Drive file opened as a lesson while the lesson before is still being sent to it, and saved: the two saves follow one another', async () => {
    const steps: Step[] = [{ a: 'open', kept: 2, saved: true }, { a: 'edit' }, { a: 'save' }, { a: 'open', kept: 2, saved: true }, { a: 'edit' }, { a: 'save' }, { a: 'end', which: 0, worked: true }, { a: 'end', which: 0, worked: true }];
    expect(await play(steps, app(true, true))).toBeNull();
  });

  it('keeps it through: Save to Drive, and the add-on turned off while the lesson is sent: what is said of that is still said once the save has landed', async () => {
    const steps: Step[] = [{ a: 'open', kept: 2, saved: true }, { a: 'edit' }, { a: 'save' }, { a: 'let-go' }, { a: 'end', which: 0, worked: true }];
    expect(await play(steps, app(true, true))).toBeNull();
  });

  it('keeps it through: a lesson that came back with its file as the window was reloaded, saved with Save As to that same file, and with Save while that is still being written', async () => {
    const steps: Step[] = [{ a: 'open', kept: 0, saved: true }, { a: 'edit' }, { a: 'reload', lands: false }, { a: 'save-as' }, { a: 'choose', which: 0, place: 0 }, { a: 'edit' }, { a: 'save' }, { a: 'end', which: 0, worked: true }, { a: 'end', which: 0, worked: true }];
    expect(await play(steps, app(false))).toBeNull();
  });
});

describe('the Save window, as the File menu asks for it', () => {
  /** A window whose Save window does this, or that has none. */
  const windowWith = (showSaveFilePicker?: (options: object) => Promise<FileSystemFileHandle>): { session: Session; files: Files } => {
    vi.stubGlobal('window', { showSaveFilePicker });
    const session = new Session({ measureText, settings: new Settings(CORE_SETTINGS, () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} })) });
    return { session, files: new Files(session, new FilesOnThisMac()) };
  };
  const soon = (): Promise<void> => new Promise((turn) => setImmediate(turn));

  it('offers the lesson’s name as the file’s; closed without a choice, it saves nothing and says nothing, and the next Save asks again', async () => {
    const shown: object[] = [];
    const { session, files } = windowWith((options) => (shown.push(options), Promise.reject(new DOMException('The user aborted a request.', 'AbortError'))));
    files.save();
    await soon();
    expect(shown).toMatchObject([{ suggestedName: 'Untitled Lesson.op', startIn: 'documents' }]);
    expect([session.notice, session.isDirty, session.file]).toEqual([null, false, null]);
    files.saveAs();
    await soon();
    expect(shown).toHaveLength(2);
  });

  it('opens beside the lesson’s own file, once the lesson is kept in one', async () => {
    const shown: Array<{ startIn?: unknown }> = [];
    const disk: Disk = { written: async () => {}, read: () => new Uint8Array() };
    const { session, files } = windowWith(async (options) => (shown.push(options), handleTo({ name: 'Cells.op' }, disk)));
    files.save();
    await soon();
    const kept = session.file;
    expect(kept).not.toBeNull();
    files.saveAs();
    await soon();
    expect(shown[1]!.startIn).toBe(kept);
  });

  it('that could not be shown is said, and nothing is saved', async () => {
    const { session, files } = windowWith(() => Promise.reject(new TypeError('The window could not be shown.')));
    const logged = console.error;
    console.error = () => {};
    files.saveAs();
    await soon();
    console.error = logged;
    expect([session.notice, session.file]).toEqual(['The Save window could not be shown, so that save was not made.', null]);
  });

  it('in a browser that has none says that Google Chrome is needed', async () => {
    const { session, files } = windowWith();
    files.save();
    await soon();
    expect(session.notice).toBe('Opening and saving lesson files needs Google Chrome.');
  });
});
