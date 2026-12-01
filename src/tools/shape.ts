import type { ShapeObject } from '../format';
import { addObject, clampToPage, isTooSmallToDraw, nextZ, shapeFromDrag } from '../model';
import type { ShapeBox } from '../model';
import type { PageView } from '../view/page-view';
import { createShapeElement, styleShape } from '../view/shape-element';
import type { PagePointer, Tool, Workspace } from './types';

interface Drawing {
  preview: HTMLElement;
  box: ShapeBox;
  stop(): void;
}

/**
 * The Shape tool. A drag on the page draws the kind of shape chosen in the
 * controls panel, from where the drag starts to where it ends. Holding Shift
 * keeps a rectangle square, an ellipse round, and a line at a multiple of 45
 * degrees.
 *
 * The shape joins the lesson when the drag ends. It is left selected with the
 * Select tool active, the same way the Text tool finishes, so it can be moved
 * or restyled at once.
 */
export class ShapeTool implements Tool {
  readonly #workspace: Workspace;
  readonly #view: PageView;
  #drawing: Drawing | null = null;

  constructor(workspace: Workspace, view: PageView) {
    this.#workspace = workspace;
    this.#view = view;
  }

  pointerDown(pointer: PagePointer): void {
    if (!pointer.onPage) return;
    this.cancel();

    const workspace = this.#workspace;
    // With nothing selected, the look in force is the one for new shapes.
    workspace.select([]);
    const style = workspace.shapeStyle;
    const page = workspace.page;
    const start = clampToPage(pointer.point, page.size);

    const preview = createShapeElement();
    preview.classList.add('op-shape-preview');
    this.#view.surface.append(preview);

    const onMove = (event: PointerEvent): void => {
      const drawing = this.#drawing;
      if (!drawing) return;
      const end = clampToPage(this.#view.pagePoint(event.clientX, event.clientY), page.size);
      drawing.box = shapeFromDrag(style.shape, start, end, event.shiftKey);
      styleShape(preview, { ...style, ...drawing.box });
    };

    const onUp = (event: PointerEvent): void => {
      onMove(event);
      const box = this.#drawing?.box;
      this.cancel();
      // A press that barely moved was a click, not a drag. Draw nothing.
      if (!box || isTooSmallToDraw(box)) return;

      const id = workspace.newId('o');
      const shape: ShapeObject = { id, type: 'shape', layer: 'middle', z: nextZ(page, 'middle'), ...style, ...box };
      workspace.run(addObject(page.id, shape, 'Add Shape'));
      workspace.select([id]);
      workspace.setTool('select');
    };

    const onCancel = (): void => this.cancel();

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);

    const box: ShapeBox = { x: start[0], y: start[1], width: 0, height: 0 };
    styleShape(preview, { ...style, ...box });
    this.#drawing = {
      preview,
      box,
      stop: () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
      },
    };
  }

  /** Drops the shape being drawn without adding it. */
  cancel(): void {
    const drawing = this.#drawing;
    if (!drawing) return;
    drawing.stop();
    drawing.preview.remove();
    this.#drawing = null;
  }
}
