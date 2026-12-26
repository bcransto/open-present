import { beforeAll, vi } from 'vitest';
import { readLessonFile, writeLessonFile } from '../../../src/format';
import type { LessonFile } from '../../../src/format';
import { NOT_OF_KEEPING } from '../../../src/saving/rule';
import { CORE_SETTINGS } from '../../../src/settings/core';
import { FilesOnThisMac, SLOW_AFTER } from '../../../src/storage/disk';
import { Autosaver } from '../../../src/ui/autosaver';
import type { Elsewhere, KeepNew, NewPlace } from '../../../src/ui/elsewhere';
import { Files } from '../../../src/ui/files';
import { Session } from '../../../src/ui/session.svelte';
import { Settings } from '../../../src/ui/settings.svelte';
import { measureText } from '../../helpers/editing';
import { aStep } from '../saving/runs';
import { ONCE_GONE } from '../saving/world';
import type { Asked, ComesBack, Lesson, Place, Step, Window, WordsOnMaking } from '../saving/world';
import { blank, browser, fileOf, forTeacher, handleTo } from './this-mac';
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
 * plain stand-in that holds one lesson, and those left when a new one was begun (`this-mac.ts`). So that code is not held here: the app's tests hold it. The world is told of
 * every write by the FILE it is to, whichever handle it was made through, and of where the lesson that was
 * written stood, as read from the bytes.
 *
 * A window is reloaded with no warning, so it comes back with what was last stored. A change to the lesson is
 * taken to have been stored, as it is after the app's short wait. What a save changes is stored only if the
 * session has it stored at once, as the rule says: so a save whose record was not stored is found out.
 *
 * An add-on's places are plain stand-ins here. An add-on that keeps lessons with code of its own gives that code
 * instead (`AddonPlaces`), and its own tests play this window with it: nothing here knows any add-on.
 */

/**
 * Does what every test file that plays this window needs done before its tests. The file must also put the
 * stand-in for the browser's storage in place itself, and the mark on a blank lesson, since only a test file can:
 * `vi.mock('…/src/storage/autosave', async () => ({ Autosave: (await import('…/this-mac')).Autosave }))` and
 * `vi.mock('…/src/model/blank', async (own) => (await import('…/this-mac')).marked(await own()))`.
 */
export function beforeTheWindowIsPlayed(): void {
  // What the app writes down for whoever mends it, of a window that could not be shown, is not these tests'.
  beforeAll(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));
  // Time passes only when the test says: the short wait before a lesson is stored, and the long one before a write is said to be slow.
  beforeAll(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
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
}

/** How many of the browser's own hashings are under way. A hashing ends in a turn of its own, which a test must wait for. */
let hashing = 0;
/** What an add-on tells the teacher of a new place: while it is made, once it is, and if it cannot be. */
type WordsOfNew = WordsOnMaking & { failed: [message: string, advice: string, whileOn?: boolean] };

/**
 * An add-on's own keeping of lessons in places of its own, with whatever stands in for where it keeps them.
 * A place is called by the world's name for it throughout.
 */
export interface AddonPlaces {
  /** The page has loaded, with this session in it: the add-on starts. */
  load(given: { session: Session; keepLesson(): Promise<boolean> }): void;
  /** The place of this name, come by anew: that it is one place however often it is come by is the add-on's to see to. */
  placeCalled(key: string): Elsewhere;
  takeUp(): void;
  letGo(): void;
  /** What the add-on tells the teacher as it lets go of the lesson it kept in a place. */
  wordsOnLettingGo(key: string): string;
  /** What a write to a place that fails is told as, and what can then be done. */
  wordsOfFailure(key: string): [message: string, advice: string, whileOn?: boolean];
  /**
   * The page was opened to begin a new lesson in a new place of the add-on's: the add-on does so with its own
   * code, with `begin`, which is the app's. Its write to the place goes to the world as one to `to`.
   */
  startNew(begin: (where: KeepNew) => Promise<void>, to: { as: string } & Place): Promise<void>;
  /** What it tells the teacher of a lesson begun so: while its place is made, once it is, and if it cannot be. */
  wordsOnStarting(as: string): WordsOfNew;
  /** Asks the teacher for a new place of the add-on's, with its own code. @param ask asks the world, and fails with the words the teacher is to be told if it could not be asked */
  keepNew(ask: () => Promise<({ as: string } & Place) | null>): KeepNew;
  /** What it tells the teacher of a lesson saved to a place that was asked for so. */
  wordsOnSavingNew(as: string): WordsOfNew;
  /** What it tells the teacher of a lesson that was left behind with changes. */
  wordsOnComingBack(key: string): string;
  /** What it says can be done about a save that failed, once it is turned off. */
  onceGone: string;
  /** Whoever said words that are so only while the add-on is on is there no longer. */
  sayerGone(): void;
}

/** Sends a write to the world, and ends as the world then says. `lost`: it worked, and the place's answer was lost. */
export type Written = (to: Place, bytes: Uint8Array) => Promise<'answered' | 'lost'>;

/** Whoever says words that are so only while it is there, as the session is told of it. */
const SAYER = { an: 'add-on' };

/** A place of the add-on's, as the world calls it, for the name its lesson has there. */
const keyOf = (elsewhere: Elsewhere): string => elsewhere.name.replace(/\.op$/, '');

/**
 * The app's window, as the world plays one.
 *
 * @param keepsNew whether an add-on that keeps new lessons is on: Save on a lesson kept nowhere then goes to it
 * @param addon an add-on's own keeping of lessons, given what sends a write to the world. Without one, each
 *   of the add-on's places is a plain stand-in.
 */
export function app(keepsNew: boolean, addon?: (written: Written) => AddonPlaces) {
  return (first: Lesson, _kept: Place | null, _saved: boolean, asked: Asked): Window => {
    browser.stored = null;
    browser.left = [];
    blank.mark = 'p1';
    /** Each lesson the world has put in the window, by a mark the session writes into every file of it, and how many changes it was opened with. */
    const lessons = new Map<string, { lesson: Lesson; changedBefore: number }>();
    const mark = (lesson: Lesson): string => {
      const id = `p${1000 + lessons.size}`;
      lessons.set(id, { lesson, changedBefore: 0 });
      return id;
    };
    let tokens = 0;
    const ends = new Map<number, (how: { worked: true; lost?: boolean } | { worked: false; message: string; advice: string; whileThere?: boolean }) => void>();
    const asks = new Map<number, (place: Place | null, cannot?: string) => void>();
    /** Sends a write to the world, saying which lesson was written and where it stood, as read from what was written. It ends as the world then says. */
    const written: Written = (to, bytes) =>
      new Promise((works, fails) => {
        const token = (tokens += 1);
        ends.set(token, (how) => (how.worked ? works(how.lost ? 'lost' : 'answered') : fails(forTeacher(how.message, how.advice, how.whileThere ? { by: SAYER, onceGone: ONCE_GONE } : {}))));
        const { pages } = readLessonFile(bytes).lesson;
        const { lesson, changedBefore } = lessons.get(pages[0]!.id)!;
        // Each change the world makes is one more page.
        asked.write(token, to, lesson, pages.length - 1 - changedBefore);
      });
    const asking = <T>(how: 'save-as' | 'save-new', given: (place: Place) => T): Promise<T | null> =>
      new Promise((answer, fails) => {
        const token = (tokens += 1);
        // A window that cannot be shown fails in a way of its own, which is not the way of one that was closed.
        asks.set(token, (place, cannot) => (cannot ? fails(new TypeError(cannot)) : answer(place === null ? null : given(place))));
        asked.ask(token, how);
      });

    // ---- The Mac, and the browser's windows on it ----
    const macFiles = new Map<string, MacFile>();
    const macFile = (name: string): MacFile => macFiles.get(name) ?? (macFiles.set(name, { name }), macFiles.get(name)!);
    /** The file the Open window is next to give, and what is in it. */
    let opening: { file: MacFile; bytes: Uint8Array } | null = null;
    const disk: Disk = { written: async (file, bytes) => void (await written(file.name, bytes)), read: () => opening!.bytes };
    vi.stubGlobal('window', {
      confirm: () => true,
      showOpenFilePicker: async () => [handleTo(opening!.file, disk)],
      // Closed without a choice, Chrome's Save window fails in this way.
      showSaveFilePicker: async () => (await asking('save-as', (to) => handleTo(macFile(to as string), disk))) ?? Promise.reject(new DOMException('', 'AbortError')),
    });

    // ---- An add-on's places ----
    const own = addon?.(written);
    const places = new Map<string, Elsewhere>();
    const placeCalled = (key: string): Elsewhere => {
      if (own) return own.placeCalled(key);
      if (!places.has(key)) places.set(key, { name: key, kept: { by: 'an-add-on', where: key }, save: async (bytes) => void (await written(key, bytes)) });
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
    /**
     * A window as the app makes one as its page loads: `App.svelte`.
     *
     * @param plainly whether it is opened for nothing in particular, and so takes up a lesson that was left
     */
    const load = (plainly = true): Promise<void> => {
      session = new Session({ measureText, settings: new Settings(CORE_SETTINGS, () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} })) });
      const onThisMac = new FilesOnThisMac();
      files = new Files(session, onThisMac);
      autosaver = new Autosaver(session, onThisMac);
      session.whenSaved(() => void autosaver.flush());
      if (keepsNew) session.offerToKeepNew(own ? own.keepNew(() => asking('save-new', (to) => to as { as: string } & Place)) : () => asking('save-new', newPlace));
      own?.load({ session, keepLesson: () => autosaver.keep() });
      // The lesson is stored when the test says, and not by the app's short wait. The page that was here before, and whatever it was waiting on, is gone.
      return autosaver.start(() => plainly).then(() => void vi.clearAllTimers());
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
     *
     * The add-on starts whatever is expected to come of it. It is the lesson that says whose it is, so a lesson
     * that wrongly says it is kept somewhere is taken up there, and its next save is to another lesson's place.
     */
    const reload = async (back: ComesBack | null): Promise<void> => {
      pageGoes();
      const was = { lessonFile: { lesson: session.lesson, assets: session.assets }, elsewhere: session.elsewhere };
      if (back?.blank) blank.mark = mark(back.lesson);
      // The address names an add-on's lesson while it is in the window, and the page is then opened for that.
      await load(!was.elsewhere);
      if (browser.stored === null) {
        // Nothing is stored of a lesson that is saved and in no file on this Mac: one an add-on keeps, which opens it again, as it is kept.
        if (was.elsewhere) session.open(was.lessonFile, { elsewhere: placeCalled(keyOf(was.elsewhere)), readOnly: false });
      } else addonStarts();
    };
    /**
     * The page is opened again to begin a new lesson, by the app's address or by an add-on's: `App.svelte`. An
     * add-on starts before it begins one, and so has taken up the lesson that is then left. For the app's own
     * address the add-ons start once the lesson has begun.
     */
    const startNew = async (lesson: Lesson, to: Place | null): Promise<void> => {
      pageGoes();
      await load(false);
      if (to !== null) addonStarts();
      blank.mark = mark(lesson);
      const page = { leave: () => autosaver.leave(), openPlainly: () => { throw new Error('A new lesson was to be begun, and was not.'); } };
      if (to === null) {
        await files.beginNewLesson(page);
        return addonStarts();
      }
      const begin = (where: KeepNew): Promise<void> => files.beginNewLesson(page, where);
      return own ? own.startNew(begin, to as { as: string } & Place) : begin(async () => newPlace(to));
    };
    /** The add-on takes up the lesson in the window, if the lesson says it is the add-on's and nothing keeps it. */
    const takeUp = (): void => {
      if (own) return own.takeUp();
      if (session.keptElsewhere && !session.file && !session.elsewhere) session.keepElsewhere(placeCalled(session.keptElsewhere.where as string));
    };
    /** The lessons that the add-on was turned off under, and has not taken up since: it is off while one of them is in the window. */
    const letGoOf = new Set<Lesson>();
    const lessonHere = (): Lesson | null => lessons.get(session.lesson.pages[0]!.id)?.lesson ?? null;
    /** The page is about to go. A lesson that was let go and has since been saved in a place of the add-on's is one it keeps again. */
    const pageGoes = (): void => {
      if (session.elsewhere) letGoOf.delete(lessonHere()!);
    };
    /** The page has loaded, and the add-on starts, if it is on. */
    const addonStarts = (): void => {
      if (!letGoOf.has(lessonHere()!)) takeUp();
    };
    /** The new places that lessons were begun in, rather than saved to. */
    const begunIn = new Set<Place>();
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
      // Chrome's Save window, and an add-on's own code. A plain stand-in for one can always ask.
      cannotBeAsked: (how) => (how === 'save-as' ? true : own && how === 'save-new' ? 'while-there' : false),
      onceGone: own?.onceGone,
      end: (token, how) => ends.get(token)!(how),
      open: storing(opened),
      letGo: storing((from) => {
        if (session.elsewhere) letGoOf.add(lessonHere()!);
        if (own) own.letGo();
        else session.leaveElsewhere(placeCalled(from as string));
      }),
      takeUp: storing(() => {
        letGoOf.delete(lessonHere()!);
        takeUp();
      }),
      wordsOnLettingGo: (place) => own?.wordsOnLettingGo(place as string) ?? null,
      wordsOfFailure: (place) => {
        if (!own) return null;
        if (typeof place === 'string') return place.startsWith('Drive') ? own.wordsOfFailure(place) : null;
        return (begunIn.has(place) ? own.wordsOnStarting(place.as) : own.wordsOnSavingNew(place.as)).failed;
      },
      wordsOnStarting: (place) => (begunIn.add(place), own?.wordsOnStarting((place as { as: string }).as) ?? null),
      wordsOnSavingNew: (place) => own?.wordsOnSavingNew((place as { as: string }).as) ?? null,
      wordsOnComingBack: (place) => own?.wordsOnComingBack(place as string) ?? null,
      dismiss: () => session.dismissNotice(),
      sayerGone: () => {
        session.noLongerThere(SAYER);
        own?.sayerGone();
      },
      say: (text, of, whileThere) => {
        // A place a notice is of is the session's own name for it: where the lesson is kept, or an add-on's place.
        const here = (session.file ?? session.elsewhere)!;
        const mine =
          of === NOT_OF_KEEPING ? of : 'kept' in of ? { kept: of.kept === null ? null : here } : 'notKept' in of ? { notKept: placeCalled(of.notKept as string) } : 'notSavedIn' in of ? { notSavedIn: here } : { changedSince: here };
        session.showNotice(text, mine, whileThere ? SAYER : undefined);
      },
      // Long enough for a write to this Mac to be said to be taking long.
      timePasses: () => vi.advanceTimersByTime(SLOW_AFTER),
      reload: storing((_at, back) => void (doing = doing.then(() => reload(back)))),
      startNew: storing((lesson, to) => void (doing = doing.then(() => startNew(lesson, to)))),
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
      get lesson() {
        return lessonHere();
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


/**
 * A step made at random for a window to play.
 *
 * @param keepsNew whether an add-on that keeps new lessons is on
 * @param waits whether time passes. It does not where an add-on's places have limits of their own on silence, which are not the world's to play.
 */
export const stepFor = (keepsNew: boolean, waits = true) => (random: () => number): Step => {
  for (;;) {
    const step = aStep(random);
    if (!keepsNew && (step.a === 'save-new' || (step.a === 'choose' && step.place === 'new'))) continue;
    if (!keepsNew && step.a === 'start-new' && step.kept === 'in-a-place') continue;
    if (!waits && step.a === 'wait') continue;
    return step;
  }
};
