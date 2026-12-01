import { TEXT_LINE_HEIGHT } from '../model';
import type { TextStyle } from '../model';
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
