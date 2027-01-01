import type { Page, TextMarks, TextObject, TextRun } from '../format';
import { TEXT_LINE_HEIGHT, TEXT_MARKS, hasMark, holdOf, piecesOf, runsOf } from '../model';
import type { TextMark, TextMeasurer, TextSize, TextStyle } from '../model';
import { createObjectElement } from './object-element';

/** Makes the element for a saved text box, to be placed in the page surface. */
export function createTextElement(): HTMLDivElement {
  return createObjectElement('op-text');
}

/** The narrowest a self-sizing box may be forced to wrap, in points. */
const MIN_WRAP_WIDTH = 72;

/**
 * Where a box that hugs its words wraps, in points from its left edge. On the
 * page that is at the page's right edge, so that it never runs off it, and
 * no nearer than the narrowest a box is made to wrap.
 *
 * A box whose left edge is at the page's right edge or past it, parked on the
 * grey while a lesson is prepared, has no edge ahead of it to stop at. It
 * wraps at the page's own width, so that its words stay on the lines they
 * would be on at the page's left edge, and it comes back as it went. Without
 * that it was the narrowest box there is for as long as it was out there.
 */
function wrapWidthOf(x: number, pageWidth: number): number {
  return x >= pageWidth ? pageWidth : Math.max(MIN_WRAP_WIDTH, pageWidth - x);
}

/** Everything that decides how a text box looks, apart from its text. */
export interface TextBoxLook extends TextStyle {
  x: number;
  y: number;
  width: number;
  autoWidth: boolean;
}

/**
 * Positions and formats a `.op-text` element inside the page surface. Saved
 * boxes and the box being typed in both go through here, so text does not
 * shift when editing starts or ends.
 */
export function styleTextBox(element: HTMLElement, look: TextBoxLook, pageWidth: number): void {
  const style = element.style;
  style.left = `${look.x}px`;
  style.top = `${look.y}px`;
  if (look.autoWidth) {
    style.width = 'max-content';
    style.maxWidth = `${wrapWidthOf(look.x, pageWidth)}px`;
  } else {
    style.width = `${look.width}px`;
    style.maxWidth = '';
  }
  style.lineHeight = String(TEXT_LINE_HEIGHT);
  style.fontSize = `${look.fontSize}px`;
  style.fontWeight = look.bold ? '700' : '400';
  style.fontStyle = look.italic ? 'italic' : 'normal';
  style.textAlign = look.align;
  style.color = look.color;
}

/** The class that draws each mark, on the element round a stretch of words that has it. The stylesheet says what each looks like. */
const DRAWN_AS: Record<TextMark, string> = { bold: 'is-bold', italic: 'is-italic', underline: 'is-underlined', sub: 'is-sub', super: 'is-super' };

/**
 * The class that draws words that are a web link, which the stylesheet
 * says the look of, and, while teaching, lets take a press of their own.
 * That they are a link is all that is drawn of it: where it goes is the
 * lesson's to say, and no element is given an address the browser could
 * follow by itself.
 */
const DRAWN_AS_LINK = 'is-link';

/**
 * The class of words that have a color of their own. The color itself is
 * no class, since it may be any color: it is the one style of the element
 * (`nodeFor`). The class is there so that every element round words says
 * by its classes alone that something is drawn of them, and words with
 * none are the box's words and are in no element.
 */
const DRAWN_AS_COLORED = 'is-colored';

/** How a stretch of words with these marks is drawn, as the classes of the element round it: none for words drawn as the box draws them. */
function lookOf(marks: TextMarks): string {
  return [...TEXT_MARKS.filter((mark) => hasMark(marks, mark)).map((mark) => DRAWN_AS[mark]), ...(marks.link === undefined ? [] : [DRAWN_AS_LINK]), ...(marks.color === undefined ? [] : [DRAWN_AS_COLORED])].join(' ');
}

/** A stretch of a box's words that is drawn one way throughout. */
interface DrawnWords {
  words: string;
  /** The classes it is drawn by, or none for words drawn as the box draws them. */
  look: string;
  /** The web address it opens, if it is a link. Not drawn, but two links that touch and open different pages are two stretches. */
  link?: string;
  /** The color it has of its own, if it has one: what its element is styled with, as the browser writes that style. */
  ink: string | null;
}

/**
 * The style that draws words in a color, as the browser writes it on an
 * element. It is the browser's own writing of it that is kept and looked
 * for, so that what `nodeFor` puts on an element and what `isDrawnAs`
 * looks for there are the same text, whatever way the lesson wrote the
 * color.
 */
function inkOf(color: string): string | null {
  const probe = document.createElement('span');
  probe.style.color = color;
  return probe.getAttribute('style');
}

/**
 * The words of a box as they are drawn: in stretches, each drawn one way.
 * Two stretches whose marks differ only by one this build does not know,
 * and so does not draw, are one stretch here. Two that differ by the web
 * address they open are drawn alike and are still two, so that no stretch
 * is ever part of two links: a press on one is a press on the link of its
 * first letter (`placeDrawnBy`).
 */
function drawnWords(words: string, runs: readonly TextRun[]): DrawnWords[] {
  const drawn: DrawnWords[] = [];
  for (const { text, marks } of piecesOf(words, runs)) {
    const look = lookOf(marks);
    const last = drawn.at(-1);
    const ink = marks.color === undefined ? null : inkOf(marks.color);
    if (last?.look === look && last.link === marks.link && last.ink === ink) last.words += text;
    else drawn.push({ words: text, look, link: marks.link, ink });
  }
  return drawn;
}

/** The classes of the element round marked words, which begin with this and go on with those of its marks. Words with a color of their own have one attribute more, the style that is their color, and no element has any other. */
const MARKED = 'op-run ';

/** What is drawn for a stretch of words: the words alone where they are drawn as the box draws them, and an element round them otherwise. */
function nodeFor({ words, look, ink }: DrawnWords): Node {
  if (look === '') return document.createTextNode(words);
  const marked = document.createElement('span');
  marked.className = MARKED + look;
  if (ink !== null) marked.style.cssText = ink;
  marked.textContent = words;
  return marked;
}

/**
 * Draws words with their marks into a text box's element, in place of any
 * drawn there before. This is the one place that says how marked words are
 * drawn: a saved box, the box being typed in and a box that is only
 * measured all draw them here, so a word is as wide and as bold in one as
 * in another.
 *
 * @param before what the words are put before, if the element holds something after them that is not words
 */
export function drawWords(element: HTMLElement, words: string, runs: readonly TextRun[], before: ChildNode | null = null): void {
  while (element.firstChild && element.firstChild !== before) element.firstChild.remove();
  for (const stretch of drawnWords(words, runs)) element.insertBefore(nodeFor(stretch), before);
}

/**
 * The place in a text box's words of the first letter that an element in
 * the box draws, as the box's `runs` count places, or `null` if it is not
 * one of the elements `drawWords` put round a stretch of that box's words.
 * This is how a press on drawn words is told to the model, which knows
 * places in the words and not where they are on a page: every letter of a
 * stretch is marked as its first is.
 */
export function placeDrawnBy(box: HTMLElement, stretch: Element): number | null {
  if (stretch.parentElement !== box || !stretch.className.startsWith(MARKED)) return null;
  let place = 0;
  for (let before = stretch.previousSibling; before; before = before.previousSibling) place += (before.textContent ?? '').length;
  return place;
}

/**
 * The stretch of words a node in a text box's element draws, if it is one
 * that `nodeFor` makes: text, or an element round text that has its
 * classes, a style if its words have a color, and nothing else. Anything
 * more is not the app's drawing: an element of another kind, one inside
 * another, or an attribute the browser has written onto one, as Chrome
 * writes the look of a letter it deleted onto the element the caret is
 * left in. Chrome writes that as a style, which is why the style an
 * element has is handed on whole, to be held against the one style the
 * app would write: a color with anything added to it is not the app's.
 */
function stretchDrawnBy(node: Node): DrawnWords | null {
  if (node instanceof Text) return { words: node.data, look: '', ink: null };
  if (!(node instanceof HTMLSpanElement && node.className.startsWith(MARKED) && [...node.childNodes].every((child) => child instanceof Text))) return null;
  const ink = node.getAttribute('style');
  return node.attributes.length === (ink === null ? 1 : 2) ? { words: node.textContent, look: node.className.slice(MARKED.length), ink } : null;
}

/**
 * True if a text box's element holds exactly what `drawWords` would draw
 * for these words and marks, and nothing else. The one thing let pass is
 * text in more pieces than it was drawn in, which is how the browser leaves
 * what is typed. So a box that the browser has typed in is drawn again when
 * what it holds has come apart from what it should in any way, and is left
 * alone otherwise.
 */
export function isDrawnAs(element: HTMLElement, words: string, runs: readonly TextRun[]): boolean {
  const held: DrawnWords[] = [];
  for (const node of element.childNodes) {
    const stretch = stretchDrawnBy(node);
    if (!stretch) return false;
    const last = held.at(-1);
    // Pieces of text side by side are one stretch, and a piece with nothing in it is none. An element is always a stretch of its own.
    if (stretch.look === '' && last?.look === '') last.words += stretch.words;
    else if (stretch.look !== '' || stretch.words !== '') held.push(stretch);
  }
  const wanted = drawnWords(words, runs);
  return held.length === wanted.length && held.every((stretch, index) => stretch.words === wanted[index]!.words && stretch.look === wanted[index]!.look && stretch.ink === wanted[index]!.ink);
}

/** What each text box's element was last drawn from, so that words are drawn again only when they or their marks have changed. */
const lastDrawn = new WeakMap<HTMLElement, TextObject>();

/**
 * Draws a saved text box into its element: its place, its formatting and its
 * words, and the part of it that takes a press.
 *
 * The box itself takes no press, as the box round a shape takes none. Inside
 * it, after its words, is an empty element that does: the box's hold, laid
 * where the model says a text box is picked up, which is where its words
 * are. So a press on the empty part of a wide box goes to whatever is under
 * it, and what the page lets be pressed is what the model says is held.
 */
export function drawTextObject(element: HTMLElement, text: TextObject, page: Page, measureText: TextMeasurer): void {
  styleTextBox(element, { ...text, autoWidth: text.autoWidth ?? false }, page.size[0]);
  const hold = holdIn(element);
  const last = lastDrawn.get(element);
  // An object in a lesson is never altered, so the same words and the same list of marks are drawn already.
  if (last?.text !== text.text || last.runs !== text.runs) drawWords(element, text.text, runsOf(text), hold);
  lastDrawn.set(element, text);
  // In the box's own frame, before it is turned: the element is turned as a whole, and its hold with it.
  const held = holdOf(text, page, measureText)!.box;
  hold.style.left = `${held.left - text.x}px`;
  hold.style.width = `${held.width}px`;
}

/** A text box's hold, made the first time the box is drawn, and kept after its words. It is as deep as the box, which the stylesheet says. */
function holdIn(element: HTMLElement): HTMLElement {
  const last = element.lastElementChild;
  if (last instanceof HTMLElement && last.classList.contains('op-text-hold')) return last;
  const hold = document.createElement('div');
  hold.className = 'op-text-hold';
  element.append(hold);
  return hold;
}

/** Measures text boxes as the page draws them, in points. */
export interface TextRuler {
  /** The size of a box with this look holding these words, marked so, and where in it the words are. */
  measure(look: TextBoxLook, words: string, runs: readonly TextRun[], pageWidth: number): TextSize;
  /** The same for a saved text box, which is what the model asks for. */
  measureText: TextMeasurer;
}

/**
 * Makes a ruler for the text on a sheet. It draws a box exactly as the page
 * does, reads its size and takes it away again, all before the screen is next
 * painted. So it measures the look and words it is given, whether or not that
 * box is on the page in view, and never a drawing that is out of date.
 *
 * The box is drawn in the sheet beside the page's surface, not inside it. The
 * surface is scaled to fit the window, and a size read back through that
 * scaling comes out a few millionths of a point off. That is enough to tip a
 * width over to the next hundredth when it is rounded up for saving, so the
 * same words could be saved a different width at a different zoom. Out here a
 * size comes back exactly as it was laid out.
 */
export function createTextRuler(sheet: HTMLElement): TextRuler {
  const measure = (look: TextBoxLook, words: string, runs: readonly TextRun[], pageWidth: number): TextSize => {
    const host = document.createElement('div');
    host.className = 'op-surface';
    host.style.visibility = 'hidden';
    const element = createTextElement();
    styleTextBox(element, look, pageWidth);
    drawWords(element, words, runs);
    host.append(element);
    sheet.append(host);
    const box = element.getBoundingClientRect();
    // The rectangle round every line of the words, wherever the box sets them.
    const lines = document.createRange();
    lines.selectNodeContents(element);
    const around = lines.getBoundingClientRect();
    host.remove();
    return { width: box.width, height: box.height, words: { left: around.left - box.left, width: around.width } };
  };
  return {
    measure,
    measureText: (text, pageWidth) => measure({ ...text, autoWidth: text.autoWidth ?? false }, text.text, runsOf(text), pageWidth),
  };
}
