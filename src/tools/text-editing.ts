import { isTextObject } from '../format';
import type { TextObject } from '../format';
import { edit, findObject, isBlank, newTextBoxWidth, placeTextBox, rotationOf, textStyleOf, wholeGroups } from '../model';
import type { PageView } from '../view/page-view';
import { TextBoxEditor } from '../view/text-box-editor';
import type { Workspace } from './types';

/**
 * Typing in a text box on the page. Both the Text tool (a click) and the
 * Select tool (a double-click) start it here.
 *
 * Nothing reaches the lesson until the edit is finished. Then it becomes one
 * step that can be undone, and a box left empty is discarded.
 */
export class TextEditing {
  readonly #workspace: Workspace;
  readonly #view: PageView;
  #box: TextBoxEditor | null = null;

  constructor(workspace: Workspace, view: PageView) {
    this.#workspace = workspace;
    this.#view = view;
  }

  /** The box being typed in, if there is one. */
  get element(): HTMLElement | null {
    return this.#box?.element ?? null;
  }

  /** Starts a new box at a click on the page. */
  startNew(point: readonly [number, number]): void {
    const workspace = this.#workspace;
    workspace.finishEditing();
    // With nothing selected, the formatting in force is the default for new boxes.
    workspace.select([]);
    const style = workspace.textStyle;
    const page = workspace.page;
    const [x, y] = placeTextBox(point, style.fontSize, page.size);
    const share = workspace.newTextBoxShare;

    // As wide as it will be saved, and wrapping there, so what is typed is seen as it will be kept.
    const look = { ...style, x, y, width: newTextBoxWidth(page.size[0], x, share), autoWidth: false };
    const box = new TextBoxEditor(this.#view.surface, this.#view.ruler, look, '', page.size[0]);
    this.#box = box;
    workspace.beginEditing(
      {
        restyle: (next) => box.restyle(next),
        undo: () => box.undo(),
        redo: () => box.redo(),
        commit: () => {
          const { text } = box.read();
          const typed = workspace.textStyle;
          this.#close(box);
          // A box left empty is discarded, and takes no id.
          if (isBlank(text)) return;

          const id = workspace.newId('o');
          const command = edit.addText(page, id, { x, y }, text, typed, share);
          if (command && workspace.run(command)) workspace.made(id);
        },
      },
      null,
      style,
    );
    box.focus();
  }

  /**
   * Starts editing a box that is already on the page.
   *
   * While it is typed in, the box alone is selected, whatever it is grouped
   * with: the text controls are then about that box. When the typing is
   * finished the selection is what a click on the box would make it, so a
   * box in a group leaves its group selected, to be dragged or deleted whole.
   *
   * @param at where on screen to put the caret; the end of the text if left out
   */
  startExisting(chosen: TextObject, at?: { clientX: number; clientY: number }): void {
    const workspace = this.#workspace;
    workspace.finishEditing();
    const page = workspace.page;
    // Finishing another edit may have changed the lesson, and a changed object
    // is a fresh copy. So the box is looked up again, as it is now.
    const object = findObject(page, chosen.id);
    if (!object || !isTextObject(object)) return;
    const style = textStyleOf(object);
    const autoWidth = object.autoWidth ?? false;

    const box = new TextBoxEditor(
      this.#view.surface,
      this.#view.ruler,
      { ...style, x: object.x, y: object.y, width: object.width, autoWidth },
      object.text,
      page.size[0],
      rotationOf(object),
    );
    this.#box = box;
    workspace.beginEditing(
      {
        restyle: (next) => box.restyle(next),
        undo: () => box.undo(),
        redo: () => box.redo(),
        commit: () => {
          const { text, width } = box.read();
          const typed = workspace.textStyle;
          this.#close(box);

          const command = edit.editText(page, object, text, typed, width);
          if (command) workspace.run(command);
          // A box left empty has just been removed, so there is nothing to select.
          // Otherwise what a click on the box would select: the box, and its group if it is in one.
          if (!isBlank(text)) workspace.select(wholeGroups(workspace.page, [object.id], workspace.locks));
        },
      },
      object.id,
      style,
    );
    box.focus(at);
  }

  #close(box: TextBoxEditor): void {
    box.destroy();
    if (this.#box === box) this.#box = null;
    this.#workspace.endEditing();
  }
}
