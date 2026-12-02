import type { TextObject } from '../format';
import { TEXT_LINE_HEIGHT } from '../model';
import type { Size, TextMeasurer, TextStyle } from '../model';
import { createObjectElement } from './object-element';

/** Makes the element for a saved text box, to be placed in the page surface. */
export function createTextElement(): HTMLDivElement {
  return createObjectElement('op-text');
}

/** The narrowest a self-sizing box may be forced to wrap, in points. */
const MIN_WRAP_WIDTH = 72;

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
    // Hug the text, but never run off the right edge of the page.
    style.width = 'max-content';
    style.maxWidth = `${Math.max(MIN_WRAP_WIDTH, pageWidth - look.x)}px`;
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

/** Draws a saved text box into its element: its place, its formatting and its words. */
export function drawTextObject(element: HTMLElement, text: TextObject, pageWidth: number): void {
  styleTextBox(element, { ...text, autoWidth: text.autoWidth ?? false }, pageWidth);
  if (element.textContent !== text.text) element.textContent = text.text;
}

/** Measures text boxes as the page draws them, in points. */
export interface TextRuler {
  /** The size of a box with this look holding these words. */
  measure(look: TextBoxLook, words: string, pageWidth: number): Size;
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
  const measure = (look: TextBoxLook, words: string, pageWidth: number): Size => {
    const host = document.createElement('div');
    host.className = 'op-surface';
    host.style.visibility = 'hidden';
    const element = createTextElement();
    styleTextBox(element, look, pageWidth);
    element.textContent = words;
    host.append(element);
    sheet.append(host);
    const box = element.getBoundingClientRect();
    host.remove();
    return { width: box.width, height: box.height };
  };
  return {
    measure,
    measureText: (text, pageWidth) => measure({ ...text, autoWidth: text.autoWidth ?? false }, text.text, pageWidth),
  };
}
