import { isShapeObject, isTextObject } from '../format';
import type { LessonObject } from '../format';
import { keepOnPage, updateObject } from '../model';
import type { PageView } from '../view/page-view';
import type { TextEditing } from './text-editing';
import type { PagePointer, Tool, Workspace } from './types';

/** How far the pointer must travel before a press becomes a drag, in screen pixels. */
const DRAG_THRESHOLD = 3;

/** An object with a place on the page that a drag can change: text and shapes. */
type Placed = LessonObject & { x: number; y: number };

function isPlaced(object: LessonObject): object is Placed {
  return isTextObject(object) || isShapeObject(object);
}

interface Drag {
  object: Placed;
  element: HTMLElement;
  startX: number;
  startY: number;
  moved: boolean;
  /** Where the object would land if dropped now. */
  to: [x: number, y: number];
  stop(): void;
}

/**
 * The Select tool, as it works while preparing a lesson: a click selects, a
 * drag moves a text box or a shape, and a double-click on a text box edits it.
 */
export class SelectTool implements Tool {
  readonly #workspace: Workspace;
  readonly #view: PageView;
  readonly #editing: TextEditing;
  #drag: Drag | null = null;

  constructor(workspace: Workspace, view: PageView, editing: TextEditing) {
    this.#workspace = workspace;
    this.#view = view;
    this.#editing = editing;
  }

  pointerDown(pointer: PagePointer): void {
    const object = this.#objectAt(pointer);
    if (!object) {
      this.#workspace.select([]);
      return;
    }
    this.#workspace.select([object.id]);

    const element = this.#view.objects.elementFor(object.id);
    if (element && isPlaced(object)) this.#startDrag(object, element, pointer);
  }

  doubleClick(pointer: PagePointer): void {
    const object = this.#objectAt(pointer);
    if (object && isTextObject(object)) {
      this.cancel();
      this.#editing.startExisting(object, pointer);
    }
  }

  /** Drops a drag without moving anything. */
  cancel(): void {
    const drag = this.#drag;
    if (!drag) return;
    drag.stop();
    drag.element.style.translate = '';
    this.#drag = null;
  }

  #objectAt(pointer: PagePointer): LessonObject | undefined {
    return this.#workspace.page.objects.find((object) => object.id === pointer.objectId);
  }

  #startDrag(object: Placed, element: HTMLElement, pointer: PagePointer): void {
    this.cancel();
    const page = this.#workspace.page;

    const onMove = (event: PointerEvent): void => {
      const drag = this.#drag;
      if (!drag) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.moved = true;

      const scale = this.#view.scale;
      drag.to = keepOnPage(object.x + dx / scale, object.y + dy / scale, page.size);
      // Show the move without touching the lesson. It is saved on release.
      element.style.translate = `${drag.to[0] - object.x}px ${drag.to[1] - object.y}px`;
    };

    const onUp = (): void => {
      const drag = this.#drag;
      this.cancel();
      if (!drag?.moved) return;
      const [x, y] = drag.to;
      if (x !== object.x || y !== object.y) {
        this.#workspace.run(updateObject(page.id, object.id, { x, y }, 'Move'));
      }
    };

    const onCancel = (): void => this.cancel();

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);

    this.#drag = {
      object,
      element,
      startX: pointer.clientX,
      startY: pointer.clientY,
      moved: false,
      to: [object.x, object.y],
      stop: () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
      },
    };
  }
}
