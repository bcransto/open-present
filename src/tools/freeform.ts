import type { Corner } from '../format';
import { clampToPage, cornerFinishedOn, cornersFrom, edit, nextCorner, rectOf } from '../model';
import type { PageView } from '../view/page-view';
import { createPolygonElement, stylePolygon } from '../view/polygon-element';
import type { Drawing, Dropped, Gesture, PagePointer, Workspace } from './types';

/** How near the pointer has to be to a corner to be on it, in screen pixels. */
const CORNER_REACH = 10;

/**
 * A polygon being drawn corner by corner with the Shape tool.
 *
 * Each press puts down a corner where the pointer lifts, so a corner can be
 * dragged into place before it is let go. A press on the first corner closes
 * the polygon, a press on the last one finishes it, which is what a
 * double-click does, and so does Return. Fewer than three corners draw
 * nothing. Holding Shift holds the side being drawn to a multiple of 45 degrees.
 *
 * The corners put down so far are shown as the polygon they make, in the
 * look it will have: that is exactly what finishing saves. A dashed line runs
 * from the last corner to where the next would go, and is not part of it.
 *
 * It joins the lesson when it is finished, as one step. While preparing it
 * goes on Middle and is left selected. While teaching it goes on the class
 * layer.
 *
 * @param over called when one of its own presses has ended it, before the lesson is changed
 */
export function drawFreeform(workspace: Workspace, view: PageView, over: () => void): Drawing {
  const page = workspace.page;
  const before = workspace.selection;
  // With nothing selected, the look in force is the one for new shapes.
  workspace.select([]);
  const paint = workspace.paint;
  const teaching = workspace.mode === 'teach';

  /** The corners put down so far, as they would be saved. */
  let corners: Corner[] = [];
  /** Where the pointer is on the page, in points, once it has been heard from. */
  let at: [x: number, y: number] | null = null;
  let shift = false;

  // The polygon so far. It is not part of the lesson until it is finished.
  const preview = createPolygonElement();
  preview.classList.add('op-shape-preview');
  preview.hidden = true;
  view.surface.append(preview);

  /** The corner a press where the pointer is would finish the polygon on, if it would. */
  const finishesOn = (): number | null => (at ? cornerFinishedOn(corners, at, CORNER_REACH / view.scale) : null);
  /** Where a press where the pointer is would put the next corner: within the part of the page that shows now, since the revealer's cover can be pulled between two presses. */
  const next = (): Corner | null => (at ? nextCorner(corners, at, shift, view.showing) : null);

  const show = (): void => {
    // Before the first corner is put down there is nothing of it to draw.
    preview.hidden = corners.length === 0;
    if (corners.length > 0) stylePolygon(preview, { ...paint, points: corners });
    const on = finishesOn();
    // A press that would close it shows the side that closes it. One on the last corner adds no side.
    const to = on === 0 ? corners[0]! : on === null ? next() : null;
    // A corner where the last one is would be no corner, so there is no line to it.
    const last = corners.at(-1);
    const line = to && last && to[0] === last[0] && to[1] === last[1] ? null : to;
    view.overlay.showPolygonGuide({ corners, next: line, finishesOn: on });
  };

  const pointTo = (clientX: number, clientY: number): void => {
    at = clampToPage(view.pagePoint(clientX, clientY), page.size);
    show();
  };

  const clear = (): void => {
    preview.remove();
    view.overlay.showPolygonGuide(null);
  };

  /** Adds the polygon to the lesson, if there is one to add. */
  const add = (): void => {
    clear();
    if (corners.length < 3) return;
    const id = workspace.newId('o');
    const command = edit.addPolygon(page, id, paint, corners, teaching);
    if (command && workspace.run(command)) workspace.made(id);
  };

  /** Takes it all away with nothing added. Esc puts the selection back too. A change of tool, mode or page has already settled it. */
  const drop = (why: Dropped): void => {
    clear();
    if (why === 'let-go') workspace.select(before);
  };

  /** Puts down a corner where the pointer is, or finishes the polygon if that is what a press there does. */
  const put = (): void => {
    if (finishesOn() !== null) {
      over();
      add();
      return;
    }
    const corner = next();
    if (corner) corners = cornersFrom([...corners, corner], rectOf(page.size));
    show();
  };

  return {
    press(pointer: PagePointer): Gesture {
      pointTo(pointer.clientX, pointer.clientY);
      return {
        move: (event) => pointTo(event.clientX, event.clientY),
        up(event) {
          pointTo(event.clientX, event.clientY);
          put();
        },
        // The corner that was held is not put down. The rest stay. With none put down, that
        // corner was all there was of the drawing, which is over: nothing is left to show for
        // it, and it must not go on taking keys and presses unseen.
        cancel(why) {
          if (corners.length > 0) return show();
          over();
          drop(why);
        },
      };
    },

    hover: (event) => pointTo(event.clientX, event.clientY),

    // Shift can change with the pointer still, and the line shown changes with it.
    shift(held) {
      shift = held;
      show();
    },

    finish: add,
    cancel: drop,
  };
}
