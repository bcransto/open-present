import type { TextObject } from '../format';
import {
  addObject,
  isBlank,
  nextZ,
  placeTextBox,
  removeObjects,
  textStyleOf,
  updateObject,
} from '../model';
import type { TextStyle } from '../model';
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

    const box = new TextBoxEditor(this.#view.surface, { ...style, x, y, width: 1, autoWidth: true }, '', page.size[0]);
    this.#box = box;
    workspace.beginEditing(
      {
        restyle: (next) => box.restyle(next),
        commit: () => {
          const { text, width } = box.read();
          const typed = workspace.textStyle;
          this.#close(box);
          if (isBlank(text)) return;

          const id = workspace.newId('o');
          const object: TextObject = {
            id,
            type: 'text',
            layer: 'middle',
            z: nextZ(page, 'middle'),
            x,
            y,
            width,
            autoWidth: true,
            text,
            ...typed,
          };
          workspace.run(addObject(page.id, object, 'Add Text'));
          workspace.select([id]);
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
   * @param at where on screen to put the caret; the end of the text if left out
   */
  startExisting(object: TextObject, at?: { clientX: number; clientY: number }): void {
    const workspace = this.#workspace;
    workspace.finishEditing();
    const page = workspace.page;
    const style = textStyleOf(object);
    const autoWidth = object.autoWidth ?? false;

    const box = new TextBoxEditor(
      this.#view.surface,
      { ...style, x: object.x, y: object.y, width: object.width, autoWidth },
      object.text,
      page.size[0],
    );
    this.#box = box;
    workspace.beginEditing(
      {
        restyle: (next) => box.restyle(next),
        commit: () => {
          const { text, width } = box.read();
          const typed = workspace.textStyle;
          this.#close(box);

          if (isBlank(text)) {
            workspace.run(removeObjects(page.id, [object.id], 'Delete Text'));
            return;
          }
          const patch = changes(object, { text, ...typed });
          if (patch) {
            // A box that hugs its text is re-measured, but only when something
            // changed: measuring alone must not count as an edit.
            if (autoWidth) patch.width = width;
            workspace.run(updateObject(page.id, object.id, patch, 'Edit Text'));
          }
          workspace.select([object.id]);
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

/** The fields of `next` that differ from the object, or `null` if none do. */
function changes(object: TextObject, next: { text: string } & TextStyle): TextPatch | null {
  const patch: Record<string, unknown> = {};
  const current = object as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(next)) {
    if (current[key] !== value) patch[key] = value;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

type TextPatch = Partial<Omit<TextObject, 'id' | 'type'>>;
