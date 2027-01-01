import type { TextMarks, TextRun } from '../format';
import { cleanWords, colorControlOf, colored, editKindOf, followed, hugWidth, linkControlOf, linked, marked, marksOf, redone, selected, startDraft, undone } from '../model';
import type { DraftColor, DraftLink, EditKind, TextDraft, TextMark, TextSelection, TextStyle } from '../model';
import { isFieldTarget } from '../text-target';
import { createObjectElement } from './object-element';
import { drawWords, isDrawnAs, styleTextBox } from './text-box';
import type { TextBoxLook, TextRuler } from './text-box';

/** What a box holds when it is opened to be typed in. */
export interface BegunWith {
  text: string;
  /** The marks on its words, with nothing left to the box as a whole: see `markedOf`. */
  runs: readonly TextRun[];
  /** The marks of the first letter typed in it whenever it is empty. */
  blank: TextMarks;
}

/** The elements that begin a line of their own, which the browser puts in a box for a line it starts after pasted words. */
const BLOCKS = new Set(['DIV', 'P']);

/**
 * A text box that can be typed in, placed in the page surface exactly where
 * the saved box is or will be, turned as that is. It takes plain text only:
 * the marks on its words are the app's, put on by its buttons and keys.
 *
 * The browser does the typing: the caret, the keys, a paste, a keyboard that
 * composes its characters. The app keeps its own record of the box beside
 * that, a draft (`src/model/text-draft.ts`), and after each thing the browser
 * does to the box the draft is brought up to it. The draft never types.
 * What it owns is the box's Undo and Redo: the browser's own are kept from
 * it, because they do not survive the box being drawn again by the app, and
 * the draft's steps are drawn back into the box instead. Which keys ask for
 * them is the keymap's to say (`src/keymap.ts`), as for any key.
 *
 * The draft also holds which words are bold and the rest of their marks,
 * which the browser knows nothing of. So after each thing the browser does,
 * the box is compared with how the draft's words and marks are drawn, and
 * drawn again from the draft if it has come apart from that: a letter typed
 * at the edge of bold words that should not be bold, or an element the
 * browser put in for a pasted line. A box that shows what it should is left
 * alone, and no box is ever drawn again while a keyboard is composing in it.
 */
/** The name the stylesheet knows the words by that are selected in a box the keyboard has left. */
const KEPT_SELECTION = 'op-kept-selection';

/**
 * Where the browser keeps stretches of a page to be shown apart, or nothing
 * in a browser that has no such thing. There the words selected in a box
 * the keyboard has left are not shown, and nothing else is different.
 */
const highlights = (): HighlightRegistry | undefined => (globalThis.CSS as Partial<typeof CSS> | undefined)?.highlights;

export class TextBoxEditor {
  readonly element: HTMLDivElement;
  readonly #ruler: TextRuler;
  readonly #pageWidth: number;
  readonly #showMarks: (marks: TextMarks, link: DraftLink, color: DraftColor) => void;
  #look: TextBoxLook;
  #draft: TextDraft;
  /** What was last given to `#showMarks`, written out, so that it is told only of a change. */
  #shown = '';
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
   * @param showMarks told the marks that the buttons for them should show, and what the control for a web link
   *   on words and the control for a color should, at the start and whenever any of them changes
   */
  constructor(surface: HTMLElement, ruler: TextRuler, look: TextBoxLook, begun: BegunWith, pageWidth: number, rotation: number, showMarks: (marks: TextMarks, link: DraftLink, color: DraftColor) => void) {
    this.#ruler = ruler;
    this.#pageWidth = pageWidth;
    this.#look = look;
    this.#showMarks = showMarks;

    this.element = createObjectElement('op-text');
    this.element.classList.add('op-text-editor');
    this.element.contentEditable = 'plaintext-only';
    this.element.spellcheck = false;
    this.element.setAttribute('role', 'textbox');
    this.element.setAttribute('aria-multiline', 'true');
    this.element.setAttribute('aria-label', 'Text box');
    this.#draft = startDraft(begun.text, begun.runs, begun.blank);
    drawWords(this.element, this.#draft.words, this.#draft.runs);
    styleTextBox(this.element, look, pageWidth);
    if (rotation !== 0) this.element.style.rotate = `${rotation}deg`;
    surface.append(this.element);

    this.element.addEventListener('beforeinput', this.#onBeforeInput);
    this.element.addEventListener('input', this.#onInput);
    this.element.addEventListener('compositionstart', this.#onCompositionStart);
    this.element.addEventListener('compositionend', this.#onCompositionEnd);
    this.element.addEventListener('keydown', this.#onKeyDown);
    this.element.addEventListener('pointerdown', this.#onPointerDown);
    this.element.addEventListener('blur', this.#onBlur);
    this.element.addEventListener('focus', this.#showKept);
    document.addEventListener('selectionchange', this.#onSelectionChange);
    this.#tell();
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

  /** The text as typed, tidied, the marks on it, and the box's width in points. */
  read(): { text: string; runs: readonly TextRun[]; width: number } {
    // Whatever the box holds now is what is kept: characters still being composed are in it, and in no draft yet.
    const draft = this.#caughtUp();
    const { words, runs } = cleanWords(draft.words, draft.runs);
    // Measured as the saved box will be, so the two always agree.
    const { width } = this.#ruler.measure(this.#look, words, runs, this.#pageWidth);
    return { text: words, runs, width: hugWidth(width) };
  }

  /**
   * A mark pressed, by its button or its keys: put on the words selected or
   * taken off them, or with only a caret, set for what is typed next. Not
   * while a keyboard is part-way through composing, as for Undo.
   */
  format(mark: TextMark): void {
    if (this.#composing) return;
    this.#draft = marked(this.#caughtUp(), mark);
    this.#show();
  }

  /**
   * A web link given by the control for one, or with `null` taken off: on
   * the words selected, or with only a caret, the whole link it is in. The
   * control is a field outside the box, so the selection is the one the
   * box had when the keyboard left it, which the draft still holds. Not
   * while a keyboard is part-way through composing, as for Undo.
   */
  link(address: string | null): void {
    if (this.#composing) return;
    this.#draft = linked(this.#caughtUp(), address);
    this.#show();
    // The box may have been drawn again, with the keyboard out of it.
    this.#showKept();
  }

  /**
   * A color picked by the control for one: put on the words selected, or
   * with only a caret, made the color of what is typed next. The control
   * may be a field that took the keyboard, so the selection is the one the
   * draft holds, as for a link, and whoever asks hands the keyboard back
   * after (`resume`). Not while a keyboard is part-way through composing,
   * as for Undo.
   */
  color(color: string): void {
    if (this.#composing) return;
    this.#draft = colored(this.#caughtUp(), color);
    this.#show();
  }

  /**
   * Gives the keyboard back to the box, with the selection it had when the
   * keyboard left it for a field. A box that has the keyboard still is left
   * as it is: its selection is the browser's own, which may be one with no
   * direction, and put back from the draft it would be given one (`#show`).
   */
  resume(): void {
    if (document.activeElement === this.element) return;
    this.element.focus({ preventScroll: true });
    const { anchor, focus } = this.#draft.selection;
    window.getSelection()?.setBaseAndExtent(...this.#pointAt(anchor), ...this.#pointAt(focus));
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
    document.removeEventListener('selectionchange', this.#onSelectionChange);
    // Taken away with the keyboard in it, the box is told the keyboard has left, and would show its words as selected for a field to act on.
    this.element.removeEventListener('blur', this.#onBlur);
    this.element.remove();
    highlights()?.delete(KEPT_SELECTION);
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

  /**
   * As the keyboard leaves the box. The browser says late that the
   * selection changed, and by then it is wherever the keyboard went. A
   * field outside the box may be about to act on the words selected here,
   * as the one for a web link does, so they are noted while they can be.
   */
  #onBlur = (): void => {
    if (!this.#composing) this.#noteSelection();
    this.#showKept();
  };

  /**
   * Shows the words the draft has selected while the keyboard is out of
   * the box, and stops showing them when it is back. The browser shows a
   * selection only where the keyboard is, and a field that acts on these
   * words, as the one for a web link does, has the keyboard while its
   * address is typed. A caret is shown as nothing.
   */
  #showKept = (): void => {
    const [from, to] = [this.#draft.selection.anchor, this.#draft.selection.focus].sort((a, b) => a - b) as [number, number];
    const shown = highlights();
    if (!shown) return;
    if (document.activeElement === this.element || from === to) {
      shown.delete(KEPT_SELECTION);
      return;
    }
    const range = document.createRange();
    range.setStart(...this.#pointAt(from));
    range.setEnd(...this.#pointAt(to));
    shown.set(KEPT_SELECTION, new Highlight(range));
  };

  /**
   * When the browser says the selection has changed. It says so late (see
   * `#onBeforeInput`), which is soon enough for what this is for: the
   * buttons show the marks at the caret once it has come to rest, and the
   * draft knows of words selected by a drag before a button is pressed.
   */
  #onSelectionChange = (): void => {
    if (this.#composing) return;
    this.#noteSelection();
    this.#tell();
  };

  /** Takes the browser's word, given with a change to the box, for whether a composition is under way, and says what it was. */
  #hearsComposing(change: InputEvent): boolean {
    this.#composing = change.isComposing;
    return this.#composing;
  }

  /**
   * The words the box holds, as they would be read for saving before they
   * are tidied: all of them, or with `before`, those before a point in the
   * box, so that the length of those is the place of that point.
   *
   * Text reads as itself. The browser puts an element in a box in two
   * cases, each read as what it shows. A line break kept as an element is a
   * line break. A line the browser starts after pasted words that end with
   * a line break is an element that begins a line: it reads as a line break
   * only where the words before it do not end with one, since it shows no
   * blank line there.
   *
   * And a box that holds one line break and nothing else holds no words:
   * that is what the browser leaves in a box it has emptied, to keep the
   * caret a line to stand on, as an element or, where the words ended with
   * a line break, as text.
   */
  #words(before?: { node: Node; offset: number }): string {
    const text = this.element.textContent;
    const breaks = this.element.querySelectorAll('br').length;
    if ((text === '' && breaks <= 1) || (text === '\n' && breaks === 0)) return '';
    let words = '';
    let done = false;
    const read = (node: Node): void => {
      if (node instanceof Text) {
        words += before?.node === node ? node.data.slice(0, before.offset) : node.data;
        done = before?.node === node;
        return;
      }
      if (node instanceof HTMLBRElement) {
        words += '\n';
        return;
      }
      if (node !== this.element && BLOCKS.has(node.nodeName) && words !== '' && !words.endsWith('\n')) words += '\n';
      for (const [index, child] of [...node.childNodes].entries()) {
        done ||= before?.node === node && before.offset === index;
        if (done) return;
        read(child);
      }
    };
    read(this.element);
    return words;
  }

  /**
   * Brings the draft up to the box, after the browser has changed it: its
   * words and what is selected, as one change. Then the box is made to show
   * what the draft says, if it does not.
   */
  #follow(kind: EditKind): void {
    this.#draft = followed(this.#draft, this.#words(), this.#selection() ?? this.#draft.selection, kind);
    this.#show();
  }

  /**
   * Makes the box show the draft's words with their marks, and the buttons
   * the marks at the caret. The box is drawn again only if it does not show
   * them already, or with `always`: drawing it loses the browser's
   * selection, which is put back from the draft's. Never while a keyboard
   * is composing in it.
   *
   * A selection the browser held with no direction is put back with none.
   * That is how it holds a word chosen by a double-click and, on a Mac,
   * all the words chosen at once: the next arrow pressed with Shift then
   * moves whichever end is on its side. Put back with a direction, the
   * arrow would move the other end. With `always` the selection is a step
   * of the draft's and not the browser's, and has the draft's direction.
   */
  #show(always = false): void {
    if (!this.#composing && (always || !isDrawnAs(this.element, this.#draft.words, this.#draft.runs))) {
      const selection = window.getSelection();
      const directed = always || selection?.direction !== 'none';
      drawWords(this.element, this.#draft.words, this.#draft.runs);
      if (selection && document.activeElement === this.element) {
        const { anchor, focus } = this.#draft.selection;
        if (directed || anchor === focus) selection.setBaseAndExtent(...this.#pointAt(anchor), ...this.#pointAt(focus));
        else {
          // A range added to a selection is the one way the browser is given a selection with no direction.
          const range = document.createRange();
          range.setStart(...this.#pointAt(Math.min(anchor, focus)));
          range.setEnd(...this.#pointAt(Math.max(anchor, focus)));
          selection.removeAllRanges();
          selection.addRange(range);
        }
      }
    }
    this.#tell();
  }

  /** Tells whoever shows the buttons for marks, the control for a link and the control for a color what they should show now, if that has changed. */
  #tell(): void {
    const marks = marksOf(this.#draft);
    const link = linkControlOf(this.#draft);
    // The draft holds no color for its box, which is the box's own formatting, here.
    const color = colorControlOf(this.#draft, this.#look.color);
    const written = JSON.stringify([marks, link, color]);
    if (written === this.#shown) return;
    this.#shown = written;
    this.#showMarks(marks, link, color);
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
    // Drawn again whatever it shows, so that the selection is put where the step left it.
    this.#show(true);
  }

  /** What is selected in the box, as places in its words, or `null` if the selection is not in the box. */
  #selection(): TextSelection | null {
    const selection = window.getSelection();
    const { anchorNode, focusNode } = selection ?? {};
    if (!selection || !anchorNode || !focusNode || !this.element.contains(anchorNode) || !this.element.contains(focusNode)) return null;
    return { anchor: this.#placeOf(anchorNode, selection.anchorOffset), focus: this.#placeOf(focusNode, selection.focusOffset) };
  }

  /** How far into the box's words a point in the box is: the length of the words before it, read as `#words` reads them. */
  #placeOf(node: Node, offset: number): number {
    return this.#words({ node, offset }).length;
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
