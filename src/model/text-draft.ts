import type { TextMarks, TextRun } from '../format';
import { colorAt, colorDrawn, colorsMixed, linkAt, marksAt, marksPending, marksToggled, marksTyped, runsColored, runsLinked, runsReplaced, runsToggled, sameRuns } from './runs';
import type { LinkAt, TextMark } from './runs';

/**
 * A text box while it is being typed in: its words, the marks on them, what
 * is selected in them, and the steps its own Undo goes back by. It is the app's record of
 * the box, kept beside the element the browser types in, so that what the
 * box holds is known here and not only to the browser.
 *
 * A draft is a value. Nothing changes one: each thing done to it gives the
 * draft as it then is. Its words change in one way only, `replaced`, where
 * a span of them is taken out and other words put in its place. Which of
 * them are bold, and the rest of their marks, are kept in a `DraftMoment`
 * beside them, where `replaced` moves the marks with the words and Undo
 * carries them back with them. How marks move, and what a new letter takes,
 * is the one rule of `./runs`, used here and not said again.
 *
 * The marks a draft holds are all there is to how each letter looks: a box
 * that is bold as a whole is given to a draft with every letter bold, and
 * taken from it the same way (see `markedOf` and `asSaved` in `./text`).
 *
 * Places in the words are counted as JavaScript counts them, in UTF-16
 * units, since that is how the browser gives a selection. A face or a flag
 * takes two or more, and no place a draft holds is ever between the two
 * halves of one character.
 */

/** What is selected in the words: where the selection was begun and where it ends. A caret is both at one place. */
export interface TextSelection {
  readonly anchor: number;
  readonly focus: number;
}

/** The words of a draft, the marks on them and what is selected in them, at one moment. */
export interface DraftMoment {
  readonly words: string;
  /** The marks on the words, as a list the app writes: see `TextObject.runs`. */
  readonly runs: readonly TextRun[];
  readonly selection: TextSelection;
}

/** One step of a draft's Undo: the draft as it was before the step, to go back to, and as the step left it, to redo. */
export interface DraftStep {
  readonly before: DraftMoment;
  readonly after: DraftMoment;
}

/**
 * What kind of change one is, which decides whether it is a step of its own
 * to undo: see `joins`. Typing is letters and line breaks from the keys.
 * Deleting is a key that deletes one character, and deleting more is one
 * that deletes a word or a line. Composed is what a keyboard that builds
 * its characters commits. Other is everything else: a paste, a cut, a drop.
 */
export type EditKind = 'typing' | 'deleting' | 'deletingMore' | 'composed' | 'other';

export interface TextDraft extends DraftMoment {
  /** The steps that can be undone, the oldest first. */
  readonly undoable: readonly DraftStep[];
  /** The steps that were undone and can be redone, the one to redo next last. */
  readonly redoable: readonly DraftStep[];
  /** Whether the last change was typing or deleting, for as long as the next may be part of its step. `null` once that step is closed. */
  readonly open: 'typing' | 'deleting' | null;
  /**
   * The marks of what is typed next at the caret, when they are not those
   * the words there would give it: set by a mark pressed with nothing
   * selected, and by the words going from a box that is emptied. `null`
   * otherwise. Kept through what is typed and deleted at the caret, so that
   * typing below the line goes on until its mark is pressed again, and
   * dropped when the caret is put somewhere else, and by an undo or a redo.
   * Never a link: what is typed is in a link by where it is typed, and
   * nothing is set for it beforehand.
   */
  readonly typing: TextMarks | null;
  /** The marks of the first letter typed in the box when it is empty and nothing else says: those the box was begun with. */
  readonly blank: TextMarks;
}

/**
 * A draft of a box that holds these words, marked so, with the caret at their end and nothing to undo.
 *
 * @param blank the marks of the first letter typed in it whenever it is empty
 */
export function startDraft(words: string, runs: readonly TextRun[] = [], blank: TextMarks = {}): TextDraft {
  return { words, runs, selection: { anchor: words.length, focus: words.length }, undoable: [], redoable: [], open: null, typing: null, blank };
}

const isFirstHalf = (unit: string | undefined): boolean => unit !== undefined && unit >= '\uD800' && unit <= '\uDBFF';
const isSecondHalf = (unit: string | undefined): boolean => unit !== undefined && unit >= '\uDC00' && unit <= '\uDFFF';

/** True if a place in words is between the two halves of a character that takes two. */
function splitsCharacter(words: string, offset: number): boolean {
  return isFirstHalf(words[offset - 1]) && isSecondHalf(words[offset]);
}

/**
 * A place in the words for a place that was asked for: inside them, and not
 * between the halves of a character. One that was moves to before the
 * character, or with `after` to after it.
 */
function placeIn(words: string, offset: number, after = false): number {
  const inside = Math.min(Math.max(Math.trunc(offset), 0), words.length);
  return splitsCharacter(words, inside) ? inside + (after ? 1 : -1) : inside;
}

function momentOf(draft: DraftMoment): DraftMoment {
  return { words: draft.words, runs: draft.runs, selection: draft.selection };
}

/** Where a draft's selection begins and ends, the lesser place first. */
function spanOf({ selection }: DraftMoment): [from: number, to: number] {
  return [Math.min(selection.anchor, selection.focus), Math.max(selection.anchor, selection.focus)];
}

/** The marks a letter typed at a place in a draft's words is given, when nothing set says otherwise. */
function marksTypedAt(draft: TextDraft, place: number): TextMarks {
  return draft.words === '' ? draft.blank : marksTyped(draft.runs, place, place);
}

/**
 * The marks that the buttons for them show for a draft: with a caret, those
 * of what is typed next, and with words selected, those all of them have.
 */
export function marksOf(draft: TextDraft): TextMarks {
  const [from, to] = spanOf(draft);
  return to > from ? marksAt(draft.runs, from, to) : (draft.typing ?? marksTypedAt(draft, from));
}

/**
 * Whether a change is part of the step before it, or a step of its own.
 *
 * This is Chrome's own rule for a text box, as it was measured before the
 * draft took its Undo over (phase 3, stage 8-0), so that Undo in a box goes
 * back by what it always did. A run of typing is one step, however long and
 * however slowly typed. Deleting after typing begins a step; single
 * characters deleted one after another are one step, and typing that
 * follows deleting is part of it. A word or a line deleted always begins a
 * step, which single characters deleted after it are part of. What a
 * composing keyboard commits is part of the typing before it, and nothing
 * is part of the same step after it. A paste, a cut or a drop is always a
 * step by itself. And a step is closed, so that nothing more is part of it,
 * when the selection moves, and by an undo or a redo.
 *
 * It is Chrome's in all but one thing, left out as an accident of Chrome's
 * and not a rule: there, Backspace straight after the key that deletes
 * forward begins a step, though that key after Backspace does not.
 */
function joins(open: TextDraft['open'], kind: EditKind): boolean {
  if (open === null || kind === 'other' || kind === 'deletingMore') return false;
  return kind === 'deleting' ? open === 'deleting' : true;
}

/**
 * The draft with what is selected changed, as an arrow or a click changes
 * it. The places are kept inside the words. A selection that has moved
 * closes the step, so that what is typed next is a new one. The draft goes
 * on holding the selection when the keyboard is taken elsewhere, for
 * whatever is pressed there that is about the words selected.
 */
export function selected(draft: TextDraft, anchor: number, focus: number): TextDraft {
  const selection = { anchor: placeIn(draft.words, anchor), focus: placeIn(draft.words, focus) };
  if (selection.anchor === draft.selection.anchor && selection.focus === draft.selection.focus) return draft;
  return { ...draft, selection, open: null, typing: null };
}

/**
 * The draft with the words from `start` to `end` taken out and `text` put
 * in their place: the one way a draft's words change. Typing is this with
 * nothing taken out, deleting is this with nothing put in.
 *
 * @param selection what is selected afterwards, if not a caret after what was put in
 */
export function replaced(draft: TextDraft, start: number, end: number, text: string, kind: EditKind, selection?: TextSelection): TextDraft {
  const from = placeIn(draft.words, Math.min(start, end));
  // A span that takes in half a character takes in all of it. A place with no span is not one: it stays the one place.
  const to = start === end ? from : placeIn(draft.words, Math.max(start, end), true);
  if (from === to && text === '') return draft;

  const words = draft.words.slice(0, from) + text + draft.words.slice(to);
  const left = selection ?? { anchor: from + text.length, focus: from + text.length };
  // What was set for the caret holds for a change made at the caret, and goes on holding after it.
  const [caret, caretEnd] = spanOf(draft);
  const set = caret === caretEnd && from <= caret && caret <= to ? draft.typing : null;
  const marks = set ?? (to > from ? marksTyped(draft.runs, from, to) : marksTypedAt(draft, from));
  const after: DraftMoment = { words, runs: runsReplaced(draft.runs, from, to, text.length, marks), selection: { anchor: placeIn(words, left.anchor), focus: placeIn(words, left.focus) } };
  const open = kind === 'typing' ? kind : kind === 'deleting' || kind === 'deletingMore' ? 'deleting' : null;
  // A box emptied goes on typing as the words that went were marked, though not in any link they were.
  const typing = set ?? (words === '' && to > from ? marksPending(marks) : null);
  return { ...stepped(draft, after, joins(draft.open, kind)), open, typing };
}

/** The draft after a step that left it as `after`: a step of its own to undo, or part of the one before. */
function stepped(draft: TextDraft, after: DraftMoment, joined: boolean): TextDraft {
  const last = draft.undoable.at(-1);
  const undoable = last && joined ? [...draft.undoable.slice(0, -1), { before: last.before, after }] : [...draft.undoable, { before: momentOf(draft), after }];
  return { ...draft, ...after, undoable, redoable: [] };
}

/**
 * The draft after a mark is pressed, by its button or its keys.
 *
 * With words selected it is put on all of them, or taken off all of them if
 * every one had it, and that is a step of its own to undo. With only a
 * caret no word changes and there is nothing to undo: what is typed next
 * has the mark, or is without it.
 */
export function marked(draft: TextDraft, mark: TextMark): TextDraft {
  const [from, to] = spanOf(draft);
  if (from === to) return { ...draft, typing: marksPending(marksToggled(marksOf(draft), mark)) };
  const after = { ...momentOf(draft), runs: runsToggled(draft.runs, from, to, mark) };
  return { ...stepped(draft, after, false), open: null, typing: null };
}

/** The web link that the control for one shows for a draft: the one its caret is in, or every word selected in it, and how far that link reaches. */
export function linkOf(draft: TextDraft): LinkAt | null {
  return linkAt(draft.runs, ...spanOf(draft));
}

/** What the control for a web link on words shows for a draft, and what it can do there. */
export interface DraftLink {
  /** The one link the caret is in, or that every word selected is in. */
  readonly link: LinkAt | null;
  /** True if an address given now would go on some words: there are words selected, or a link at the caret to change. */
  readonly canSet: boolean;
  /** True if there is a link to take off: the one at the caret, or one on any of the words selected. */
  readonly canRemove: boolean;
}

export function linkControlOf(draft: TextDraft): DraftLink {
  const [from, to] = spanOf(draft);
  const link = linkOf(draft);
  return { link, canSet: to > from || link !== null, canRemove: linked(draft, null) !== draft };
}

/**
 * The draft after a web link is given by the control for one, or with
 * `null` taken off. With words selected it is put on exactly those, in
 * place of any link some of them were in, or taken off exactly those. With
 * only a caret, it is the whole of the link the caret is in that is given
 * the address or taken off, and a caret in no link changes nothing.
 *
 * It is a step of its own to undo, and ends a step that was being typed.
 * The very draft that was given, with no step, if no letter's link changes.
 */
export function linked(draft: TextDraft, address: string | null): TextDraft {
  const [from, to] = spanOf(draft);
  const over = to > from ? { start: from, end: to } : linkOf(draft);
  const runs = over ? runsLinked(draft.runs, over.start, over.end, address) : draft.runs;
  if (sameRuns(runs, draft.runs)) return draft;
  return { ...stepped(draft, { ...momentOf(draft), runs }, false), open: null };
}

/**
 * The color that the control for it shows for a draft of a box of a color:
 * with words selected, the one color all of them are drawn in, and with a
 * caret, the color of what is typed next. `null` where the words are not
 * all one color, or are drawn as a web link is, which is no color a lesson
 * holds (`colorDrawn`).
 *
 * The box's color is given because a draft does not hold it. A letter in a
 * draft has a color only if it was given one of its own, and is otherwise
 * the color of its box, whatever that is or comes to be.
 */
export function colorOf(draft: TextDraft, boxColor: string): string | null {
  const [from, to] = spanOf(draft);
  if (to > from) return colorAt(draft.runs, from, to, boxColor);
  // What is typed is in the link its place is in, whatever is set for it: `runsReplaced` says so, and this says it after it.
  return colorDrawn({ ...(draft.typing ?? marksTypedAt(draft, from)), link: linkOf(draft)?.address }, boxColor);
}

/** What the control for a color shows for a draft. */
export interface DraftColor {
  /** The one color, as `colorOf` says it. */
  readonly color: string | null;
  /** True if there is none to show because the words selected are drawn in more than one. */
  readonly mixed: boolean;
}

export function colorControlOf(draft: TextDraft, boxColor: string): DraftColor {
  return { color: colorOf(draft, boxColor), mixed: colorsMixed(draft.runs, ...spanOf(draft), boxColor) };
}

/**
 * The draft after a color is picked by the control for it.
 *
 * With words selected it is put on all of them, in place of any color each
 * had, and that is a step of its own to undo, which ends a step that was
 * being typed. The very draft that was given, with no step, if every one
 * of them had it already. With only a caret no word changes and there is
 * nothing to undo: what is typed next is that color, with whatever marks
 * it was going to have.
 */
export function colored(draft: TextDraft, color: string): TextDraft {
  const [from, to] = spanOf(draft);
  if (from === to) return { ...draft, typing: marksPending({ ...marksOf(draft), color }) };
  const runs = runsColored(draft.runs, from, to, color);
  if (sameRuns(runs, draft.runs)) return draft;
  return { ...stepped(draft, { ...momentOf(draft), runs }, false), open: null, typing: null };
}

/**
 * The one change that turns words as they were into words as they are: a
 * span of the first and what is in its place in the second, or `null` if
 * they are the same. Found by what the two begin and end alike.
 *
 * That alone does not say where a letter went among letters like it: an
 * "a" typed into "aaa" could be any of four. The browser leaves the caret
 * at the end of what it changed, so `endsAt`, where the selection now ends,
 * settles it: as much of what follows that place as was there before is
 * taken to be untouched. Where `endsAt` is not the end of the change, the
 * change is still a true one, only not placed by it.
 */
export function changeBetween(before: string, after: string, endsAt: number): { start: number; end: number; text: string } | null {
  if (before === after) return null;
  const most = Math.min(before.length, after.length);
  const alikeAtEnd = (from: number, upTo: number): number => {
    let count = from;
    while (count < upTo && before[before.length - 1 - count] === after[after.length - 1 - count]) count++;
    return count;
  };
  // What follows the caret first, then what comes before the change, then whatever more of the end is alike.
  let tail = alikeAtEnd(0, Math.min(most, Math.max(0, after.length - endsAt)));
  let head = 0;
  while (head < most - tail && before[head] === after[head]) head++;
  tail = alikeAtEnd(tail, most - head);

  // Two characters that share a half differ as wholes: the half they share is part of the change.
  if (isFirstHalf(before[head - 1]) && (isSecondHalf(before[head]) || isSecondHalf(after[head]))) head--;
  if (isSecondHalf(before[before.length - tail]) && (isFirstHalf(before[before.length - tail - 1]) || isFirstHalf(after[after.length - tail - 1]))) tail--;
  return { start: head, end: before.length - tail, text: after.slice(head, after.length - tail) };
}

/**
 * The change that put other words in place of exactly those a draft has
 * selected, if that is what made its words the ones given: they are the old
 * words with something where the selected ones were, and the caret is left
 * just after it, as the browser leaves it after typing or pasting over a
 * selection, or deleting one. `null` with nothing selected, and for words
 * that came about some other way.
 *
 * This is asked before the words are compared, because comparing cannot
 * tell: "that" typed over "this" begins with the letter the old word began
 * with, and by the letters alone that one was never replaced. It was, and
 * what is put in takes its marks, and is in a link or not, by all that it
 * replaced.
 */
function changeOfSelected(draft: DraftMoment, words: string, endsAt: number): { start: number; end: number; text: string } | null {
  const [from, to] = spanOf(draft);
  const after = draft.words.length - to;
  const isInPlace = to > from && endsAt === words.length - after && endsAt >= from && words.startsWith(draft.words.slice(0, from)) && words.endsWith(draft.words.slice(to));
  return isInPlace ? { start: from, end: to, text: words.slice(from, endsAt) } : null;
}

/**
 * The draft brought up to the words and the selection the box now has,
 * after the browser has typed in it: the difference is made one change to
 * the draft. With no words changed it is the selection alone that moved.
 *
 * The draft is told what is selected before each thing the browser does to
 * the box. So where it has words selected and the new words are the old
 * with something in their place, that is the change (`changeOfSelected`).
 * Only otherwise is it found by comparing the words (`changeBetween`).
 */
export function followed(draft: TextDraft, words: string, selection: TextSelection, kind: EditKind): TextDraft {
  if (words === draft.words) return selected(draft, selection.anchor, selection.focus);
  const endsAt = Math.max(selection.anchor, selection.focus);
  const change = changeOfSelected(draft, words, endsAt) ?? changeBetween(draft.words, words, endsAt)!;
  return replaced(draft, change.start, change.end, change.text, kind, selection);
}

/**
 * The draft as it was before its last step, with the selection as it was
 * then. The same draft if there is nothing to undo.
 */
export function undone(draft: TextDraft): TextDraft {
  const step = draft.undoable.at(-1);
  if (!step) return draft;
  return { ...draft, ...step.before, undoable: draft.undoable.slice(0, -1), redoable: [...draft.redoable, step], open: null, typing: null };
}

/**
 * The draft with the step last undone done again, and the selection as that
 * step left it. The same draft if there is nothing to redo.
 */
export function redone(draft: TextDraft): TextDraft {
  const step = draft.redoable.at(-1);
  if (!step) return draft;
  return { ...draft, ...step.after, undoable: [...draft.undoable, step], redoable: draft.redoable.slice(0, -1), open: null, typing: null };
}

/** The browser's names for the changes that are typing, that delete a character, and that delete a word or a line, as it gives them with each change to a box. */
const TYPING = new Set(['insertText', 'insertLineBreak', 'insertParagraph']);
const DELETING = /^deleteContent(Backward|Forward)$/;
const DELETING_MORE = /^delete(Word|SoftLine|HardLine)(Backward|Forward)$/;

/**
 * The kind of a change, from the name the browser gives it (`InputEvent.inputType`). One it has no name for, or
 * a name not known here, is the kind that is a step by itself.
 */
export function editKindOf(inputType: string): EditKind {
  if (TYPING.has(inputType)) return 'typing';
  if (DELETING.test(inputType)) return 'deleting';
  return DELETING_MORE.test(inputType) ? 'deletingMore' : 'other';
}
