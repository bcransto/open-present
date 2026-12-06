import { cleanText, hugWidth } from '../model';
import type { TextStyle } from '../model';
import { createObjectElement } from './object-element';
import { styleTextBox } from './text-box';
import type { TextBoxLook, TextRuler } from './text-box';

/**
 * A text box that can be typed in, placed in the page surface exactly where
 * the saved box is or will be, turned as that is. It takes plain text only.
 */
export class TextBoxEditor {
  readonly element: HTMLDivElement;
  readonly #ruler: TextRuler;
  readonly #pageWidth: number;
  #look: TextBoxLook;

  /**
   * @param rotation how far the saved box is turned about its top-left corner, in degrees clockwise.
   *   The box typed in is turned the same, with the separate `rotate` property, so that it is still measured upright.
   */
  constructor(surface: HTMLElement, ruler: TextRuler, look: TextBoxLook, text: string, pageWidth: number, rotation = 0) {
    this.#ruler = ruler;
    this.#pageWidth = pageWidth;
    this.#look = look;

    this.element = createObjectElement('op-text');
    this.element.classList.add('op-text-editor');
    this.element.contentEditable = 'plaintext-only';
    this.element.spellcheck = false;
    this.element.setAttribute('role', 'textbox');
    this.element.setAttribute('aria-multiline', 'true');
    this.element.setAttribute('aria-label', 'Text box');
    this.element.textContent = text;
    styleTextBox(this.element, look, pageWidth);
    if (rotation !== 0) this.element.style.rotate = `${rotation}deg`;
    surface.append(this.element);
  }

  /**
   * Puts the caret in the box: at the given point on screen if it lands on
   * the text, otherwise at the end.
   */
  focus(at?: { clientX: number; clientY: number }): void {
    this.element.focus({ preventScroll: true });
    const selection = window.getSelection();
    if (!selection) return;

    const pointed = at ? document.caretRangeFromPoint(at.clientX, at.clientY) : null;
    const range = pointed && this.element.contains(pointed.startContainer) ? pointed : document.createRange();
    if (range !== pointed) {
      range.selectNodeContents(this.element);
      range.collapse(false);
    }
    selection.removeAllRanges();
    selection.addRange(range);
  }

  restyle(style: TextStyle): void {
    this.#look = { ...this.#look, ...style };
    styleTextBox(this.element, this.#look, this.#pageWidth);
  }

  /** The text as typed, tidied, and the box's width in points. */
  read(): { text: string; width: number } {
    const text = cleanText(this.element.innerText);
    // Measured as the saved box will be, so the two always agree.
    const { width } = this.#ruler.measure(this.#look, text, this.#pageWidth);
    return { text, width: hugWidth(width) };
  }

  destroy(): void {
    this.element.remove();
  }
}
