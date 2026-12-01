import type { TextObject } from '../format';
import { TEXT_LINE_HEIGHT } from '../model';
import type { TextMeasurer, TextStyle } from '../model';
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

/**
 * Makes the measurer the model asks for: how big a text box is when drawn.
 *
 * It draws the box exactly as the page does, in the page's own surface, reads
 * its size and takes it away again, all before the screen is next painted. So
 * it measures the text object it is given, whether or not that box is on the
 * page in view, and never a drawing that is out of date.
 *
 * @param scale screen pixels per point in the surface, at the time of asking
 */
export function createTextMeasurer(surface: HTMLElement, scale: () => number): TextMeasurer {
  return (text, pageWidth) => {
    const element = createTextElement();
    drawTextObject(element, text, pageWidth);
    element.style.visibility = 'hidden';
    surface.append(element);
    const box = element.getBoundingClientRect();
    element.remove();
    return { width: box.width / scale(), height: box.height / scale() };
  };
}
