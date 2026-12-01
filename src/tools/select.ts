import { isTextObject } from '../format';
import type { LessonObject } from '../format';
import { batch, limitMove, movePatch, positionOf, updateObject } from '../model';
import type { Command } from '../model';
import type { PageView } from '../view/page-view';
import type { TextEditing } from './text-editing';
import type { PagePointer, Tool, Workspace } from './types';

/** How far the pointer must travel before a press becomes a drag, in screen pixels. */
const DRAG_THRESHOLD = 3;

/** How far a press may wander and still count as a tap on a button, in screen pixels. A finger is less steady than a mouse. */
const TAP_SLOP = 10;

interface Drag {
  /** The selected objects a drag can move: text, shapes and permanent ink. */
  moving: Array<{ object: LessonObject; element: HTMLElement; position: [x: number, y: number] }>;
  startX: number;
  startY: number;
  moved: boolean;
  /** How far everything would move if dropped now, in points. */
  by: [dx: number, dy: number];
  stop(): void;
}

/**
 * The Select tool, as it works while preparing a lesson.
 *
 * A click selects one object. Shift and a click adds an object to the
 * selection, or takes it out. A drag moves everything that is selected, and a
 * double-click on a text box edits it.
 *
 * While teaching, nothing on the page can be selected or moved. A tap on an
 * object that has an action fires it instead: it shows or hides the action's
 * targets. The tap goes to the topmost object under it that has an action, so
 * a label lying over a button does not get in the way, and nor does ink.
 */
export class SelectTool implements Tool {
  readonly #workspace: Workspace;
  readonly #view: PageView;
  readonly #editing: TextEditing;
  #drag: Drag | null = null;
  #stopTap: (() => void) | null = null;

  constructor(workspace: Workspace, view: PageView, editing: TextEditing) {
    this.#workspace = workspace;
    this.#view = view;
    this.#editing = editing;
  }

  pointerDown(pointer: PagePointer): void {
    const workspace = this.#workspace;
    if (workspace.mode === 'teach') {
      this.#startTap(pointer);
      return;
    }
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
    this.#startDrag(pointer, partOfGroup ? object.id : null);
  }

  doubleClick(pointer: PagePointer): void {
    if (this.#workspace.mode === 'teach') return;
    const object = this.#objectAt(pointer);
    if (object && isTextObject(object)) {
      this.cancel();
      this.#editing.startExisting(object, pointer);
    }
  }

  /** Drops a drag without moving anything, and a tap without firing it. */
  cancel(): void {
    this.#stopTap?.();
    this.#stopTap = null;
    const drag = this.#drag;
    if (!drag) return;
    drag.stop();
    for (const { element } of drag.moving) element.style.translate = '';
    this.#drag = null;
  }

  /**
   * Watches a press while teaching. If it lifts again about where it went
   * down, it was a tap, and the button under it fires. If it wanders off, or
   * the browser takes it over to scroll the page, nothing happens.
   */
  #startTap(pointer: PagePointer): void {
    this.cancel();
    const workspace = this.#workspace;
    const button = this.#view
      .objectsAt(pointer.clientX, pointer.clientY)
      .find((id) => workspace.canTap(id));
    if (button === undefined) return;

    const onUp = (event: PointerEvent): void => {
      if (event.pointerId !== pointer.pointerId) return;
      this.cancel();
      const wandered = Math.hypot(event.clientX - pointer.clientX, event.clientY - pointer.clientY);
      if (wandered <= TAP_SLOP) workspace.tap(button);
    };
    const onCancel = (event: PointerEvent): void => {
      if (event.pointerId === pointer.pointerId) this.cancel();
    };

    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    this.#stopTap = () => {
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }

  #objectAt(pointer: PagePointer): LessonObject | undefined {
    return this.#workspace.page.objects.find((object) => object.id === pointer.objectId);
  }

  /**
   * Starts a possible drag of everything selected.
   *
   * @param clickSelects the object to select on its own if the press ends without moving
   */
  #startDrag(pointer: PagePointer, clickSelects: string | null): void {
    this.cancel();
    const workspace = this.#workspace;
    const page = workspace.page;
    const selected = new Set(workspace.selection);

    const moving: Drag['moving'] = [];
    for (const object of page.objects) {
      const element = this.#view.objects.elementFor(object.id);
      const position = positionOf(object);
      if (selected.has(object.id) && element && position) moving.push({ object, element, position });
    }
    const positions = moving.map(({ position }) => position);

    const onMove = (event: PointerEvent): void => {
      const drag = this.#drag;
      if (!drag) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.moved = true;

      const scale = this.#view.scale;
      drag.by = limitMove(positions, [dx / scale, dy / scale], page.size);
      // Show the move without touching the lesson. It is saved on release.
      for (const { element } of drag.moving) element.style.translate = `${drag.by[0]}px ${drag.by[1]}px`;
    };

    const onUp = (): void => {
      const drag = this.#drag;
      this.cancel();
      if (!drag) return;
      if (!drag.moved) {
        if (clickSelects) workspace.select([clickSelects]);
        return;
      }
      const [dx, dy] = drag.by;
      if (dx === 0 && dy === 0) return;
      const moves: Command[] = [];
      for (const { object } of drag.moving) {
        const patch = movePatch(object, dx, dy);
        if (patch) moves.push(updateObject(page.id, object.id, patch, 'Move'));
      }
      const [only] = moves;
      if (moves.length === 1 && only) workspace.run(only);
      else if (moves.length > 1) workspace.run(batch('Move', moves));
    };

    const onCancel = (): void => this.cancel();

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);

    this.#drag = {
      moving,
      startX: pointer.clientX,
      startY: pointer.clientY,
      moved: false,
      by: [0, 0],
      stop: () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
      },
    };
  }
}
