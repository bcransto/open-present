import type { TextAlign, TextObject, TextRun } from '../format';
import { A_PICKED_COLOUR, isPickedColour } from './colour';
import { saved } from './hundredths';
import { NARROWEST_TEXT_BOX } from './kinds';
import { colorsIn, runsColored, runsMarked, runsOf, runsReplaced, runsSettled, runsWith } from './runs';
import type { TextMark } from './runs';
import { TEXT_LINE_HEIGHT } from './text-hold';

/**
 * The formatting of a text box as a whole: what a box is given when it is
 * made, and what the controls set of one that is selected. Bold and italic
 * here are the box's own, for every letter of it. Marks on words inside a
 * box are beside this, in its `runs`: see `src/model/runs.ts`.
 */
export interface TextStyle {
  fontSize: number;
  bold: boolean;
  italic: boolean;
  align: TextAlign;
  color: string;
}

/**
 * What can be asked of a whole text box that is already there: any of its
 * formatting, and underlining for every letter of it or for none.
 * Underlining is no field of a box. It is a mark on its words, and asked
 * of the whole box it is put on all of them. Bold, italic and a color
 * asked of the whole box are the box's own, and are taken off its words.
 */
export interface TextRestyle extends Partial<TextStyle> {
  underline?: boolean;
}

export const DEFAULT_TEXT_STYLE: Readonly<TextStyle> = {
  fontSize: 18,
  bold: false,
  italic: false,
  align: 'left',
  color: '#1c2530',
};

/** The smallest and the largest text can be made, in points. A lesson file can hold text of any size above nothing. */
export const SMALLEST_TEXT_SIZE = 4;
export const LARGEST_TEXT_SIZE = 400;
/** Text is made a number of these in size, in points: a whole number. */
export const TEXT_SIZE_STEP = 1;

/**
 * The size a typed number makes text: a whole number of points, no smaller
 * and no larger than text can be made. The size field asks here, so this is
 * every size the app gives.
 */
export function textSizeFrom(typed: number): number {
  return Math.min(LARGEST_TEXT_SIZE, Math.max(SMALLEST_TEXT_SIZE, Math.round(typed / TEXT_SIZE_STEP) * TEXT_SIZE_STEP));
}

/**
 * Why formatting is not what the text controls give, in words for whoever
 * asked for it, or `null` if it is. It goes by the size and the colour,
 * and by bold, italic and underlining being on or off and nothing else:
 * a whole box is given those through `markedThroughout`, which would take
 * any other value for one of the two. The way lines are set has no value
 * a lesson file can hold and a control cannot give.
 *
 * Only what is given is looked at, so that a change to one thing is not
 * refused for another that the text already has. And this is for
 * formatting being made or changed: a lesson that was saved with more
 * than the controls give is opened, worked on and saved as it is.
 */
export function textStyleRefused(given: Readonly<Partial<Record<keyof TextRestyle, unknown>>>): string | null {
  const { fontSize, color } = given;
  for (const mark of ['bold', 'italic', 'underline'] as const) {
    if (mark in given && typeof given[mark] !== 'boolean') return `${mark} must be true or false.`;
  }
  if ('fontSize' in given && !(typeof fontSize === 'number' && textSizeFrom(fontSize) === fontSize)) {
    return `fontSize must be a whole number from ${SMALLEST_TEXT_SIZE} to ${LARGEST_TEXT_SIZE}, which are the sizes the app makes text.`;
  }
  if ('color' in given && !isPickedColour(color)) return `color must be ${A_PICKED_COLOUR}.`;
  return null;
}

export function textStyleOf(object: TextObject): TextStyle {
  const { fontSize, bold, italic, align, color } = object;
  return { fontSize, bold, italic, align, color };
}

/**
 * Words as typed, tidied for saving, with the marks on them: one kind of
 * line break, and no empty lines at the end. This is the one tidying there
 * is. Each thing it does to the words it does to the marks, so that a mark
 * stays on the letters it was on.
 */
export function cleanWords(typed: string, runs: readonly TextRun[]): { words: string; runs: readonly TextRun[] } {
  let words = typed;
  let marks = runs;
  for (let at = words.indexOf('\r'); at >= 0; at = words.indexOf('\r', at + 1)) {
    const end = words[at + 1] === '\n' ? at + 2 : at + 1;
    words = `${words.slice(0, at)}\n${words.slice(end)}`;
    marks = runsReplaced(marks, at, end, 1);
  }
  const kept = words.replace(/\n+$/, '');
  return { words: kept, runs: runsReplaced(marks, kept.length, words.length, 0) };
}

/** Text as typed, tidied for saving: one kind of line break, and no empty lines at the end. */
export function cleanText(typed: string): string {
  return cleanWords(typed, []).words;
}

/**
 * The marks of every letter of a text box, as each letter is drawn: the
 * marks on its words with the box's own laid on every letter. A letter is
 * bold if the box is or its stretch is, and this is where that is said.
 * A box being typed in works on these, where the box's own bold is no
 * different from a word's, and `asSaved` sorts them back when it is left.
 */
export function markedOf(text: Pick<TextObject, 'text' | 'runs' | 'bold' | 'italic'>): TextRun[] {
  return runsWith(runsOf(text), text.text.length, { bold: text.bold, italic: text.italic });
}

/**
 * How a text box of a color says the marks of every letter of words this
 * long: the other way from `markedOf`. Bold or italic on every letter is
 * the box's own, and so is a color that every letter has. What is left is
 * its words', with no such field at all when nothing is left. What is the
 * box's and what is its words' is sorted in one place, `runsSettled`.
 *
 * @param color the color the box has, which it keeps unless every letter has another
 */
export function asSaved(marked: readonly TextRun[], length: number, color: string): Pick<TextObject, 'bold' | 'italic' | 'color' | 'runs'> {
  const settled = runsSettled(marked, length, color);
  return { bold: settled.bold, italic: settled.italic, color: settled.color, runs: settled.runs.length > 0 ? [...settled.runs] : undefined };
}

/**
 * How a text box says its marks once one of them is put on every letter of
 * it, or taken off every letter: what a control does to a box that is
 * selected and not being typed in. For bold and italic that is the box's
 * own field, with no word left marked so.
 */
export function markedThroughout(text: Pick<TextObject, 'text' | 'runs' | 'bold' | 'italic' | 'color'>, mark: TextMark, on: boolean): Pick<TextObject, 'bold' | 'italic' | 'color' | 'runs'> {
  const { length } = text.text;
  return asSaved(runsMarked(markedOf(text), 0, length, mark, on), length, text.color);
}

/**
 * How a text box says its color and its marks once the whole of it is given
 * a color: what the color control does to a box that is selected and not
 * being typed in. The color is the box's own, and no word keeps one of its
 * own, as no word stays bold in a box made bold. So words that are a web
 * link are a link's color again. Marks with no color among them are left
 * as they were written.
 */
export function coloredThroughout(text: Pick<TextObject, 'text' | 'runs'>, color: string): Pick<TextObject, 'color' | 'runs'> {
  const marks = runsOf(text);
  if (colorsIn(marks).length === 0) return { color, runs: text.runs };
  const left = runsColored(marks, 0, text.text.length, null);
  return { color, runs: left.length > 0 ? [...left] : undefined };
}

/** True for text with nothing to see in it. A box left like this is discarded. */
export function isBlank(text: string): boolean {
  return text.trim() === '';
}

/**
 * The width saved for a box that hugs its words, from how wide they measure:
 * rounded up to a hundredth of a point, so that a box later told to wrap at
 * its saved width is never a hair too narrow for the words it held.
 */
export function hugWidth(measured: number): number {
  return Math.max(1, Math.ceil(measured * 100) / 100);
}

/** How far inside the page's right and bottom edges the corner of a new text box is kept, in points, so that some of the box is on the page. */
const CORNER_ON_PAGE = 10;

/** Keeps a box's top-left corner on the page, so it cannot be dragged out of reach. */
export function keepOnPage(
  x: number,
  y: number,
  pageSize: readonly [number, number],
): [x: number, y: number] {
  const clamp = (value: number, max: number): number => Math.min(Math.max(value, 0), Math.max(0, max));
  return [clamp(x, pageSize[0] - CORNER_ON_PAGE), clamp(y, pageSize[1] - CORNER_ON_PAGE)];
}

/**
 * Where the top-left corner of a new text box goes, for where it is wanted:
 * kept on the page, so that the box can be found, and on the hundredths of a
 * point, as it is saved. The Text tool and the editing function both ask
 * here, so the box typed in is where the box that is kept is, and a box made
 * without a click cannot be put where a click could not put one.
 */
export function newTextBoxCorner(x: number, y: number, pageSize: readonly [number, number]): [x: number, y: number] {
  const [onX, onY] = keepOnPage(x, y, pageSize);
  return [saved(onX), saved(onY)];
}

/**
 * Where a new text box goes for a click at `point`: its left edge at the
 * click, and its first line centred on it, the way the I-beam cursor suggests.
 */
export function placeTextBox(
  point: readonly [number, number],
  fontSize: number,
  pageSize: readonly [number, number],
): [x: number, y: number] {
  return newTextBoxCorner(point[0], point[1] - (fontSize * TEXT_LINE_HEIGHT) / 2, pageSize);
}

/**
 * How wide a new text box can be, as a share of the width of its page, with what each is called. Which of them a
 * box is given is a setting of this Mac's; with none given, it is `DEFAULT_TEXT_BOX_SHARE`.
 *
 * A share and not a number of points, because pages come in several sizes:
 * half of any page is a box that is on it, with room beside it, where 300
 * points is half a Letter page and most of a small one. All of the page is as
 * far as its right edge, from wherever the box starts.
 */
export const TEXT_BOX_SHARES: ReadonlyArray<{ value: number; name: string }> = [
  { value: 0.25, name: 'A quarter of the page' },
  { value: 0.5, name: 'Half the page' },
  { value: 0.75, name: 'Three quarters of the page' },
  { value: 1, name: 'As far as the page’s right edge' },
];

/**
 * The share a new text box is given when it is given none: half. This is the one place that says it.
 * The command line tool's steps have no Mac's settings, and always give a box this.
 */
export const DEFAULT_TEXT_BOX_SHARE = 0.5;

/**
 * The width a new text box wraps at: `share` of its page, to a
 * hundredth of a point. One that starts too near the page's right edge for
 * that stops at the edge instead, so that what is typed in it is on the page,
 * and is never narrower than a text box can be made. Its left edge stays
 * where it was put: that is where the click was.
 *
 * The box being typed in and the box that is saved both ask here, and so
 * does a step of the command line tool.
 *
 * @param x where the box's left edge is, in points
 * @param share one of `TEXT_BOX_SHARES`
 */
export function newTextBoxWidth(pageWidth: number, x: number, share = DEFAULT_TEXT_BOX_SHARE): number {
  const wanted = Math.min(share * pageWidth, pageWidth - x);
  return saved(Math.max(NARROWEST_TEXT_BOX, wanted));
}
