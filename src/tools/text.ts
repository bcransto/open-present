import { isTextObject } from '../format';
import { findObject } from '../model';
import type { TextEditing } from './text-editing';
import type { PagePointer, Tool, Workspace } from './types';

/**
 * The Text tool. A click on the page starts a new text box there. A click on
 * the words of a box that is already there edits that box. The empty part of
 * a box is the page's: it takes no press, so a click there starts a new box.
 *
 * A click outside a box being typed in finishes that box, and is then a click
 * like any other here. Finishing it belongs to the workbench, and Esc to the
 * keymap, because they hold whichever tool started the edit.
 */
export class TextTool implements Tool {
  readonly #workspace: Workspace;
  readonly #editing: TextEditing;

  constructor(workspace: Workspace, editing: TextEditing) {
    this.#workspace = workspace;
    this.#editing = editing;
  }

  pointerDown(pointer: PagePointer): void {
    if (!pointer.onPage) return;
    const under = findObject(this.#workspace.page, pointer.objectId);
    if (under && isTextObject(under)) this.#editing.startExisting(under, pointer);
    else this.#editing.startNew(pointer.point);
  }
}
