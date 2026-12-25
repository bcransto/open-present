import { NOT_OF_KEEPING, Saving } from '../../../src/saving/rule';
import type { OfKeeping, ToDo } from '../../../src/saving/rule';

/**
 * A world for the rule of saving to be played in: a window with a lesson in it, a teacher who presses things,
 * and places that write down every write they are sent. Nothing here is the rule's: the places keep their own
 * record, the teacher's presses are written down as they are made, and what the contract promises is worked
 * out from those records and from the contract's words (`check`), never from what the rule holds. Where a
 * press saves to is among those words (`src/saving/rule.ts`, WHERE A PRESS SAVES TO), and is worked out here
 * from them.
 *
 * WHAT IS NOT PLAYED HERE, and what holds it instead.
 *
 * A write that lands late. Here a write that has ended has ended: one that failed is not in its place
 * afterwards, and no write is in its place before it has ended. The contract assumes that of a place (P2), and
 * no rule could keep P5 without it. A file on this Mac does one thing at a time, and a write to one is given no
 * time limit, so that none is ever given up. A request to Drive that ran out of time is the one write that can
 * land after it was reported as failed. The Drive add-on's own tests hold what it does about that: it breaks
 * the request off, so that the browser sends no more of it, and before the next write it asks Drive what the
 * file holds, and takes for its own a file that holds just what this window last sent. That Drive never takes
 * a request it was sent after one sent later cannot be held by any test here.
 *
 * What an add-on asks the teacher before it writes, as whether to replace a file that was changed in Drive.
 * The add-on's own tests hold that.
 *
 * A window that is reloaded with a change to the lesson not yet stored: the app stores a change after a short
 * wait, and what is lost of the last moments' typing is not a matter of saving.
 */

/** A lesson: a new one each time one is put in the window, as in the app. */
export type Lesson = { readonly name: string };
/**
 * A place. One that is there already is known by a name. One that an add-on is to make is known, until it is
 * made, only as itself, and from then on by the name it was made under: `called`.
 */
export type Place = string | { made: string | null; readonly as: string };

/** The key a place is known by once it exists. */
export const called = (place: Place): Place => (typeof place === 'string' ? place : (place.made ?? place));

/** One thing the teacher does, or that happens. Each says which thing it is of by a number, taken round the things there are, so that a run with steps left out is still a run. */
export type Step =
  | { a: 'save' }
  | { a: 'save-as' }
  | { a: 'save-new' }
  /** Answers one of the questions of where to save: with a place there is already, with a new place of an add-on's, by closing it, or by its not being able to be asked at all, which the teacher is told. */
  | { a: 'choose'; which: number; place: number | 'new' | 'closed' | 'cannot' }
  /** A question of where to save that was answered already is answered a second time, as a window that calls back twice would. */
  | { a: 'choose-again'; which: number; place: number }
  | { a: 'end'; which: number; worked: boolean }
  | { a: 'edit' }
  | { a: 'undo' }
  | { a: 'open'; kept: number | null; saved: boolean }
  | { a: 'let-go' }
  | { a: 'take-up' }
  | { a: 'dismiss' }
  /**
   * The teacher is told something that is no word of a save that failed: plain words, words that are so only
   * while whoever says them is there (`while-there`), or one of the things an add-on says of where the lesson
   * is kept (`Said`). Each of those is said only when it is so, as an add-on
   * says it: at any other time the step is nothing.
   */
  | { a: 'say'; how: 'plain' | 'while-there' | Said }
  /** Whoever said words that are so only while it is there, as an add-on, is there no longer. */
  | { a: 'sayer-gone' }
  /** Time passes: every write to a file on this Mac that is under way has by now been long enough to be said to be slow. */
  | { a: 'wait' }
  /** The window is reloaded. Whatever was being written lands or is lost, and no one is told. */
  | { a: 'reload'; lands: boolean };

/**
 * What an add-on says of where the lesson is kept (`SAID` has words for each): that it is kept
 * in a place and all saved there; that it is kept in a place which holds it only as it was (so `until-saved`
 * there); that it is kept nowhere; that a file was made of it which it is not kept in; that it is kept in a
 * place and has not been saved there since, so that Save will write it there.
 */
export type Said = 'saved-here' | 'until-saved' | 'kept-nowhere' | 'not-kept' | 'not-saved-here';

/** Words for the teacher, with what whoever says them says they are of: what the window is then told. */
export interface Told {
  readonly text: string;
  readonly of: OfKeeping<Place>;
}

/**
 * A notice that says what is not so, by what the world knows (`check`).
 *
 * `not-all-saved`: “What has changed since is not saved yet”, when nothing has changed since: all of the
 * lesson is saved where it is kept. `save-will-not-ask`: “Save will ask where to keep this lesson”, when the
 * lesson is on its way to a place and Save would go there, and ask nothing. `saved-there-since`: that the
 * lesson has not been saved in a place, when a save of it there has worked since that was said.
 */
export type Untrue = 'kept-elsewhere' | 'kept-there' | 'not-saved-there' | 'saved-there-since' | 'not-all-saved' | 'save-will-not-ask';

/**
 * KNOWN FALSE NOTICES, AWAITING THE OWNER. The app shows each of these while it is untrue, the checker finds
 * it so, and it is let pass here and nowhere else, until the owner says what is to be shown instead. Each is
 * held by a test of its own in `rule.test.ts`, which plays it with nothing let pass and sees it found. Nothing
 * is to be added here to make a test pass.
 */
export const AWAITING_THE_OWNER: readonly Untrue[] = ['not-all-saved', 'save-will-not-ask'];

/** The places there are to begin with. */
export const PLACES = ['A.op', 'B.op', 'Drive:1'] as const;

interface PressMade {
  readonly n: number;
  readonly what: 'save' | 'save-as' | 'save-new';
  readonly lesson: Lesson;
  readonly pressedAt: number;
  /** True for a press that chooses where the lesson is kept: Save As, Save to a new place, and Save on a lesson kept nowhere and on its way nowhere. */
  chooses: boolean;
  place: Place | null;
  /** When its place was known. */
  knownAt: number | null;
  /** Its choosing was closed, or the window was reloaded before it was made. */
  letGo: boolean;
}

interface WriteMade {
  readonly token: number;
  readonly place: Place;
  readonly lesson: Lesson;
  /** Where the lesson stood when the write began: what the place holds if the write works. */
  readonly point: number;
  readonly begunAt: number;
  endedAt: number | null;
  worked: boolean | null;
  /** False for one that ended as the window was reloaded: the window never knew how it ended. */
  reported: boolean;
  /** The write to this place whose ending this one was begun at, in the same moment: the turn passed from that one to this. */
  readonly follows: WriteMade | null;
  /** True once it has been under way long enough to be said to be slow. */
  slow: boolean;
  /** The lesson in the window, and where the contract says it was kept, just after this write ended. */
  after: { lesson: Lesson; kept: Place | null } | null;
}

/** What is carrying out the rule, as the world sees it: the session, in the app. */
export interface Window {
  press(what: 'save' | 'save-as' | 'save-new', at: number): void;
  /** @param cannot for a question that could not be asked: what the teacher is told */
  choose(ask: number, place: Place | null, at: number, cannot?: string): void;
  /** Whether a question of this kind can fail to be asked, with the teacher told: for a window in which only some can. Otherwise any can. */
  cannotBeAsked?(how: 'anywhere' | 'save-as' | 'save-new'): boolean;
  end(write: number, how: { worked: true; as?: Place } | { worked: false; message: string; advice: string }, at: number): void;
  open(lesson: Lesson, kept: Place | null, saved: boolean, at: number): void;
  letGo(place: Place): void;
  takeUp(place: Place): void;
  dismiss(): void;
  /** The teacher is told something, as an add-on tells it, with what it is said to be of. */
  say(text: string, of: OfKeeping<Place> | typeof NOT_OF_KEEPING, whileThere?: boolean): void;
  /** Whoever said words that are so only while it is there is there no longer. */
  sayerGone(): void;
  /** A write is taking long: for a window that is told so. */
  slow?(write: number, message: string, advice: string): void;
  /** Long enough passes for a write to be taking long: for a window that keeps the time itself. */
  timePasses?(): void;
  /** What the teacher is told as an add-on lets go of the lesson it kept in a place, if anything: for a window whose add-on says something. */
  wordsOnLettingGo?(place: Place): string | null;
  /** What a write to a place that fails is told as, and what can then be done: for a window whose places have words of their own. Otherwise the world's. */
  wordsOfFailure?(place: Place): [message: string, advice: string] | null;
  reload(at: number): void;
  /** The lesson was changed, or a change undone: for a window that keeps the lesson's history itself. */
  changed?(what: 'edit' | 'undo'): void;
  /** Resolves once the window has done all it will do about what it was last told: for one that does things in turns of its own. */
  settled?(): Promise<void>;
  readonly kept: Place | null;
  /** Whether the lesson is marked as saved, at the point it is at. */
  saved(at: number): boolean;
  readonly notice: string | null;
}

/** What a window asks of the world. */
export interface Asked {
  ask(token: number, how: 'anywhere' | 'save-as' | 'save-new'): void;
  /** @param at for a window that writes real files: the point the lesson that was written stands at, read from what was written */
  write(token: number, place: Place, lesson: Lesson, at?: number): void;
}

/** Whoever says words that are so only while it is there, as the rule is told of it. */
const SAYER = { an: 'add-on' };

/** A window that does what the rule says, and nothing else. */
export function ruled(lesson: Lesson, kept: Place | null, saved: boolean, asked: Asked): Window {
  let rule = new Saving<Lesson, Place, number>(lesson, kept);
  let inWindow = lesson;
  /** Where the window shows the lesson as kept, which is only ever what it was told to show. */
  let shown = kept;
  let savedAt: { lesson: Lesson; at: number } | null = saved ? { lesson, at: 0 } : null;
  let notice: string | null = null;
  /**
   * What the browser stores of where the lesson is kept and what it is saved as, which is what a window that
   * is reloaded comes back with. A lesson put in the window is stored once the app's short wait is over, which
   * here is at once. After that, what a save changes is stored only when the rule says to store it.
   */
  let stored = { shown, savedAt };
  const carryOut = (todo: ToDo<Lesson, Place, number>[]): void => {
    for (const each of todo) {
      if (each.do === 'ask') asked.ask(each.press, each.how);
      else if (each.do === 'write') asked.write(each.write, each.place, each.lesson);
      else if (each.do === 'saved') {
        savedAt = { lesson: inWindow, at: each.at };
        shown = each.place;
      }
      else if (each.do === 'unsaved') savedAt = null;
      else if (each.do === 'notice') notice = each.text;
      else stored = { shown, savedAt };
    }
  };
  return {
    press: (what, at) => carryOut(rule.on({ is: 'pressed', what, at })),
    choose: (ask, place, at, cannot) => carryOut(rule.on(place === null ? { is: 'not-chosen', press: ask, message: cannot } : { is: 'chosen', press: ask, place, at })),
    end: (write, how, at) => carryOut(rule.on({ is: 'ended', write, how, at })),
    open: (opened, where, isSaved, at) => {
      inWindow = opened;
      shown = where;
      savedAt = isSaved ? { lesson: opened, at } : null;
      stored = { shown, savedAt };
      carryOut(rule.on({ is: 'opened', lesson: opened, kept: where }));
    },
    // Whether an add-on keeps the lesson is not a thing that is stored: it is so of an add-on that is on. What the lesson is saved as is.
    letGo: (place) => {
      // As the session does: it lets go only of the place the lesson is kept in.
      if (shown === place) shown = null;
      stored = { ...stored, shown };
      carryOut(rule.on({ is: 'let-go', place }));
    },
    takeUp: (place) => {
      shown = place;
      stored = { ...stored, shown };
      carryOut(rule.on({ is: 'taken-up', place }));
    },
    dismiss: () => carryOut(rule.on({ is: 'dismissed' })),
    say: (text, of, whileThere) => carryOut(rule.on({ is: 'told', text, of, by: whileThere ? SAYER : undefined })),
    sayerGone: () => carryOut(rule.on({ is: 'sayer-gone', by: SAYER })),
    changed: () => carryOut(rule.on({ is: 'changed' })),
    slow: (write, message, advice) => carryOut(rule.on({ is: 'slow', write, message, advice })),
    reload: () => {
      // The lesson comes back as it was stored, with nothing under way and nothing said.
      ({ shown, savedAt } = stored);
      rule = new Saving<Lesson, Place, number>(inWindow, shown);
      notice = null;
    },
    get kept() {
      return shown;
    },
    saved: (at) => savedAt?.lesson === inWindow && savedAt.at === at,
    get notice() {
      return notice;
    },
  };
}

/**
 * Words for each thing that is said of where the lesson is kept, with what whoever says them says they are of.
 * What the world takes them to say is its own, by which of these it is (`untrue`), so a sentence that is said to
 * be of something other than it says is found out.
 */
export type Sentences = { readonly [How in Said]: (lesson: string, place: Place) => Told };

/** The world's own words. Those an add-on has for these are played, with what it says they are of, by that add-on's tests. */
export const SAID: Sentences = {
  'saved-here': (_lesson, place) => ({ text: `This lesson is saved in “${nameOf(place)}”.`, of: { kept: place } }),
  'until-saved': (_lesson, place) => ({ text: `This lesson is saved in “${nameOf(place)}” as it was. What has changed since is not saved yet.`, of: { saveTo: place } }),
  'kept-nowhere': (lesson) => ({ text: `“${lesson}” is kept nowhere. Save will ask where to keep it.`, of: { kept: null } }),
  'not-kept': (_lesson, place) => ({ text: `“${nameOf(place)}” was made of this lesson, which is not kept there.`, of: { notKept: place } }),
  'not-saved-here': (_lesson, place) => ({ text: `This lesson has changes that are not saved in “${nameOf(place)}”. Save will save them there.`, of: { notSavedIn: place } }),
};

const MESSAGE = (place: Place): string => `“${typeof place === 'string' ? place : place.as}” could not be saved.`;
const ADVICE = 'Use Save As to save a copy somewhere else.';
const CANNOT_ASK = 'The Save window could not be shown, so that save was not made.';
const PLAIN = 'What is on the clipboard cannot be pasted.';
const WHILE_THERE = 'The add-on is opening a lesson.';
/** What a place is called in words for the teacher. */
function nameOf(place: Place): string {
  return typeof place === 'string' ? place : place.as;
}
const SLOW = (place: Place): string => `“${place as string}” is taking a long time to save.`;
const SLOW_ADVICE = 'Save As saves the lesson somewhere else meanwhile.';
/** Whether a place is a file on this Mac. Only a write to one is ever said to be slow: an add-on's place has time limits of its own. */
const onThisMac = (place: Place): boolean => typeof place === 'string' && !place.startsWith('Drive');

/**
 * Plays steps in a world, checking the contract after each, and gives the first thing found wrong, or `null`.
 *
 * @param make makes the window to be played, given what it may ask of the world
 * @param letPass the notices that may show while they are untrue: none but those that await the owner
 * @param words the words for what is said of where the lesson is kept, with what they are said to be of
 */
export async function play(
  steps: readonly Step[],
  make: (lesson: Lesson, kept: Place | null, saved: boolean, asked: Asked) => Window = ruled,
  letPass: readonly Untrue[] = AWAITING_THE_OWNER,
  words: Sentences = SAID,
): Promise<string | null> {
  let clock = 0;
  let lessons = 0;
  let news = 0;
  const newLesson = (): Lesson => ({ name: `lesson ${(lessons += 1)}` });

  // ---- What the world itself holds, and writes down ----
  let lesson = newLesson();
  let point = 0;
  /** The point the lesson cannot be taken back past with Undo: where it stood when it was opened, or when the window was last reloaded. */
  let floor = 0;
  const presses: PressMade[] = [];
  const writes: WriteMade[] = [];
  const asks: Array<{ token: number; how: 'anywhere' | 'save-as' | 'save-new'; press: PressMade }> = [];
  /** The questions of where to save that have been answered, by what the window called them. */
  const answered: number[] = [];
  /** Where the lesson was kept when it was last put somewhere otherwise than by a save, and when that was: only a choice whose save has worked since can have moved it. */
  let put: { kept: Place | null; at: number } = { kept: null, at: 0 };
  let openedAt = 0;
  let openedSaved: number | null = null;
  let letGoOf: Place | null = null;
  /** The notice the contract says is showing, and, for one that a save failed, what it is of. Words on where the lesson is kept are with what they say of it: `says`. */
  let said: {
    text: string;
    failed: { lesson: Lesson; place: Place | null; at: number } | null;
    slow?: WriteMade;
    /** True for words that are so only while whoever said them is there. */
    whileThere?: boolean;
    says?: { kept: Place | null } | { notKept: Place } | { notSavedIn: Place; since: number };
    saveTo?: Place;
  } | null = null;
  /** P8: the writes said to be taking long while a notice that a save failed was showing, which the teacher has not been told of yet. */
  let unsaid: WriteMade[] = [];
  const takingLong = (write: WriteMade): NonNullable<typeof said> => ({ text: write.lesson === lesson ? `${SLOW(write.place)} ${SLOW_ADVICE}` : SLOW(write.place), failed: null, slow: write });
  /**
   * Nothing is being said any longer. P8: a write that is still taking long, and was not said to be because a
   * save had failed, is said to be now: the one begun last, if there are several.
   */
  const unsay = (): void => {
    const still = unsaid.filter((write) => write.endedAt === null).at(-1);
    unsaid = [];
    said = still ? takingLong(still) : null;
  };
  /** The write that has ended in the step now being played, if one has. */
  let ending: WriteMade | null = null;
  let wrong: string | null = null;
  const fail = (what: string): void => void (wrong ??= what);

  const window = make(lesson, null, false, {
    ask: (token, how) => {
      const press = presses.at(-1)!;
      asks.push({ token, how, press });
    },
    write: (token, place, of, at) => {
      clock += 1;
      // P2: each write is of the lesson as it stands when the write begins.
      if (at !== undefined && at !== point) fail(`P2: a write to ${show(place)} was of the lesson as it stood at ${at}, and it stands at ${point}`);
      // P2: writes to one place never overlap.
      if (writes.some((write) => called(write.place) === called(place) && write.endedAt === null)) fail(`P2: a write to ${show(place)} was begun while another was under way there`);
      if (of !== lesson) fail(`P1: a write to ${show(place)} was begun of a lesson that is not in the window`);
      const before = writes.filter((write) => called(write.place) === called(place)).at(-1)?.begunAt ?? -1;
      // P1 and P3: it is of a lesson that Save was pressed for on this place, since the write before it there was begun.
      const askedFor = presses.some((press) => press.lesson === of && !press.letGo && press.place !== null && called(press.place) === called(place) && press.knownAt! > before);
      if (!askedFor) fail(`P3: a write of ${of.name} to ${show(place)} was begun that no press since the last write there asked for`);
      writes.push({ token, place, lesson: of, point, begunAt: clock, endedAt: null, worked: null, reported: true, follows: ending && called(ending.place) === called(place) ? ending : null, slow: false, after: null });
    },
  });

  const show = (place: Place | null): string => (place === null ? 'nowhere' : typeof called(place) === 'string' ? (called(place) as string) : `a new place (${(place as { as: string }).as})`);

  /**
   * The write a press is in, if it has been begun. With nothing being written to its place when that was known,
   * it is the write of its lesson that began there then. With a write under way there, the press waited for it,
   * and its write is the one of its lesson that began as that one ended, which is the one write for all that
   * waited. If none began then, the press was dropped, and no write made later is its: P4 says when it may be.
   */
  const writeOf = (press: PressMade): WriteMade | null => {
    if (press.place === null) return null;
    const there = writes.filter((write) => called(write.place) === called(press.place!));
    const waitedFor = there.find((write) => write.begunAt < press.knownAt! && (write.endedAt ?? Infinity) > press.knownAt!);
    if (waitedFor) return there.find((write) => write.follows === waitedFor && write.lesson === press.lesson) ?? null;
    return there.find((write) => write.lesson === press.lesson && write.begunAt >= press.knownAt!) ?? null;
  };

  /**
   * P5: where the contract says the lesson is kept: the place of the latest pressed choice whose save has worked
   * since the lesson was last put somewhere otherwise, whenever that choice was pressed. With none, where it was put.
   */
  const keptByContract = (): Place | null => {
    const worked = presses.filter((press) => press.chooses && press.lesson === lesson && !press.letGo && writeOfThatWorked(press) && writeOf(press)!.endedAt! > put.at);
    const latest = worked.sort((a, b) => a.n - b.n).at(-1);
    return latest ? called(latest.place!) : put.kept;
  };
  /** Whether a press's own save has worked, as far as the window knows: the write it is in, and not one made later to the same place. */
  const writeOfThatWorked = (press: PressMade): boolean => {
    const write = writeOf(press);
    return write !== null && write.worked === true && write.reported;
  };

  /** The choice of a place that the lesson is on its way to, if it is: the latest pressed for this lesson whose place is known and whose save has not ended. */
  const goingTo = (): PressMade | null =>
    presses.filter((earlier) => earlier.chooses && earlier.lesson === lesson && !earlier.letGo && earlier.place !== null && (writeOf(earlier)?.endedAt ?? null) === null).at(-1) ?? null;

  /** P5: whether the place the lesson is kept in holds it as it now is, as far as the window knows: the last write there that worked was of this lesson at this point. */
  const heldAsItIs = (kept: Place): boolean => {
    const last = writes.filter((write) => called(write.place) === kept && write.worked === true && write.reported && write.endedAt! > openedAt).at(-1);
    return last ? last.lesson === lesson && last.point === point : openedSaved === point;
  };

  /**
   * P6: what the notice the contract says is showing says of where the lesson is kept that is not so, if
   * anything. It is judged from what the teacher pressed and what the places were sent, and from the words.
   */
  const untrue = (): Untrue | null => {
    const kept = keptByContract();
    // “What has changed since is not saved yet.”
    if (said?.saveTo !== undefined && kept !== null && heldAsItIs(kept)) return 'not-all-saved';
    const says = said?.says;
    if (!says) return null;
    // “The lesson in this window is not kept there.”
    if ('notKept' in says) return kept === called(says.notKept) ? 'kept-there' : null;
    // “…has changes that are not saved in…: Save will save them there.”
    if ('notSavedIn' in says) {
      if (kept !== called(says.notSavedIn)) return 'kept-elsewhere';
      const since = writes.some((write) => called(write.place) === kept && write.lesson === lesson && write.worked === true && write.reported && write.endedAt! > says.since);
      return since ? 'saved-there-since' : null;
    }
    if (kept !== (says.kept === null ? null : called(says.kept))) return 'kept-elsewhere';
    // “…is saved in Google Drive.”
    if (kept !== null) return heldAsItIs(kept) ? null : 'not-saved-there';
    // “Save will ask where to keep this lesson.”
    return goingTo() ? 'save-will-not-ask' : null;
  };
  /**
   * P6: words on where the lesson is kept are taken away when they are so no longer. Those that await the owner
   * are left, as the app leaves them.
   */
  const unsayIfUntrue = (): void => {
    const why = untrue();
    if (why !== null && !AWAITING_THE_OWNER.includes(why)) unsay();
  };

  /** A press is made, and written down with where the contract says it goes. */
  const pressed = (what: 'save' | 'save-as' | 'save-new'): void => {
    clock += 1;
    const press: PressMade = { n: presses.length + 1, what, lesson, pressedAt: clock, chooses: what !== 'save', place: null, knownAt: null, letGo: false };
    if (what === 'save') {
      const kept = keptByContract();
      if (kept !== null) {
        press.place = kept;
        press.knownAt = clock;
      } else {
        // Kept nowhere. The contract says where this Save goes: to the place of the latest pressed choice for this
        // lesson whose place is known and whose save has not ended, and with none such, where the teacher then says.
        const onItsWay = goingTo();
        if (!onItsWay) press.chooses = true;
        else {
          // That choice's write is under way: this Save is one more write there, after it. Not begun: this Save is in that write.
          press.place = onItsWay.place;
          press.knownAt = clock;
        }
      }
    }
    presses.push(press);
    const asking = asks.length;
    window.press(what, point);
    if (press.chooses && asks.length !== asking + 1) fail(`P4: ${what} was pressed for a lesson that must be asked where to save, and nothing was asked`);
    if (!press.chooses && asks.length !== asking) fail(`P3: Save was pressed for a lesson that has a place to go, and the teacher was asked where`);
  };

  /** Ends a write, as the place itself: it holds what was sent if it worked. */
  const end = (write: WriteMade, worked: boolean): void => {
    clock += 1;
    ending = write;
    write.endedAt = clock;
    write.worked = worked;
    const place = write.place;
    if (worked && typeof place !== 'string' && place.made === null) place.made = place.as;
    const inWindow = write.lesson === lesson;
    const [message, advice] = window.wordsOfFailure?.(place) ?? [MESSAGE(place), ADVICE];
    // P8: a write that was said to be taking long is said so no longer.
    if (said?.slow === write) unsay();
    /** Whether this write is that of a press made after some moment. */
    const pressedSince = (at: number): boolean => presses.some((press) => press.pressedAt > at && writeOf(press) === write);
    // Words that were so until the next save to a place are so no longer once a save of the lesson there has worked, and are left by a save anywhere else.
    if (worked && inWindow && said?.saveTo !== undefined && called(said.saveTo) === called(place)) unsay();
    // P6, worked out before the window is told: what a save that worked takes away, and what one that failed says.
    if (worked && said?.failed && said.failed.lesson === write.lesson && inWindow) {
      const sameplace = said.failed.place !== null && called(said.failed.place) === called(place);
      if (sameplace || pressedSince(said.failed.at)) unsay();
    }
    if (!worked) said = inWindow ? { text: `${message} ${advice}`, failed: { lesson: write.lesson, place, at: clock } } : { text: message, failed: null };
    window.end(write.token, worked ? { worked: true, as: called(place) } : { worked: false, message, advice }, point);
    write.after = { lesson, kept: keptByContract() };
  };

  const put_ = (kept: Place | null): void => {
    clock += 1;
    put = { kept, at: clock };
  };

  /** Checks, after every step, what the contract promises at every moment. */
  const check = (): void => {
    const kept = keptByContract();
    // P5: where the lesson is kept.
    if (window.kept !== kept) return fail(`P5: the lesson is kept in ${show(window.kept)}, and the contract says ${show(kept)}`);
    // P5: a lesson that is kept nowhere is not marked as saved. No lesson here is new and untouched, which is the one that may be.
    if (window.saved(point) && kept === null) return fail('P5: the lesson is marked as saved, and it is kept nowhere');
    // P5: marked as saved only when the last write that worked to the place it is kept in was of this lesson as it now is.
    if (window.saved(point) && kept !== null && !heldAsItIs(kept)) return fail(`P5: the lesson is marked as saved, and ${show(kept)} does not hold it as it now is`);
    // P4 and P6: a save that failed is told, with what can be done only while its lesson is in the window, and is told until something makes it untrue.
    if ((said?.text ?? null) !== window.notice) return fail(`P6: the teacher is told “${window.notice}”, and the contract says “${said?.text ?? null}”`);
    // P6: nothing is said of where the lesson is kept that is not so.
    const why = untrue();
    if (why !== null && !letPass.includes(why)) return fail(`P6: the teacher is told “${window.notice}”, which is not so (${why}): the lesson is kept in ${show(kept)}${kept !== null && heldAsItIs(kept) ? ', all saved' : ''}`);
  };

  /** P6: words on where the lesson is kept go as the lesson is changed, so or not. Words that it has not been saved in a place do not: a change leaves that so. */
  const changed = (): void => {
    if (said?.says && !('notSavedIn' in said.says)) unsay();
  };

  const step = (each: Step): void => {
    if (each.a === 'save' || each.a === 'save-as' || each.a === 'save-new') pressed(each.a);
    else if (each.a === 'choose') {
      if (asks.length === 0) return;
      const [asked] = asks.splice(each.which % asks.length, 1);
      const { press, how } = asked!;
      clock += 1;
      // The Save window offers files, and an add-on's way of saving a new lesson makes a new place.
      // P6: a save that could not even be asked for is told as one that failed, of no place, until a save pressed after it works.
      const cannot = each.place === 'cannot' && (window.cannotBeAsked?.(how) ?? true);
      if (cannot) said = { text: CANNOT_ASK, failed: press.lesson === lesson ? { lesson, place: null, at: clock } : null };
      const place: Place | null =
        each.place === 'closed' || each.place === 'cannot' ? null : how === 'save-new' || (how === 'anywhere' && each.place === 'new') ? { made: null, as: `Drive:new ${(news += 1)}` } : PLACES[each.place === 'new' ? 0 : each.place % 2]!;
      if (place === null) press.letGo = true;
      else if (press.lesson === lesson) {
        press.place = place;
        press.knownAt = clock;
      } else press.letGo = true;
      answered.push(asked!.token);
      window.choose(asked!.token, place, point, cannot ? CANNOT_ASK : undefined);
    } else if (each.a === 'choose-again') {
      // Nothing is written down: the question was answered once, and that answer stands. A write made for this one is a write nobody asked for.
      if (answered.length > 0) window.choose(answered[each.which % answered.length]!, PLACES[each.place % 2]!, point);
    } else if (each.a === 'end') {
      const under = writes.filter((write) => write.endedAt === null);
      if (under.length > 0) end(under[each.which % under.length]!, each.worked);
    } else if (each.a === 'edit') {
      point += 1;
      changed();
      window.changed?.('edit');
    } else if (each.a === 'undo') {
      if (point === floor) return;
      point -= 1;
      changed();
      window.changed?.('undo');
    } else if (each.a === 'open') {
      lesson = newLesson();
      point = 0;
      floor = 0;
      const kept = each.kept === null ? null : PLACES[each.kept % PLACES.length]!;
      put_(kept);
      openedAt = clock;
      openedSaved = each.saved && kept !== null ? 0 : null;
      letGoOf = null;
      // Whatever was said was said of the lesson that has left.
      unsay();
      window.open(lesson, kept, openedSaved !== null, point);
    } else if (each.a === 'let-go') {
      // An add-on that is turned off lets go of the lesson if it keeps it, in whichever of its places. If it does not, nothing comes of it.
      const kept = keptByContract();
      if (kept === null || onThisMac(kept)) return window.letGo(PLACES[2]);
      letGoOf = kept;
      put_(null);
      const told = window.wordsOnLettingGo?.(kept) ?? null;
      if (told !== null) said = { text: told, failed: null, says: { kept: null } };
      window.letGo(kept);
    } else if (each.a === 'take-up') {
      if (letGoOf === null || keptByContract() !== null) return;
      put_(letGoOf);
      window.takeUp(letGoOf);
      letGoOf = null;
    } else if (each.a === 'dismiss') {
      unsay();
      window.dismiss();
    } else if (each.a === 'say') {
      const kept = keptByContract();
      const allSaved = kept !== null && window.saved(point);
      // A file that an add-on made of the lesson, which the lesson is not kept in.
      const other = PLACES[2];
      // What the world takes each to say is its own. The words, and what they are said to be of, are whoever's they are.
      const saying: { says?: NonNullable<typeof said>['says']; saveTo?: Place; of: Place } | null =
        each.how === 'saved-here' && allSaved
          ? { says: { kept }, of: kept }
          : each.how === 'until-saved' && kept !== null && !allSaved
            ? { saveTo: kept, of: kept }
            : each.how === 'kept-nowhere' && kept === null
              ? { says: { kept: null }, of: other }
              : each.how === 'not-kept' && kept !== other
                ? { says: { notKept: other }, of: other }
                : each.how === 'not-saved-here' && kept !== null && !allSaved
                  ? { says: { notSavedIn: kept, since: clock }, of: kept }
                  : null;
      if (each.how === 'plain') {
        said = { text: PLAIN, failed: null };
        return window.say(PLAIN, NOT_OF_KEEPING);
      }
      if (each.how === 'while-there') {
        said = { text: WHILE_THERE, failed: null, whileThere: true };
        return window.say(WHILE_THERE, NOT_OF_KEEPING, true);
      }
      if (saying === null) return;
      const told = words[each.how](lesson.name, saying.of);
      said = { text: told.text, failed: null, says: saying.says, saveTo: saying.saveTo };
      window.say(told.text, told.of);
    } else if (each.a === 'sayer-gone') {
      // P6: words that were so only while whoever said them was there go with it, and nothing else does.
      if (said?.whileThere) unsay();
      window.sayerGone();
    } else if (each.a === 'wait') {
      // P8: each is said to be taking long, the one begun last being what is then showing, with what can be done only while its lesson is in the window.
      const long = writes.filter((write) => write.endedAt === null && !write.slow && onThisMac(write.place));
      for (const write of long) {
        write.slow = true;
        window.slow?.(write.token, SLOW(write.place), SLOW_ADVICE);
        // P6: a notice that a save failed is so until something makes it untrue, and time passing does not. P8: this is said once that notice has gone.
        if (said?.failed) unsaid.push(write);
        else said = takingLong(write);
      }
      window.timePasses?.();
    } else {
      // Reloaded: what was being written lands or is lost, unknown to the window, and every press not yet made is gone with the page.
      clock += 1;
      const kept = keptByContract();
      for (const write of writes) {
        if (write.endedAt !== null) continue;
        Object.assign(write, { endedAt: clock, worked: each.lands, reported: false });
        if (each.lands && typeof write.place !== 'string' && write.place.made === null) write.place.made = write.place.as;
      }
      for (const press of presses) if (writeOf(press) === null) press.letGo = true;
      asks.length = 0;
      answered.length = 0;
      put = { kept, at: clock };
      // A lesson that comes back has none of its history: what was done before cannot be undone.
      floor = point;
      // What is marked as saved comes back as it was stored: it is so of what the window knew, and a write that landed unknown to it is not counted.
      said = null;
      unsaid = [];
      window.reload(point);
    }
  };

  for (const each of steps) {
    ending = null;
    step(each);
    unsayIfUntrue();
    await window.settled?.();
    check();
    if (wrong) return wrong;
  }

  // P8: with every write ended, and every question of where to save closed, nothing is left under way.
  for (let turn = 0; turn < 1000 && writes.some((write) => write.endedAt === null); turn++) {
    end(writes.find((write) => write.endedAt === null)!, true);
    unsayIfUntrue();
    await window.settled?.();
    check();
    if (wrong) return wrong;
  }
  if (writes.some((write) => write.endedAt === null)) return 'P8: writes were still being begun after a thousand had ended';
  // A question of where to save that was never answered still stands: its press is not one that was lost.
  for (const asked of asks) asked.press.letGo = true;

  // P4: no press is without effect and without a word.
  for (const press of presses) {
    if (press.letGo || writeOf(press)) continue;
    if (press.place === null) return `P4: press ${press.n} (${press.what}) was never asked where to save, nor closed`;
    // The write that was under way at its place when it was pressed, which it waited for.
    const waitedFor = writes.filter((write) => called(write.place) === called(press.place!) && write.begunAt < press.knownAt! && (write.endedAt ?? Infinity) > press.knownAt!).at(-1);
    if (!waitedFor) return `P4: press ${press.n} (${press.what} of ${press.lesson.name} to ${show(press.place)}) was not made, though nothing was being written there`;
    // Not made: only because its lesson had left the window, or, for a Save of a lesson where it was kept or was going, because the lesson was by then kept elsewhere.
    const then = waitedFor.after;
    if (!waitedFor.reported || !then) continue;
    const excused = then.lesson !== press.lesson || (!press.chooses && then.kept !== called(press.place));
    if (!excused) return `P4: press ${press.n} (${press.what} of ${press.lesson.name} to ${show(press.place)}) was dropped, though the lesson was in the window${press.chooses ? '' : ' and kept there'}`;
  }
  return null;
}
