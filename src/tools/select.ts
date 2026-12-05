import { isTextObject } from '../format';
import type { LessonObject } from '../format';
import { findObject } from '../model';
import type { PageView } from '../view/page-view';
import { Carry } from './carry';
import type { TextEditing } from './text-editing';
import type { Gesture, PagePointer, Tool, Workspace } from './types';

/** How far the pointer must travel before a press becomes a drag, in screen pixels. */
const DRAG_THRESHOLD = 3;

/**
 * The Select tool, as it works while preparing a lesson. While teaching, the
 * tap tool stands in for it.
 *
 * A click selects one object. Shift and a click adds an object to the
 * selection, or takes it out. A drag moves everything that is selected, and a
 * double-click on a text box edits it.
 */
export class SelectTool implements Tool {
  readonly #workspace: Workspace;
  readonly #view: PageView;
  readonly #editing: TextEditing;

  constructor(workspace: Workspace, view: PageView, editing: TextEditing) {
    this.#workspace = workspace;
    this.#view = view;
    this.#editing = editing;
  }

  pointerDown(pointer: PagePointer): Gesture | void {
    const workspace = this.#workspace;
    const object = this.#objectAt(pointer);
    const selected = workspace.selection;

    if (!object) {
      // Shift held over empty page is probably a missed click. Keep what is selected.
      if (!pointer.shiftKey) workspace.select([]);
      return;
    }
    if (pointer.shiftKey) {
      workspace.select(selected.includes(object.id) ? selected.filter((id) => id !== object.id) : [...selected, object.id]);
      return;
    }

    // A press on something already selected keeps the whole selection, so it
    // can all be dragged. If it turns out to be a click, it selects just that.
    const partOfGroup = selected.includes(object.id) && selected.length > 1;
    if (!selected.includes(object.id)) workspace.select([object.id]);
    return this.#drag(pointer, partOfGroup ? object.id : null);
  }

  doubleClick(pointer: PagePointer): void {
    const object = this.#objectAt(pointer);
    if (object && isTextObject(object)) this.#editing.startExisting(object, pointer);
  }

  #objectAt(pointer: PagePointer): LessonObject | undefined {
    return findObject(this.#workspace.page, pointer.objectId);
  }

  /**
   * A possible drag of everything selected. Nothing reaches the lesson until
   * the pointer lifts: until then the objects are only shown moved.
   *
   * @param clickSelects the object to select on its own if the press ends without moving
   */
  #drag(pointer: PagePointer, clickSelects: string | null): Gesture {
    const workspace = this.#workspace;
    const view = this.#view;
    const carry = new Carry(workspace, view);
    let moved = false;

    return {
      move(event) {
        const dx = event.clientX - pointer.clientX;
        const dy = event.clientY - pointer.clientY;
        if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        moved = true;
        carry.showMoved([dx / view.scale, dy / view.scale]);
      },

      up() {
        if (moved) carry.save();
        else if (clickSelects) workspace.select([clickSelects]);
      },

      cancel: () => carry.putBack(),
    };
  }
}
