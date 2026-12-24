import type { Page, TextObject } from '../format';
import { TEXT_LINE_HEIGHT, holdOf } from '../model';
import type { TextMeasurer, TextSize, TextStyle } from '../model';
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

/**
 * Draws a saved text box into its element: its place, its formatting and its
 * words, and the part of it that takes a press.
 *
 * The box itself takes no press, as the box round a shape takes none. Inside
 * it, beside its words, is an empty element that does: the box's hold, laid
 * where the model says a text box is picked up, which is where its words
 * are. So a press on the empty part of a wide box goes to whatever is under
 * it, and what the page lets be pressed is what the model says is held.
 */
export function drawTextObject(element: HTMLElement, text: TextObject, page: Page, measureText: TextMeasurer): void {
  styleTextBox(element, { ...text, autoWidth: text.autoWidth ?? false }, page.size[0]);
  const { words, hold } = partsOf(element);
  if (words.data !== text.text) words.data = text.text;
  // In the box's own frame, before it is turned: the element is turned as a whole, and its hold with it.
  const held = holdOf(text, page, measureText)!.box;
  hold.style.left = `${held.left - text.x}px`;
  hold.style.width = `${held.width}px`;
}

/** A text box's words and its hold, made the first time it is drawn. The hold is as deep as the box, which the stylesheet says. */
function partsOf(element: HTMLElement): { words: Text; hold: HTMLElement } {
  const [words, hold] = element.childNodes;
  if (words instanceof Text && hold instanceof HTMLElement) return { words, hold };
  const made = { words: document.createTextNode(''), hold: document.createElement('div') };
  made.hold.className = 'op-text-hold';
  element.replaceChildren(made.words, made.hold);
  return made;
}

/** Measures text boxes as the page draws them, in points. */
export interface TextRuler {
  /** The size of a box with this look holding these words, and where in it the words are. */
  measure(look: TextBoxLook, words: string, pageWidth: number): TextSize;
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
  const measure = (look: TextBoxLook, words: string, pageWidth: number): TextSize => {
    const host = document.createElement('div');
    host.className = 'op-surface';
    host.style.visibility = 'hidden';
    const element = createTextElement();
    styleTextBox(element, look, pageWidth);
    element.textContent = words;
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
    measureText: (text, pageWidth) => measure({ ...text, autoWidth: text.autoWidth ?? false }, text.text, pageWidth),
  };
}
