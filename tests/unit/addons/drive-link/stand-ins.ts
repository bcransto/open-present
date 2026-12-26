import type { Fetch } from '../../../../src/addons/drive-link/drive';
import type { Given, WindowLesson } from '../../../../src/addons/drive-link/given';
import type { MenuItem } from '../../../../src/addons/run';
import type { Tab } from '../../../../src/addons/drive-link/tab';
import { NOT_OF_KEEPING } from '../../../../src/saving/rule';
import type { OfKeeping } from '../../../../src/saving/rule';
import { ElsewhereError } from '../../../../src/ui/elsewhere';
import type { Elsewhere, KeepNew, KeptElsewhere, NewPlace } from '../../../../src/ui/elsewhere';

/**
 * What a piece of the Drive add-on is given, for the unit tests: a Drive that answers as it is told to, a tab
 * that keeps what it is given and goes nowhere, and a lesson in a window that writes down what is done to it.
 */

export type Asked = Parameters<Fetch>[1] & { url: string };
export type Answer = Awaited<ReturnType<Fetch>>;

/** An answer from Drive. */
export function answer(status: number, body: unknown = {}, headers: Record<string, string> = {}): Answer {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name] ?? null },
    arrayBuffer: async () => (body instanceof Uint8Array ? body : new TextEncoder().encode(JSON.stringify(body))).slice().buffer as ArrayBuffer,
  };
}

/** A Drive that gives these answers in turn, and writes down what it was asked. */
export function driveSaying(...answers: (Answer | Error)[]): { fetch: Fetch; asked: Asked[] } {
  const asked: Asked[] = [];
  return {
    asked,
    fetch: async (url, init) => {
      asked.push({ url, ...init });
      const next = answers.shift();
      if (!next) throw new Error(`Drive was asked more than was expected: ${url}`);
      if (next instanceof Error) throw next;
      return next;
    },
  };
}

export interface FakeTab extends Tab {
  /** What the tab keeps, by key. */
  readonly holds: Map<string, string>;
  /** What every tab of the browser keeps together. */
  readonly shared: Map<string, string>;
  /** Where the page was sent, in order. It goes nowhere. */
  readonly left: string[];
  /** Each question asked of the teacher. */
  readonly questions: string[];
  /** What the teacher answers, in order: true or false to OK or Cancel, words or `null` to a question that asks for some. */
  readonly answers: Array<boolean | string | null>;
  /** The address, which a test may set. */
  at: { origin: string; pathname: string; search: string; hash: string };
  /** The time, which a test may move. */
  time: number;
}

export function fakeTab(): FakeTab {
  const holds = new Map<string, string>();
  const shared = new Map<string, string>();
  const tab: FakeTab = {
    holds,
    shared,
    left: [],
    questions: [],
    answers: [],
    at: { origin: 'https://app.example', pathname: '/open-present/', search: '', hash: '' },
    time: Date.parse('2026-12-01T10:00:00Z'),
    kept: { getItem: (key) => holds.get(key) ?? null, setItem: (key, value) => void holds.set(key, value), removeItem: (key) => void holds.delete(key) },
    forgetShared: (key) => void shared.delete(key),
    address: () => tab.at,
    leaveFor: (url) => void tab.left.push(url),
    showAddress: (pathOnward) => {
      const shown = new URL(pathOnward, tab.at.origin);
      tab.at = { origin: tab.at.origin, pathname: shown.pathname, search: shown.search, hash: shown.hash };
    },
    confirm: (question) => {
      tab.questions.push(question);
      return tab.answers.shift() === true;
    },
    ask: (question) => {
      tab.questions.push(question);
      const answered = tab.answers.shift();
      return typeof answered === 'string' ? answered : null;
    },
    nonce: () => 'a-nonce',
    now: () => tab.time,
  };
  return tab;
}

export interface FakeLesson extends WindowLesson {
  name: string;
  isDirty: boolean;
  file: object | null;
  elsewhere: Elsewhere | null;
  /** What the lesson was stored with, to say where it is kept, when nothing keeps it there now: as it comes back after a reload. */
  said: KeptElsewhere | null;
  keepNew: KeepNew | null;
  leftBehind: boolean;
  /** Whether it was changed while it was being saved: it then still has changes when that save has been taken in. */
  changedSince: boolean;
  /** Whether words are being typed into it that are not in the lesson yet: finishing the edit takes them in, which is a change. */
  typing: boolean;
  /** Set true to have another lesson be in the window by the time a save has ended, or the lesson be kept elsewhere by then: the save is then not this window's lesson's. */
  movedOn: boolean;
  /** Every notice shown, in order. */
  readonly notices: string[];
  /** For each notice shown, in order, what it was said to say of where the lesson is kept or of what Save will do. `null` if it was said to say nothing of that. */
  readonly noticesAbout: Array<OfKeeping<object> | null>;
  /** For each notice shown, in order, whom it was said to be so only while there, or `null`. */
  readonly noticesBy: Array<object | null>;
  /** Each that said it was there no longer, in order. */
  readonly gone: object[];
  /** What was done to it, in order: `typed` when words being typed were taken in, `opened` when a lesson was opened in it, `saved` when the lesson in it was marked as saved, `kept` when it was kept in a new place. */
  readonly done: string[];
  /** Resolves when the save last asked for with `save` or `saveNew` has ended, and been taken in. */
  saving: Promise<void>;
}

/** The bytes a fake lesson gives to be saved. */
export const LESSON_BYTES = new Uint8Array([80, 75, 3, 4]);

/**
 * A lesson in a window that saves as the session does, as far as an add-on sees it: Save writes the lesson to
 * the place it is kept in, saving as new asks the add-on for a place and has it made, a save that fails is
 * told in the error's own words with what can be done, and whoever saved is told afterwards whether the
 * lesson is kept there. It knows nothing of turns: those are the rule of saving's, and are tested there.
 */
export function fakeLesson(): FakeLesson {
  const failed = (error: unknown): void => {
    if (!(error instanceof ElsewhereError)) throw error;
    lesson.notices.push(error.advice && !lesson.movedOn ? `${error.message} ${error.advice}` : error.message);
    lesson.noticesAbout.push(error.of ?? null);
    lesson.noticesBy.push(error.by ?? null);
  };
  const lesson: FakeLesson = {
    name: 'Cells',
    isDirty: true,
    file: null,
    elsewhere: null,
    said: null,
    get keptElsewhere() {
      return lesson.elsewhere?.kept ?? lesson.said;
    },
    keepNew: null,
    leftBehind: false,
    changedSince: false,
    movedOn: false,
    typing: false,
    notices: [],
    noticesAbout: [],
    noticesBy: [],
    gone: [],
    done: [],
    saving: Promise.resolve(),
    showNotice: (message, of, by) => {
      lesson.notices.push(message);
      lesson.noticesAbout.push(of === NOT_OF_KEEPING ? null : of);
      lesson.noticesBy.push(by ?? null);
    },
    noLongerThere: (who) => {
      lesson.gone.push(who);
    },
    dismissNotice: () => {},
    open: (_file, source) => {
      lesson.elsewhere = source.elsewhere;
      lesson.said = null;
      lesson.isDirty = false;
      lesson.done.push('opened');
    },
    keepElsewhere: (elsewhere) => {
      lesson.file = null;
      lesson.elsewhere = elsewhere;
      lesson.said = null;
    },
    leaveElsewhere: (elsewhere) => {
      if (lesson.elsewhere !== elsewhere) return;
      lesson.said = elsewhere.kept;
      lesson.elsewhere = null;
    },
    offerToKeepNew: (keep) => void (lesson.keepNew = keep),
    finishEditing: () => {
      if (!lesson.typing) return;
      lesson.typing = false;
      lesson.isDirty = true;
      lesson.done.push('typed');
    },
    save: () => {
      const place = lesson.elsewhere;
      if (!place) return;
      lesson.saving = place.save(LESSON_BYTES).then((after) => {
        const kept = !lesson.movedOn && lesson.elsewhere === place;
        if (kept) {
          lesson.isDirty = lesson.changedSince;
          lesson.done.push('saved');
        }
        after?.(kept);
      }, failed);
    },
    saveNew: () => {
      lesson.saving = (async () => {
        // What an add-on's asking fails with, in words for the teacher, is told as a save that failed: as the session does.
        const place = await lesson.keepNew?.().catch((error: unknown) => (failed(error), null));
        if (!place) return;
        try {
          const made = await place.make(LESSON_BYTES);
          if (!lesson.movedOn) {
            lesson.keepElsewhere(made.place);
            lesson.isDirty = lesson.changedSince;
            lesson.done.push('kept');
          }
          made.after?.(!lesson.movedOn);
        } catch (error) {
          failed(error);
        }
      })();
    },
  };
  return lesson;
}

export interface FakeGiven extends Given {
  session: FakeLesson;
  tab: FakeTab;
  /** Whether the browser can hold the lesson, when asked to. */
  canHold: boolean;
  /** How many times the browser was asked to hold the lesson. */
  held: number;
  /** Set true to turn the add-on off. */
  off: boolean;
  /** What was given, each time a new lesson was to be begun, once the asking for its place had ended. */
  readonly begun: Array<NewPlace | null>;
  /** The items in the File menu, in order. */
  readonly items: MenuItem[];
}

/** What a piece is given, with this Drive. Nothing is chosen in Google's window. */
export function given(drive: Fetch): FakeGiven {
  const all: FakeGiven = {
    session: fakeLesson(),
    tab: fakeTab(),
    drive,
    canHold: true,
    held: 0,
    off: false,
    keepLesson: async () => {
      all.held += 1;
      return all.canHold;
    },
    begun: [],
    // As the app does, for a window with nothing unsaved: a new lesson is in the window, and is saved to the place given.
    beginNewLesson: async (where) => {
      const place = await where();
      all.begun.push(place);
      if (!place) return;
      Object.assign(all.session, { name: 'Untitled Lesson', isDirty: false, file: null, elsewhere: null, said: null });
      const { keepNew } = all.session;
      all.session.keepNew = async () => place;
      all.session.saveNew();
      all.session.keepNew = keepNew;
    },
    items: [],
    addFileMenuItem: (item) => {
      all.items.push(item);
      return () => {
        const at = all.items.indexOf(item);
        if (at >= 0) all.items.splice(at, 1);
      };
    },
    choosing: { chooseLesson: async () => null, chooseFolder: async () => null },
    stopped: () => all.off,
  };
  return all;
}

/** The Drive file the lesson in a window says it is kept in, as it is stored with the lesson, or `null` if it says none. */
export function fileKept(all: FakeGiven): unknown {
  const kept = all.session.keptElsewhere;
  return kept?.by === 'drive-link' ? (kept.where as { file: unknown }).file : null;
}
