import { isTextObject } from '../format';
import type { LessonObject } from '../format';
import { edit, findObject, isLocked, limitMove, positionOf } from '../model';
import type { PageView } from '../view/page-view';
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
    const page = workspace.page;
    const selected = new Set(workspace.selection);

    /**
     * The selected objects a drag can move: text, shapes and permanent ink.
     * One that is locked can still be selected by its row, and stays put.
     */
    const moving: Array<{ object: LessonObject; element: HTMLElement; position: [x: number, y: number] }> = [];
    for (const object of page.objects) {
      const element = view.objects.elementFor(object.id);
      const position = positionOf(object);
      if (!selected.has(object.id) || isLocked(object, workspace.locks)) continue;
      if (element && position) moving.push({ object, element, position });
    }
    const positions = moving.map(({ position }) => position);

    let moved = false;
    /** How far everything would move if dropped now, in points. */
    let by: [dx: number, dy: number] = [0, 0];
    const showInPlace = (): void => {
      for (const { element } of moving) element.style.translate = '';
    };

    return {
      move(event) {
        const dx = event.clientX - pointer.clientX;
        const dy = event.clientY - pointer.clientY;
        if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        moved = true;

        by = limitMove(positions, [dx / view.scale, dy / view.scale], page.size);
        // Show the move without touching the lesson. It is saved on release.
        for (const { element } of moving) element.style.translate = `${by[0]}px ${by[1]}px`;
      },

      up() {
        showInPlace();
        if (!moved) {
          if (clickSelects) workspace.select([clickSelects]);
          return;
        }
        const [dx, dy] = by;
        if (dx === 0 && dy === 0) return;
        const ids = moving.map(({ object }) => object.id);
        const command = edit.moveObjects(page, ids, dx, dy, workspace.locks);
        if (command) workspace.run(command);
      },

      cancel: showInPlace,
    };
  }
}
