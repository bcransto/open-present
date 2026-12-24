import { clampToPage, clampWithin, edit, isTooSmallToDraw, polygonBoxFromDrag, polygonFromDrag, regularPolygon, roomToDraw, shapeFromDrag } from '../model';
import type { Bounds, Command, Paint, ShapeToDraw } from '../model';
import type { Page } from '../format';
import type { PageView } from '../view/page-view';
import { createPolygonElement, stylePolygon } from '../view/polygon-element';
import { createShapeElement, styleShape } from '../view/shape-element';
import { drawFreeform } from './freeform';
import type { Drawing, Gesture, PagePointer, Tool, Workspace } from './types';

type Point = readonly [x: number, y: number];

/**
 * What a drag of the Shape tool is drawing: how it is shown part-way, and the
 * step that adds it to the lesson. Both are worked out from the same drag, so
 * what is shown is what letting go saves.
 */
interface Sketch {
  /** What stands in for it on the page until the drag ends. */
  readonly preview: HTMLElement;
  /**
   * Shows it as the drag has it now.
   *
   * @param shift whether Shift is held, which holds it to a square, a circle, a multiple of 45 degrees or equal sides
   */
  draw(end: Point, shift: boolean): void;
  /**
   * The step that adds what was last shown, with the id it was given, or
   * `null` if there is nothing to add: a drag so short it was a click that
   * slipped, or one that leaves a polygon no width or no height. An id is asked for only
   * when there is something to add, so that a click uses none up.
   */
  add(newId: () => string, inClass: boolean): { id: string; command: Command } | null;
}

/**
 * The Shape tool. A drag that starts on the page draws what is chosen in its
 * controls, from where the drag starts to where it ends, which while
 * preparing can be out past the page's edge: a rectangle, an ellipse, a
 * line, or a polygon with a chosen number of equal sides, fitted to the box
 * dragged. Holding Shift keeps a rectangle square, an ellipse round, a line
 * at a multiple of 45 degrees, and a polygon's sides all the same length.
 *
 * A polygon can also be drawn corner by corner, a press for each: see
 * `drawFreeform`. That is not a drag but a drawing made over several presses.
 *
 * What is drawn joins the lesson when the drag ends. While preparing it goes
 * on Middle, and is left selected with the Select tool active, the same way
 * the Text tool finishes, so it can be moved or restyled at once. While
 * teaching it goes on the class layer. Nothing is selected while teaching, so
 * the Shape tool stays in hand for the next one.
 */
export class ShapeTool implements Tool {
  readonly #workspace: Workspace;
  readonly #view: PageView;

  constructor(workspace: Workspace, view: PageView) {
    this.#workspace = workspace;
    this.#view = view;
  }

  /** A press on the page with a polygon to be drawn corner by corner starts one. Each press after that is its own. */
  begin(pointer: PagePointer, over: () => void): Drawing | void {
    if (!pointer.onPage || this.#workspace.shapeToDraw !== 'freeform') return;
    // With nothing selected, the look in force is the one for new shapes.
    this.#workspace.select([]);
    return drawFreeform(this.#workspace, this.#view, over);
  }

  pointerDown(pointer: PagePointer): Gesture | void {
    const what = this.#workspace.shapeToDraw;
    // A polygon drawn corner by corner is begun above, and is not drawn by a drag.
    if (!pointer.onPage || what === 'freeform') return;

    const workspace = this.#workspace;
    const view = this.#view;
    // With nothing selected, the look in force is the one for new shapes.
    workspace.select([]);
    const page = workspace.page;
    const teaching = workspace.mode === 'teach';
    const start = clampToPage(pointer.point, page.size);
    // How far it can be drawn out is the model's to say: past the page's edge while preparing, and while teaching
    // no further than the part of the page that shows. The revealer's cover cannot move while a shape is drawn.
    const room = roomToDraw(page.size, view.showing, teaching);

    // What is drawn so far. It is not part of the lesson until the pointer lifts.
    const sketch = sketchOf(what, workspace.paint, workspace.polygonSides, start, page, room);
    const { preview } = sketch;
    preview.classList.add('op-shape-preview');
    view.surface.append(preview);

    /** Where the drag has got to, and whether Shift is held: what letting go now would draw. */
    let end = start;
    let shift = false;
    const draw = (): void => sketch.draw(end, shift);
    const drawTo = (event: PointerEvent): void => {
      end = clampWithin(view.pagePoint(event.clientX, event.clientY), room);
      draw();
    };
    draw();

    return {
      move: drawTo,

      // Shift can change with the pointer still, and what is shown changes with it.
      shift(now) {
        shift = now;
        draw();
      },

      up(event) {
        drawTo(event);
        preview.remove();
        // A press that barely moved was a click, not a drag. Draw nothing.
        const added = sketch.add(() => workspace.newId('o'), teaching);
        if (!added) return;
        workspace.run(added.command);
        if (teaching) return;
        workspace.select([added.id]);
        workspace.setTool('select');
      },

      cancel: () => preview.remove(),
    };
  }
}

/** The sketch for what is being drawn: a polygon's own, or a shape's. */
function sketchOf(what: Exclude<ShapeToDraw, 'freeform'>, paint: Paint, sides: number, start: Point, page: Page, room: Bounds): Sketch {
  if (what === 'polygon') {
    const preview = createPolygonElement();
    let end = start;
    let shift = false;
    return {
      preview,
      draw(to, held) {
        [end, shift] = [to, held];
        stylePolygon(preview, { ...paint, points: regularPolygon(sides, polygonBoxFromDrag(sides, start, end, shift, room)) });
      },
      add(newId, inClass) {
        // What a drag draws, and whether it draws anything, is the model's to say.
        const corners = polygonFromDrag(sides, start, end, shift, room);
        if (!corners) return null;
        const id = newId();
        const command = edit.addPolygon(page, id, paint, corners, inClass);
        return command && { id, command };
      },
    };
  }

  // The kind first, as a shape is saved: the order its fields are written in is the order they are made in here.
  const style = { shape: what, ...paint };
  const preview = createShapeElement();
  let box = shapeFromDrag(what, start, start);
  return {
    preview,
    draw(end, shift) {
      box = shapeFromDrag(what, start, end, shift, room);
      styleShape(preview, { ...style, ...box });
    },
    add(newId, inClass) {
      if (isTooSmallToDraw(box)) return null;
      const id = newId();
      return { id, command: edit.addShape(page, id, style, box, inClass) };
    },
  };
}
