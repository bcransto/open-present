import type { Fetch } from '../../../../src/addons/drive-link/drive';
import type { Given, WindowLesson } from '../../../../src/addons/drive-link/given';
import type { MenuItem } from '../../../../src/addons/run';
import type { Tab } from '../../../../src/addons/drive-link/tab';
import type { Elsewhere, KeepNew, KeptElsewhere } from '../../../../src/ui/elsewhere';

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
  leftByAnotherWindow: boolean;
  /** Which lesson is in the window: a test puts another object here for another lesson put there, as by New Lesson. */
  inWindow: object;
  /** Whether it is one this version cannot save. */
  cannotSave: boolean;
  /** Whether it was changed after it was last made ready to save: it then still has changes when that save is recorded. */
  changedSince: boolean;
  /** Whether words are being typed into it that are not in the lesson yet: finishing the edit takes them in, which is a change. */
  typing: boolean;
  /** Each place a save took its turn for, in order. */
  readonly turnsTaken: object[];
  /** Every notice shown, in order. */
  readonly notices: string[];
  /** For each notice shown, in order, the place it says a save to went wrong in, or `null` if it says so of none. */
  readonly noticesOfSaveTo: Array<object | null>;
  /** What was done to it, in order: `typed` when words being typed were taken in, `opened` when a lesson was opened in it, `saved` when the lesson in it was marked as saved, and `ready Cells.op` when it was made ready to save under a name. */
  readonly done: string[];
}

/** The bytes a fake lesson gives to be saved. */
export const LESSON_BYTES = new Uint8Array([80, 75, 3, 4]);

export function fakeLesson(): FakeLesson {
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
    leftByAnotherWindow: false,
    inWindow: {},
    cannotSave: false,
    changedSince: false,
    typing: false,
    turnsTaken: [],
    notices: [],
    noticesOfSaveTo: [],
    done: [],
    showNotice: (message, about) => {
      lesson.notices.push(message);
      lesson.noticesOfSaveTo.push(about?.saveTo ?? null);
    },
    tellSaveFailed: (pressed, failure, saveTo) => {
      const inWindow = pressed.lesson === lesson.inWindow;
      lesson.showNotice(inWindow && failure.advice ? `${failure.message} ${failure.advice}` : failure.message, inWindow && saveTo ? { saveTo } : undefined);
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
    refusesSaving: () => {
      if (lesson.cannotSave) lesson.notices.push('This version cannot save it.');
      return lesson.cannotSave;
    },
    pressSave: () => {
      lesson.finishEditing();
      return { lesson: lesson.inWindow, kept: lesson.file ?? lesson.elsewhere, order: 1 };
    },
    holds: (pressed) => pressed.lesson === lesson.inWindow,
    toSaveAs: (fileName, pressed) => {
      if (pressed.lesson !== lesson.inWindow) return null;
      if (lesson.refusesSaving()) return null;
      lesson.done.push(`ready ${fileName}`);
      return { bytes: LESSON_BYTES, written: { lesson: lesson.inWindow, at: null, order: 1 } };
    },
    saveInTurn: (place, _pressed, save) => {
      lesson.turnsTaken.push(place);
      return save();
    },
    markSavedElsewhere: (written, elsewhere) => {
      if (written.lesson !== lesson.inWindow || lesson.elsewhere !== elsewhere) return false;
      lesson.isDirty = lesson.changedSince;
      lesson.done.push('saved');
      return true;
    },
    keepSavedElsewhere: (written, elsewhere) => {
      if (written.lesson !== lesson.inWindow) return false;
      lesson.keepElsewhere(elsewhere);
      lesson.isDirty = lesson.changedSince;
      lesson.done.push('saved');
      return true;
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
