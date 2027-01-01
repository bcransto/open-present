import { isFields, isHexColor, isSameColor, isWebAddress } from '../format';
import type { TextMarks, TextObject, TextRun } from '../format';

/**
 * The marks on words inside a text box: which stretches of them are bold,
 * italic, underlined, or set below or above the line, which are a web
 * link, and which have a color of their own. Every rule about those
 * stretches is here, and nothing else works out where one starts or ends:
 * how they are read from a file, how they follow the words when the words
 * change, how a mark is turned on or off over some of them, and what marks
 * a place in the words has.
 *
 * A link is a mark like the others in all but one thing, which is said in
 * `linkAt`: new letters are in a link only when they are put inside one,
 * where the others are taken from the letter before.
 *
 * The stretches are kept in one form, which is the form a file is written
 * in: see `TextObject.runs`. Everything here but `runsIn` is given them in
 * that form and gives them back in it. Places are counted in UTF-16 units,
 * as a draft of an open box counts them (`src/model/text-draft.ts`), and
 * whoever asks gives places that are not between the two halves of a
 * character, as a draft's never are.
 */

/** The marks a button turns on and off. Below the line and above it are two buttons and one field: see `TextMarks.shift`. */
export const TEXT_MARKS = ['bold', 'italic', 'underline', 'sub', 'super'] as const;
export type TextMark = (typeof TEXT_MARKS)[number];

/** The marks that are there or not, in the order they are written. `shift` follows them, then `link`, then `color`, and then any this build does not know. */
const ON_OR_OFF = ['bold', 'italic', 'underline'] as const;

const isShift = (mark: TextMark): mark is 'sub' | 'super' => mark === 'sub' || mark === 'super';

/**
 * Marks as they are kept: a mark that is off is not there at all, and the
 * known ones come first, in one order, so that what is written does not
 * depend on how it was arrived at. A link that is no web address is a link
 * that is not there: a lesson with one is refused before it comes here, and
 * whatever else might bring one is not drawn as a link, nor opened. A color
 * that is none a box could have is likewise not there, and is never drawn.
 */
function kept(marks: TextMarks): TextMarks {
  const { bold, italic, underline, shift, link, color, ...later } = marks;
  const known = { bold, italic, underline };
  return {
    ...Object.fromEntries(ON_OR_OFF.flatMap((mark) => (known[mark] === true ? [[mark, true]] : []))),
    ...(shift === undefined ? {} : { shift }),
    ...(isWebAddress(link) ? { link } : {}),
    ...(isHexColor(color) ? { color } : {}),
    ...Object.fromEntries(Object.entries(later).filter(([, value]) => value !== undefined)),
  };
}

/** The marks of a stretch, without where it is. */
function marksOf(run: TextRun): TextMarks {
  const { start: _start, end: _end, ...marks } = run;
  return marks;
}

const stretch = (start: number, end: number, marks: TextMarks): TextRun => ({ start, end, ...kept(marks) });

/** Marks as one word, the same for the same marks however their keys are ordered: what two stretches are compared by. */
function nameOf(marks: TextMarks): string {
  return JSON.stringify(Object.entries(kept(marks)).sort(([one], [other]) => (one < other ? -1 : one > other ? 1 : 0)));
}

const isMarked = (marks: TextMarks): boolean => Object.keys(kept(marks)).length > 0;

/**
 * Stretches in the one form they are kept in: in order, with none that is
 * empty or has no mark, and neighbours that touch and are marked the same
 * made one. They must not lie over one another when they come here.
 */
function joined(pieces: readonly TextRun[]): TextRun[] {
  const out: TextRun[] = [];
  for (const piece of [...pieces].sort((one, other) => one.start - other.start)) {
    const marks = marksOf(piece);
    if (piece.end <= piece.start || !isMarked(marks)) continue;
    const last = out.at(-1);
    if (last && last.end === piece.start && nameOf(marksOf(last)) === nameOf(marks)) out[out.length - 1] = { ...last, end: piece.end };
    else out.push(stretch(piece.start, piece.end, marks));
  }
  return out;
}

/**
 * The marks of some words as a file gives them, in the form they are kept
 * in. This is the one rule for reading them, and it refuses nothing:
 *
 * - A stretch stops at the end of the words, and one wholly past it is
 *   left out. So is one that is empty or backwards, one with no mark, and
 *   anything that is not a stretch at all.
 * - A mark given as `false` is a mark not given. That is so of the marks
 *   this build knows: what a key it does not know is given as, is kept.
 * - A link that is not a web address is a link not given, and a color
 *   that is none a box could have is a color not given.
 * - An end that is between the two halves of a character is moved to after
 *   the character.
 * - A letter under several stretches has the marks of all of them, each
 *   laid over those before it in the list. So of two that set it below and
 *   above the line, the later is what it is.
 * - A key that is not known is kept, as a mark like any other.
 */
export function runsIn(words: string, given: unknown): TextRun[] {
  if (!Array.isArray(given)) return [];
  const whole = (at: number): number => {
    const within = Math.min(Math.max(at, 0), words.length);
    const splits = /[\uD800-\uDBFF]/.test(words[within - 1] ?? '') && /[\uDC00-\uDFFF]/.test(words[within] ?? '');
    return splits ? within + 1 : within;
  };
  const laid: TextRun[] = given.flatMap((run: unknown) => {
    if (!isFields(run) || !Number.isInteger(run.start) || !Number.isInteger(run.end)) return [];
    const { start, end, ...marks } = run as TextRun;
    return whole(start) < whole(end) && isMarked(marks) ? [stretch(whole(start), whole(end), marks)] : [];
  });
  // Between one end of any stretch and the next, every letter is under the same stretches.
  const edges = [...new Set(laid.flatMap((run) => [run.start, run.end]))].sort((one, other) => one - other);
  return joined(
    edges.slice(1).map((end, index) => {
      const start = edges[index]!;
      const over = laid.filter((run) => run.start <= start && run.end >= end);
      // Spread one over another, which keeps a key as a stretch's own whatever it is named. Assigned, one named `__proto__` would be lost.
      return stretch(start, end, over.reduce<TextMarks>((marks, run) => ({ ...marks, ...marksOf(run) }), {}));
    }),
  );
}

/** The marks on the words of a text box, in the form they are kept in, however its file gives them. */
export function runsOf(text: Pick<TextObject, 'text' | 'runs'>): TextRun[] {
  return runsIn(text.text, text.runs);
}

/** The marks of one letter, by its place: none if no stretch is over it. */
function marksOfLetter(runs: readonly TextRun[], at: number): TextMarks {
  const over = runs.find((run) => run.start <= at && at < run.end);
  return over ? marksOf(over) : {};
}

/** Where a link is among the words, all of it, and the web address it opens. */
export interface LinkAt {
  address: string;
  start: number;
  end: number;
}

/** The link one letter is in, by its place: the address, and as far each way as the letters beside it open the same one. */
function linkAround(runs: readonly TextRun[], at: number): LinkAt | null {
  const over = runs.findIndex((run) => run.start <= at && at < run.end);
  const address = runs[over]?.link;
  if (address === undefined) return null;
  // A link whose letters are not all bold, say, is several stretches that touch.
  const goesOn = (one: TextRun | undefined, next: TextRun | undefined): boolean => one?.link === address && next?.link === address && one.end === next.start;
  let [first, last] = [over, over];
  while (goesOn(runs[first - 1], runs[first])) first--;
  while (goesOn(runs[last], runs[last + 1])) last++;
  return { address, start: runs[first]!.start, end: runs[last]!.end };
}

/** Every link on the words, in order, each once and whole: for whatever lists them, as a description of a lesson does. */
export function linksIn(runs: readonly TextRun[]): LinkAt[] {
  const links: LinkAt[] = [];
  for (const run of runs) {
    // A stretch that starts inside the link before it is more of that link, with other marks.
    if (run.link !== undefined && run.start >= (links.at(-1)?.end ?? 0)) links.push(linkAround(runs, run.start)!);
  }
  return links;
}

/**
 * The link that a place in the words is in, or `null` if it is in none.
 * Letters from `start` to `end` are in a link if every one of them is, and
 * it is the same link. A caret, where `start` is `end`, is in a link only
 * if the letters on both sides of it are: at either end of a link it is
 * not in it, nor between two links that touch.
 *
 * This is the one thing that sets a link apart from the other marks, and it
 * is what new letters go by: those put in place of others are in the link
 * the others were all in, and those typed at a caret are in the link the
 * caret is in. So a link grows by what is typed inside it, and typing on
 * after its last word, or before its first, is not part of it.
 */
export function linkAt(runs: readonly TextRun[], start: number, end: number): LinkAt | null {
  const link = linkAround(runs, end > start ? start : start - 1);
  return link && link.end >= Math.max(end, start + 1) ? link : null;
}

/** Some marks without a link among them: what can be set for letters yet to be typed. Whether those are in a link is for where they are typed to say. */
export function marksPending(marks: TextMarks): TextMarks {
  const { link: _link, ...rest } = marks;
  return rest;
}

/**
 * The marks that words put in place of those from `start` to `end` take
 * when nothing else is said. Put in place of others, they take the marks of
 * the first letter they replace: a bold word typed over stays bold. Put in
 * at a caret, they take the marks of the letter before it, and at the very
 * start, where there is none, of the first letter. All but a link, which
 * they are in only where `linkAt` says that place is in one.
 */
export function marksTyped(runs: readonly TextRun[], start: number, end: number): TextMarks {
  return kept({ ...marksOfLetter(runs, end > start ? start : Math.max(start - 1, 0)), link: linkAt(runs, start, end)?.address });
}

/**
 * The marks once the words from `start` to `end` are taken out and `put`
 * units of others are put in their place: the one way marks follow a change
 * to the words. A stretch before the change stays, one after it moves
 * along, one the change reaches into is cut short there, and one wholly
 * inside it is gone.
 *
 * @param marks what the words put in are marked with, if not what `marksTyped` says. Never a link: whatever
 *   is given, they are in the link that place is in and no other.
 */
export function runsReplaced(runs: readonly TextRun[], start: number, end: number, put: number, marks: TextMarks = marksTyped(runs, start, end)): TextRun[] {
  const along = put - (end - start);
  const before = runs.filter((run) => run.start < start).map((run) => ({ ...run, end: Math.min(run.end, start) }));
  const after = runs.filter((run) => run.end > end).map((run) => ({ ...run, start: Math.max(run.start, end) + along, end: run.end + along }));
  return joined([...before, stretch(start, start + put, { ...marks, link: linkAt(runs, start, end)?.address }), ...after]);
}

/** The marks with those of every letter from `start` to `end` changed, each from what it has. A letter no stretch is over has none. */
function changed(runs: readonly TextRun[], start: number, end: number, change: (marks: TextMarks) => TextMarks): TextRun[] {
  const pieces: TextRun[] = [];
  let reached = start;
  for (const run of runs) {
    const from = Math.max(run.start, start);
    const to = Math.min(run.end, end);
    if (from >= to) {
      pieces.push(run);
      continue;
    }
    pieces.push({ ...run, end: start }, stretch(reached, from, change({})), stretch(from, to, change(marksOf(run))), { ...run, start: end });
    reached = to;
  }
  return joined([...pieces, stretch(reached, end, change({}))]);
}

/** True if a mark is among some marks. */
export function hasMark(marks: TextMarks, mark: TextMark): boolean {
  return isShift(mark) ? marks.shift === mark : marks[mark] === true;
}

/**
 * Some marks with one turned on or off. Below the line and above it are
 * one field, so turning either on takes the letters off the other: this is
 * where it is said that no letter is both.
 */
function marksWith(marks: TextMarks, mark: TextMark, on: boolean): TextMarks {
  const key = isShift(mark) ? 'shift' : mark;
  const { [key]: _was, ...rest } = marks;
  return kept(on ? { ...rest, [key]: isShift(mark) ? mark : true } : rest);
}

/** Some marks with one turned the other way from how it is among them. */
export function marksToggled(marks: TextMarks, mark: TextMark): TextMarks {
  return marksWith(marks, mark, !hasMark(marks, mark));
}

/** How many of the letters from `start` to `end` have a mark. */
function countWith(runs: readonly TextRun[], start: number, end: number, mark: TextMark): number {
  return runs.reduce((count, run) => count + (hasMark(run, mark) ? Math.max(0, Math.min(run.end, end) - Math.max(run.start, start)) : 0), 0);
}

/** True if every letter from `start` to `end` has a mark. Of no letters it is not true. */
export function isMarkedOver(runs: readonly TextRun[], start: number, end: number, mark: TextMark): boolean {
  return end > start && countWith(runs, start, end, mark) === end - start;
}

/** The marks with one put on every letter from `start` to `end`, or taken off every one. Over no letters, nothing. */
export function runsMarked(runs: readonly TextRun[], start: number, end: number, mark: TextMark, on: boolean): readonly TextRun[] {
  return end > start ? changed(runs, start, end, (marks) => marksWith(marks, mark, on)) : runs;
}

/**
 * The marks with one turned on or off over the letters from `start` to
 * `end`, as a button does to what is selected: on if any of those letters
 * lacks it, and off if every one has it.
 */
export function runsToggled(runs: readonly TextRun[], start: number, end: number, mark: TextMark): readonly TextRun[] {
  return runsMarked(runs, start, end, mark, !isMarkedOver(runs, start, end, mark));
}

/**
 * The marks with a web link put on every letter from `start` to `end`, in
 * place of any link each was in, or with `null` every one of them taken
 * out of the link it was in. Over no letters, nothing.
 */
export function runsLinked(runs: readonly TextRun[], start: number, end: number, address: string | null): readonly TextRun[] {
  return end > start ? changed(runs, start, end, (marks) => ({ ...marks, link: address ?? undefined })) : runs;
}

/**
 * The marks with a color put on every letter from `start` to `end`, in
 * place of any color each had of its own, or with `null` taken off every
 * one of them, which are then the color of their box. Over no letters,
 * nothing.
 */
export function runsColored(runs: readonly TextRun[], start: number, end: number, color: string | null): readonly TextRun[] {
  return end > start ? changed(runs, start, end, (marks) => ({ ...marks, color: color ?? undefined })) : runs;
}

/**
 * The color that words with some marks are drawn in, in a box of a color,
 * as far as a lesson says it: their own, and else the box's. But `null`
 * for words that are a web link and have none of their own. Those are
 * drawn as a link is, which is the stylesheet's to say and no color a
 * lesson holds.
 */
export function colorDrawn(marks: TextMarks, boxColor: string): string | null {
  return marks.color ?? (marks.link === undefined ? boxColor : null);
}

/**
 * The color at a place in the words of a box of a color, which is what the
 * control for it shows. At a caret, where `start` is `end`, it is the color
 * a letter typed there would be. Over some letters, it is the one color
 * every one of them is drawn in, as the first of them writes it, and `null`
 * where they are not all one color, or any is drawn as a link is.
 */
export function colorAt(runs: readonly TextRun[], start: number, end: number, boxColor: string): string | null {
  if (end <= start) return colorDrawn(marksTyped(runs, start, start), boxColor);
  const drawn = colorsDrawn(runs, start, end, boxColor);
  return drawn.every((color) => isDrawnAlike(color, drawn[0]!)) ? drawn[0]! : null;
}

/**
 * True if the letters from `start` to `end`, in a box of a color, are
 * drawn in more than one color: what the control for a color says of
 * words it can show no one color for. Words drawn as a link is are one
 * color among themselves, and are mixed with any others. Over no letters,
 * never.
 */
export function colorsMixed(runs: readonly TextRun[], start: number, end: number, boxColor: string): boolean {
  const drawn = colorsDrawn(runs, start, end, boxColor);
  return drawn.some((color) => !isDrawnAlike(color, drawn[0]!));
}

/** The color each stretch of the letters from `start` to `end` is drawn in, in order, as `colorDrawn` says it: with `null` for a link's. None over no letters. */
function colorsDrawn(runs: readonly TextRun[], start: number, end: number, boxColor: string): Array<string | null> {
  const drawn: Array<string | null> = [];
  let reached = start;
  for (const run of runs) {
    const [from, to] = [Math.max(run.start, start), Math.min(run.end, end)];
    if (from >= to) continue;
    // Letters between two stretches are under none, and are the color of the box.
    if (from > reached) drawn.push(boxColor);
    drawn.push(colorDrawn(run, boxColor));
    reached = to;
  }
  if (reached < end) drawn.push(boxColor);
  return drawn;
}

/** True if two colors, each as `colorDrawn` says one, are the same to look at. */
function isDrawnAlike(one: string | null, other: string | null): boolean {
  return one === null || other === null ? one === other : isSameColor(one, other);
}

/** A stretch of the words that has one color of its own throughout. */
export interface ColorAt {
  color: string;
  start: number;
  end: number;
}

/** Every stretch of the words that has a color of its own, in order, each once and whole, whatever other marks part its letters: for whatever lists them, as a description of a lesson does. */
export function colorsIn(runs: readonly TextRun[]): ColorAt[] {
  const colors: ColorAt[] = [];
  for (const run of runs) {
    if (run.color === undefined) continue;
    const last = colors.at(-1);
    if (last && last.end === run.start && last.color === run.color) last.end = run.end;
    else colors.push({ color: run.color, start: run.start, end: run.end });
  }
  return colors;
}

/**
 * The marks at a place in the words, which is what the buttons show. At a
 * caret, where `start` is `end`, they are what a letter typed there would
 * take. Over some letters, they are the marks every one of them has.
 */
export function marksAt(runs: readonly TextRun[], start: number, end: number): TextMarks {
  if (end <= start) return marksTyped(runs, start, start);
  const first = marksOfLetter(runs, start);
  const shared = Object.entries(first).filter(([key, value]) => {
    const alike = runs.filter((run) => nameOf({ [key]: run[key] }) === nameOf({ [key]: value }));
    return alike.reduce((count, run) => count + Math.max(0, Math.min(run.end, end) - Math.max(run.start, start)), 0) === end - start;
  });
  return Object.fromEntries(shared);
}

/** The marks with some laid on every letter of words this long, over what each has: as a box that is bold makes every letter of it bold. */
export function runsWith(runs: readonly TextRun[], length: number, marks: TextMarks): TextRun[] {
  return changed(runs, 0, length, (each) => ({ ...each, ...kept(marks) }));
}

/**
 * The marks of words this long, in a box of a color, sorted into what is
 * the whole box's and what is some words': how a box is saved.
 *
 * A box whose every letter is bold is a bold box, and says so by its own
 * `bold`, with no stretch that says it again, and italic likewise. That is
 * how a box was bold before words could be, so a box that is bold
 * throughout is saved as it always was. A box with no words has no letter
 * to be bold.
 *
 * Color is sorted the same way. A box whose every letter has the one color
 * of its own is a box of that color. And no stretch gives words the color
 * their box has, which they are drawn in without it: all but words that
 * are a web link, which without a color of their own are drawn in the
 * color of a link. So on those, and only those, the color of the box is
 * kept as theirs.
 */
export function runsSettled(runs: readonly TextRun[], length: number, color: string): { bold: boolean; italic: boolean; color: string; runs: readonly TextRun[] } {
  const [bold, italic] = [isMarkedOver(runs, 0, length, 'bold'), isMarkedOver(runs, 0, length, 'italic')];
  const withoutBold = bold ? runsMarked(runs, 0, length, 'bold', false) : runs;
  const words = italic ? runsMarked(withoutBold, 0, length, 'italic', false) : withoutBold;
  const own = colorsIn(words);
  const everyLetterIs = own.length > 0 && own[0]!.start === 0 && own.at(-1)!.end === length && own.every((each, index) => isSameColor(each.color, own[0]!.color) && each.start === (own[index - 1]?.end ?? 0));
  const ofBox = everyLetterIs ? own[0]!.color : color;
  const saysItAgain = (marks: TextMarks): boolean => marks.color !== undefined && marks.link === undefined && isSameColor(marks.color, ofBox);
  return { bold, italic, color: ofBox, runs: changed(words, 0, length, (marks) => (saysItAgain(marks) ? { ...marks, color: undefined } : marks)) };
}

/** Some words in pieces, each marked one way throughout, in order: what is drawn. Words under no stretch are pieces with no marks. */
export function piecesOf(words: string, runs: readonly TextRun[]): Array<{ text: string; marks: TextMarks }> {
  const pieces: Array<{ text: string; marks: TextMarks }> = [];
  let reached = 0;
  for (const run of [...runs, stretch(words.length, words.length, {})]) {
    if (run.start > reached) pieces.push({ text: words.slice(reached, run.start), marks: {} });
    if (run.end > run.start) pieces.push({ text: words.slice(run.start, run.end), marks: marksOf(run) });
    reached = run.end;
  }
  return pieces;
}

/** True if two lists of marks, each in the form they are kept in, mark the same letters the same way. */
export function sameRuns(one: readonly TextRun[], other: readonly TextRun[]): boolean {
  return one.length === other.length && one.every((run, index) => run.start === other[index]!.start && run.end === other[index]!.end && nameOf(marksOf(run)) === nameOf(marksOf(other[index]!)));
}
