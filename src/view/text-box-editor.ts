import { cleanText } from '../model';
import type { TextStyle } from '../model';
import { createObjectElement } from './object-element';
import { styleTextBox } from './text-box';
import type { TextBoxLook } from './text-box';

/**
 * A text box that can be typed in, placed in the page surface exactly where
 * the saved box is or will be. It takes plain text only.
 */
export class TextBoxEditor {
  readonly element: HTMLDivElement;
  readonly #surface: HTMLElement;
  readonly #pageWidth: number;
  #look: TextBoxLook;

  constructor(surface: HTMLElement, look: TextBoxLook, text: string, pageWidth: number) {
    this.#surface = surface;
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
    // The surface is scaled to fit the window. Measure in its own units.
    const scale = this.#surface.getBoundingClientRect().width / this.#surface.offsetWidth || 1;
    const width = this.element.getBoundingClientRect().width / scale;
    return { text: cleanText(this.element.innerText), width: Math.max(1, Math.ceil(width * 100) / 100) };
  }

  destroy(): void {
    this.element.remove();
  }
}
