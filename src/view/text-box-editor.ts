import { cleanText, editKindOf, followed, hugWidth, redone, selected, startDraft, undone } from '../model';
import type { EditKind, TextDraft, TextSelection, TextStyle } from '../model';
import { isFieldTarget } from '../text-target';
import { createObjectElement } from './object-element';
import { styleTextBox } from './text-box';
import type { TextBoxLook, TextRuler } from './text-box';

/**
 * A text box that can be typed in, placed in the page surface exactly where
 * the saved box is or will be, turned as that is. It takes plain text only.
 *
 * The browser does the typing: the caret, the keys, a paste, a keyboard that
 * composes its characters. The app keeps its own record of the box beside
 * that, a draft (`src/model/text-draft.ts`), and after each thing the browser
 * does to the box the draft is brought up to it. The draft never types.
 * What it owns is the box's Undo and Redo: the browser's own are kept from
 * it, because they do not survive the box being drawn again by the app, and
 * the draft's steps are drawn back into the box instead. Which keys ask for
 * them is the keymap's to say (`src/keymap.ts`), as for any key.
 */
export class TextBoxEditor {
  readonly element: HTMLDivElement;
  readonly #ruler: TextRuler;
  readonly #pageWidth: number;
  #look: TextBoxLook;
  #draft: TextDraft;
  /**
   * True while a keyboard that composes its characters is part-way through
   * some. The box is the browser's alone until it has done. It is as the
   * browser last said: at the start and the end of a composition, and with
   * every change it makes to the box, which says whether it is part of
   * one. So a composition whose end was never told of is over, here, at
   * the next change that is not part of it.
   */
  #composing = false;
  /** The kind of change the browser has said it is about to make to the box, until it has made it. */
  #coming: EditKind | null = null;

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

    this.#draft = startDraft(text);
    this.element.addEventListener('beforeinput', this.#onBeforeInput);
    this.element.addEventListener('input', this.#onInput);
    this.element.addEventListener('compositionstart', this.#onCompositionStart);
    this.element.addEventListener('compositionend', this.#onCompositionEnd);
    this.element.addEventListener('keydown', this.#onKeyDown);
    this.element.addEventListener('pointerdown', this.#onPointerDown);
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
    // Whatever the box holds now is what is kept: characters still being composed are in it, and in no draft yet.
    const text = cleanText(this.#caughtUp().words);
    // Measured as the saved box will be, so the two always agree.
    const { width } = this.#ruler.measure(this.#look, text, [], this.#pageWidth);
    return { text, width: hugWidth(width) };
  }

  /** Takes back the last step of what was typed in the box since it was opened, if there is one. */
  undo(): void {
    this.#step(undone);
  }

  /** Puts back the step last taken back, if there is one. */
  redo(): void {
    this.#step(redone);
  }

  destroy(): void {
    this.element.remove();
  }

  /**
   * Before the browser changes the box. Its own Undo and Redo are always
   * kept from it. Asked for by its Edit menu, or by its keys where those
   * are not the app's, they are the draft's instead: unless the keyboard is
   * in a field, where the browser, finding nothing of the field's to undo,
   * reaches for the box. A field's Undo is the field's, as the keymap has
   * it for the app's keys. For anything else the selection is noted
   * as it is now: if the caret has been moved since the last change, that
   * ends the step, and it is what Undo puts back.
   *
   * The selection is noted here, and before each key and press in the box
   * acts, and not when the browser says it has changed
   * (`selectionchange`): the browser says so late, after the next key may
   * already have been typed, and says it once for several moves. A caret
   * moved away and back is found out by the key or the press that moved it
   * back, which sees where the one before had left it.
   */
  #onBeforeInput = (event: InputEvent): void => {
    if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
      event.preventDefault();
      if (!isFieldTarget(document.activeElement)) this.#step(event.inputType === 'historyUndo' ? undone : redone);
      return;
    }
    if (this.#hearsComposing(event)) return;
    this.#noteSelection();
    this.#coming = editKindOf(event.inputType);
  };

  /**
   * After the browser has changed the box. What kind of change it was is as
   * the browser named it beforehand. The name it gives afterwards is not to
   * be gone by: Chrome calls a Backspace that follows a deleted word another
   * deleted word. A change it never named beforehand is a step by itself.
   */
  #onInput = (event: Event): void => {
    if (this.#hearsComposing(event as InputEvent)) return;
    this.#follow(this.#coming ?? 'other');
    this.#coming = null;
  };

  #onCompositionStart = (): void => {
    this.#noteSelection();
    this.#composing = true;
  };

  #onCompositionEnd = (): void => {
    this.#composing = false;
    this.#follow('composed');
  };

  /** Before a key acts in the box, whatever the key: see `#onBeforeInput` for why the selection is noted then. */
  #onKeyDown = (event: KeyboardEvent): void => {
    if (!this.#composing && !event.isComposing) this.#noteSelection();
  };

  #onPointerDown = (): void => {
    if (!this.#composing) this.#noteSelection();
  };

  /** Takes the browser's word, given with a change to the box, for whether a composition is under way, and says what it was. */
  #hearsComposing(change: InputEvent): boolean {
    this.#composing = change.isComposing;
    return this.#composing;
  }

  /** The words the box holds, as they would be read for saving before they are tidied. */
  #words(): string {
    return this.element.innerText;
  }

  /** Brings the draft up to the box, after the browser has changed it: its words and what is selected, as one change. */
  #follow(kind: EditKind): void {
    this.#draft = followed(this.#draft, this.#words(), this.#selection() ?? this.#draft.selection, kind);
  }

  /**
   * The draft, brought up to what the box holds now. The box can be changed
   * with no word of it reaching here: by a script, by something added to
   * the browser, by a keyboard still composing. So the draft is asked for
   * here at the two moments it must not know less than the box: before a
   * step of it is drawn into the box, which would wipe out what it had not
   * heard of, and before the words are read to be saved. Such a change is
   * a step by itself.
   */
  #caughtUp(): TextDraft {
    this.#follow('other');
    return this.#draft;
  }

  /** Tells the draft what is selected in the box, if the selection is in it. Elsewhere, the draft keeps the last it was told. */
  #noteSelection(): void {
    const selection = this.#selection();
    if (selection) this.#draft = selected(this.#draft, selection.anchor, selection.focus);
  }

  /**
   * Takes the draft a step back or forward, and makes the box what the
   * draft then says. Not while a keyboard is part-way through composing,
   * however it is asked for: the box is that keyboard's alone until it has
   * done, and drawn again under it the box would lose what is being
   * composed. With nothing to undo or redo the box is left as it is.
   */
  #step(to: (draft: TextDraft) => TextDraft): void {
    if (this.#composing) return;
    const draft = to(this.#caughtUp());
    if (draft === this.#draft) return;
    this.#draft = draft;
    // A step of the draft's always changes the words, so the box is always drawn again here, as one run of plain text.
    this.element.textContent = draft.words;
    if (document.activeElement !== this.element) return;
    const [anchorNode, anchorOffset] = this.#pointAt(draft.selection.anchor);
    const [focusNode, focusOffset] = this.#pointAt(draft.selection.focus);
    window.getSelection()?.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
  }

  /** What is selected in the box, as places in its words, or `null` if the selection is not in the box. */
  #selection(): TextSelection | null {
    const selection = window.getSelection();
    const { anchorNode, focusNode } = selection ?? {};
    if (!selection || !anchorNode || !focusNode || !this.element.contains(anchorNode) || !this.element.contains(focusNode)) return null;
    return { anchor: this.#placeOf(anchorNode, selection.anchorOffset), focus: this.#placeOf(focusNode, selection.focusOffset) };
  }

  /**
   * How far into the box's words a point in the box is, counted in the text
   * the box holds before that point.
   *
   * That is the place in the words as they are read wherever the box holds
   * text alone, which is nearly always. The browser puts an element in a
   * box in two cases, and a place after such an element is given short by
   * the line break the element reads as. One is the line break that stands
   * in an emptied box, which the caret is never put after. The other is the
   * line the browser starts after pasted words that end with a line break.
   * A place given short there is still inside the words, and the draft
   * still holds the words exactly: only where Undo puts the caret back, in
   * a box that has had such a paste, can be a character out.
   */
  #placeOf(node: Node, offset: number): number {
    const before = document.createRange();
    before.selectNodeContents(this.element);
    before.setEnd(node, offset);
    return before.toString().length;
  }

  /** The point in the box that is a place in its words: the other way from `#placeOf`. */
  #pointAt(place: number): [node: Node, offset: number] {
    const walker = document.createTreeWalker(this.element, NodeFilter.SHOW_TEXT);
    let left = place;
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (left <= node.length) return [node, left];
      left -= node.length;
    }
    return [this.element, this.element.childNodes.length];
  }
}
