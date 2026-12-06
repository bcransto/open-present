import { clampToPage, edit, isTooSmallToDraw, shapeFromDrag } from '../model';
import type { ShapeBox } from '../model';
import type { PageView } from '../view/page-view';
import { createShapeElement, styleShape } from '../view/shape-element';
import type { Gesture, PagePointer, Tool, Workspace } from './types';

/**
 * The Shape tool. A drag on the page draws the kind of shape chosen in the
 * controls panel, from where the drag starts to where it ends. Holding Shift
 * keeps a rectangle square, an ellipse round, and a line at a multiple of 45
 * degrees.
 *
 * The shape joins the lesson when the drag ends. While preparing it goes on
 * Middle, and is left selected with the Select tool active, the same way the
 * Text tool finishes, so it can be moved or restyled at once. While teaching
 * it goes on the class layer. Nothing is selected while teaching, so the
 * Shape tool stays in hand for the next one.
 */
export class ShapeTool implements Tool {
  readonly #workspace: Workspace;
  readonly #view: PageView;

  constructor(workspace: Workspace, view: PageView) {
    this.#workspace = workspace;
    this.#view = view;
  }

  pointerDown(pointer: PagePointer): Gesture | void {
    if (!pointer.onPage) return;

    const workspace = this.#workspace;
    const view = this.#view;
    // With nothing selected, the look in force is the one for new shapes.
    workspace.select([]);
    const style = workspace.shapeStyle;
    const page = workspace.page;
    const teaching = workspace.mode === 'teach';
    const start = clampToPage(pointer.point, page.size);

    // The shape as drawn so far. It is not part of the lesson until the pointer lifts.
    const preview = createShapeElement();
    preview.classList.add('op-shape-preview');
    view.surface.append(preview);
    let box: ShapeBox = { x: start[0], y: start[1], width: 0, height: 0 };
    styleShape(preview, { ...style, ...box });

    /** Where the drag has got to, and whether Shift is held: what letting go now would draw. */
    let end = start;
    let shift = false;
    const draw = (): void => {
      box = shapeFromDrag(style.shape, start, end, shift);
      styleShape(preview, { ...style, ...box });
    };
    const drawTo = (event: PointerEvent): void => {
      end = clampToPage(view.pagePoint(event.clientX, event.clientY), page.size);
      draw();
    };

    return {
      move: drawTo,

      // Shift can change with the pointer still, and the shape shown changes with it.
      shift(now) {
        shift = now;
        draw();
      },

      up(event) {
        drawTo(event);
        preview.remove();
        // A press that barely moved was a click, not a drag. Draw nothing.
        if (isTooSmallToDraw(box)) return;

        const id = workspace.newId('o');
        workspace.run(edit.addShape(page, id, style, box, teaching));
        if (teaching) return;
        workspace.select([id]);
        workspace.setTool('select');
      },

      cancel: () => preview.remove(),
    };
  }
}
