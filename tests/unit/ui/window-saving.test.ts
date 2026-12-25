import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readLessonFile, writeLessonFile } from '../../../src/format';
import type { LessonFile } from '../../../src/format';
import { CORE_SETTINGS } from '../../../src/settings/core';
import { FilesOnThisMac, SLOW_AFTER } from '../../../src/storage/disk';
import { Autosaver } from '../../../src/ui/autosaver';
import type { Elsewhere, NewPlace } from '../../../src/ui/elsewhere';
import { Files } from '../../../src/ui/files';
import { Session } from '../../../src/ui/session.svelte';
import { Settings } from '../../../src/ui/settings.svelte';
import { measureText } from '../../helpers/editing';
import { aStep, firstWrong } from '../saving/runs';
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
 * (`src/storage/disk.ts`), and what stores the lesson in the browser and brings it back (`Autosaver`). What
 * stands in is the browser: its Open and Save windows, its handles to files, which are a new handle each time
 * a file is come by, so that only the browser can say two are one file, and its storage. The world is told of
 * every write by the FILE it is to, whichever handle it was made through, and of where the lesson that was
 * written stood, as read from the bytes.
 *
 * A window is reloaded with no warning, so it comes back with what was last stored. A change to the lesson is
 * taken to have been stored, as it is after the app's short wait. What a save changes is stored only if the
 * session has it stored at once, as the rule says: so a save whose record was not stored is found out.
 */

vi.mock('../../../src/storage/autosave', async () => ({ Autosave: (await import('./this-mac')).Autosave }));

// Time passes only when the test says: the short wait before a lesson is stored, and the long one before a write is said to be slow.
beforeAll(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));

/** An error written for the teacher, as an add-on's are. */
const forTeacher = (message: string, advice: string): Error => Object.assign(new Error(message), { advice });

/**
 * The app's window, as the world plays one.
 *
 * @param keepsNew whether an add-on that keeps new lessons is on: Save on a lesson kept nowhere then goes to it
 */
function app(keepsNew: boolean) {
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
    const asks = new Map<number, (place: Place | null) => void>();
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
      new Promise((answer) => {
        const token = (tokens += 1);
        asks.set(token, (place) => answer(place === null ? null : given(place)));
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

    // ---- An add-on's places ----
    const places = new Map<string, Elsewhere>();
    const placeCalled = (key: string): Elsewhere => {
      if (!places.has(key)) places.set(key, { name: key, kept: { by: 'an-add-on', where: key }, save: (bytes) => written(key, bytes) });
      return places.get(key)!;
    };
    const newPlace = (to: Place): NewPlace => {
      const { as } = to as { as: string };
      return { name: as, make: async (bytes) => (await written(to, bytes), { place: placeCalled(as) }) };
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
      const was = { lessonFile: { lesson: session.lesson, assets: session.assets }, elsewhere: session.elsewhere, said: session.keptElsewhere };
      await load();
      if (browser.stored === null) {
        // Nothing is stored of a lesson that is saved and in no file on this Mac. Whatever keeps it opens it again, as it is kept.
        session.open(was.lessonFile, was.elsewhere ? { elsewhere: was.elsewhere, readOnly: false } : { keptElsewhere: was.said });
      } else if (was.elsewhere && session.keptElsewhere && !session.file) session.keepElsewhere(placeCalled(session.keptElsewhere.where as string));
    };
    /** True once something has been done that the app stores after its short wait, which is taken to be over before the next thing happens. */
    let toStore = false;
    const storing = <Args extends unknown[]>(does: (...args: Args) => void) => (...args: Args): void => {
      toStore = true;
      does(...args);
    };

    doing = load();
    opened(first, null, false);
    return {
      press: (what) => (what === 'save' ? files.save() : what === 'save-as' ? files.saveAs() : session.saveNew()),
      choose: (token, to) => asks.get(token)!(to),
      end: (token, how) => ends.get(token)!(how),
      open: storing(opened),
      letGo: storing((from) => session.leaveElsewhere(placeCalled(from as string))),
      takeUp: storing((to) => session.keepElsewhere(placeCalled(to as string))),
      dismiss: () => session.dismissNotice(),
      timePasses: () => vi.advanceTimersByTime(SLOW_AFTER),
      reload: () => void (doing = reload()),
      changed: storing((what) => (what === 'edit' ? session.duplicatePage() : session.undo())),
      settled: async () => {
        await doing;
        await new Promise((turn) => setImmediate(turn));
        // What a save changes is stored only as the rule of saving says to store it: `Session.whenSaved`.
        if (toStore) await autosaver.flush();
        toStore = false;
      },
      get kept() {
        return session.file ? fileOf(session.file).name : (session.elsewhere?.name ?? null);
      },
      saved: () => !session.isDirty,
      get notice() {
        return session.notice;
      },
    };
  };
}

describe('the app’s own saving, played at random in the world the rule of saving is played in', () => {
  const stepFor = (keepsNew: boolean) => (random: () => number): Step => {
    for (;;) {
      const step = aStep(random);
      if (!keepsNew && (step.a === 'save-new' || (step.a === 'choose' && step.place === 'new'))) continue;
      return step;
    }
  };

  it('keeps the contract through three thousand runs, with an add-on that keeps new lessons', async () => {
    expect(await firstWrong(3000, 20261225, (steps) => play(steps, app(true)), stepFor(true))).toBeNull();
  }, 120_000);

  it('keeps the contract through three thousand runs, with no add-on, so that Save on a lesson kept nowhere asks for a file', async () => {
    expect(await firstWrong(3000, 20261226, (steps) => play(steps, app(false)), stepFor(false))).toBeNull();
  }, 120_000);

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

  it('that could not be shown is said, and nothing is saved', async () => {
    const { session, files } = windowWith(() => Promise.reject(new TypeError('The window could not be shown.')));
    const logged = console.error;
    console.error = () => {};
    files.saveAs();
    await soon();
    console.error = logged;
    expect([session.notice, session.file]).toEqual(['This lesson could not be saved.', null]);
  });

  it('in a browser that has none says that Google Chrome is needed', async () => {
    const { session, files } = windowWith();
    files.save();
    await soon();
    expect(session.notice).toBe('Opening and saving lesson files needs Google Chrome.');
  });
});
