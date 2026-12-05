import type { LessonObject, Page } from '../format';
import type { ObjectPatch } from './commands';
import type { TextMeasurer } from './geometry';
import { toHundredths } from './ink';
import { boundsOf, fitPatch, frameOf, resizingOf } from './kinds';
import type { FrameChange, Resizing } from './kinds';
import { clampToPage } from './shape';

/**
 * Resizing an object by a handle: where its handles are on the page, and the
 * change that dragging one of them to a point makes. Nothing here knows about
 * the screen. Which handles a kind of object has, and how small it can be
 * made, is in the table of kinds, and so is what the box a drag arrives at
 * does to the object: see `resizingOf` and `fitPatch`.
 */

/** A corner or a side of the box around an object. */
type BoxHandle = 'top-left' | 'top' | 'top-right' | 'right' | 'bottom-right' | 'bottom' | 'bottom-left' | 'left';

/** Something to take hold of an object by, to resize it: a corner or a side of its box, or an end of a line. */
export type Handle = BoxHandle | 'start' | 'end';

type Point = readonly [x: number, y: number];

/**
 * Which side of the box each handle moves, across and down: the left or the
 * top is -1, the right or the bottom 1, and 0 is neither. In the order they
 * go round the box, from the top-left.
 */
const PULLS: Record<BoxHandle, readonly [across: -1 | 0 | 1, down: -1 | 0 | 1]> = {
  'top-left': [-1, -1],
  top: [0, -1],
  'top-right': [1, -1],
  right: [1, 0],
  'bottom-right': [1, 1],
  bottom: [0, 1],
  'bottom-left': [-1, 1],
  left: [-1, 0],
};

const isBoxHandle = (handle: Handle): handle is BoxHandle => handle in PULLS;

/** The handles each way of resizing gives an object. */
const HANDLES: Record<Resizing['by'], readonly Handle[]> = {
  box: Object.keys(PULLS) as BoxHandle[],
  width: ['left', 'right'],
  ends: ['start', 'end'],
};

/** A length as it is saved, to a hundredth of a point, and never minus nothing. */
const saved = (value: number): number => toHundredths(value) + 0;

/**
 * The handles an object is resized by, each with where it is on the page, in
 * points. A rectangle or an ellipse has the four corners and four sides of
 * its box, a line its two ends, and a text box its left and right sides,
 * where its words are drawn. None for ink, or for a kind of object from a
 * newer build.
 */
export function handlesOf(object: LessonObject, page: Page, measureText: TextMeasurer): Array<{ handle: Handle; at: [x: number, y: number] }> {
  const resizing = resizingOf(object);
  if (!resizing) return [];

  if (resizing.by === 'ends') {
    const frame = frameOf(object);
    if (!frame || frame.height === null) return [];
    return [
      { handle: 'start', at: [frame.x, frame.y] },
      { handle: 'end', at: [frame.x + frame.width, frame.y + frame.height] },
    ];
  }

  const bounds = boundsOf(object, page, measureText);
  if (!bounds) return [];
  return HANDLES[resizing.by].filter(isBoxHandle).map((handle) => {
    const [across, down] = PULLS[handle];
    return { handle, at: [bounds.left + (bounds.width * (across + 1)) / 2, bounds.top + (bounds.height * (down + 1)) / 2] };
  });
}

/**
 * The change that dragging one of an object's handles to a point on its page
 * makes, or `null` for a handle the object does not have.
 *
 * The handle is kept on the page, as the corners of a shape are while it is
 * drawn. A side stops short of the one opposite by the least the object can
 * be, and the opposite side stays where it was. Places and sizes are saved to
 * a hundredth of a point, as a move is.
 *
 * @param to where the handle is dragged to, in points
 * @param keepProportions what holding Shift does: a rectangle or an ellipse
 *   dragged by a corner stays the shape it was, and a line keeps its direction
 */
export function resizePatch(
  object: LessonObject,
  handle: Handle,
  to: Point,
  keepProportions: boolean,
  page: Page,
  measureText: TextMeasurer,
): ObjectPatch | null {
  const resizing = resizingOf(object);
  if (!resizing || !HANDLES[resizing.by].includes(handle)) return null;

  if (resizing.by === 'ends') {
    const frame = frameOf(object);
    if (!frame || frame.height === null || isBoxHandle(handle)) return null;
    const ends = { start: [frame.x, frame.y], end: [frame.x + frame.width, frame.y + frame.height] } as const;
    return fitPatch(object, endDragged(ends, handle, to, keepProportions, page.size));
  }

  const bounds = boundsOf(object, page, measureText);
  if (!bounds || !isBoxHandle(handle)) return null;
  const sides = { left: bounds.left, top: bounds.top, right: bounds.left + bounds.width, bottom: bounds.top + bounds.height };
  return fitPatch(object, boxDragged(sides, PULLS[handle], to, keepProportions, resizing.smallest, page.size));
}

interface Sides {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The new numbers for a box when the sides a handle moves are dragged to a point. */
function boxDragged(
  was: Sides,
  [across, down]: readonly [across: -1 | 0 | 1, down: -1 | 0 | 1],
  to: Point,
  keepProportions: boolean,
  smallest: number,
  pageSize: readonly [number, number],
): FrameChange {
  const now = { ...was };
  const width = was.right - was.left;
  const height = was.bottom - was.top;

  if (keepProportions && across !== 0 && down !== 0 && width > 0 && height > 0) {
    // The corner opposite stays put, and the box grows or shrinks from it by one amount both ways.
    const heldX = across === 1 ? was.left : was.right;
    const heldY = down === 1 ? was.top : was.bottom;
    // Whichever way the pointer has gone further decides, as it does when a square is drawn.
    const wanted = Math.max((across * (to[0] - heldX)) / width, (down * (to[1] - heldY)) / height);
    const roomAcross = across === 1 ? pageSize[0] - heldX : heldX;
    const roomDown = down === 1 ? pageSize[1] - heldY : heldY;
    const most = Math.min(roomAcross / width, roomDown / height);
    const least = smallest / Math.min(width, height);
    const scale = Math.max(least, Math.min(wanted, most));
    if (across === 1) now.right = heldX + width * scale;
    else now.left = heldX - width * scale;
    if (down === 1) now.bottom = heldY + height * scale;
    else now.top = heldY - height * scale;
  } else {
    const [x, y] = clampToPage(to, pageSize);
    if (across === 1) now.right = Math.max(x, was.left + smallest);
    if (across === -1) now.left = Math.min(x, was.right - smallest);
    if (down === 1) now.bottom = Math.max(y, was.top + smallest);
    if (down === -1) now.top = Math.min(y, was.bottom - smallest);
  }

  // Only the numbers this handle changes. A side that moved is rounded first,
  // and the size is measured from where that put it.
  const left = across === -1 ? saved(now.left) : was.left;
  const top = down === -1 ? saved(now.top) : was.top;
  return {
    ...(across === -1 && { x: left }),
    ...(down === -1 && { y: top }),
    ...(across !== 0 && { width: saved(now.right - left) }),
    ...(down !== 0 && { height: saved(now.bottom - top) }),
  };
}

/** The new numbers for a line when one of its ends is dragged to a point. */
function endDragged(
  ends: { readonly start: Point; readonly end: Point },
  handle: 'start' | 'end',
  to: Point,
  keepProportions: boolean,
  pageSize: readonly [number, number],
): FrameChange {
  const held = handle === 'start' ? ends.end : ends.start;
  const dragged = ends[handle];
  const along: Point = [dragged[0] - held[0], dragged[1] - held[1]];
  // A line whose ends are together has no direction to keep.
  const keeping = keepProportions && (along[0] !== 0 || along[1] !== 0);
  const [x, y] = (keeping ? alongLine(held, along, to, pageSize) : clampToPage(to, pageSize)).map(saved) as [number, number];

  if (handle === 'end') return { width: saved(x - held[0]), height: saved(y - held[1]) };
  return { x, y, width: saved(held[0] - x), height: saved(held[1] - y) };
}

/**
 * The place nearest to a point on the line from `from` in the direction
 * `along`, either way along it, and no further than the page's edge.
 */
function alongLine(from: Point, along: Point, to: Point, pageSize: readonly [number, number]): Point {
  let far = ((to[0] - from[0]) * along[0] + (to[1] - from[1]) * along[1]) / (along[0] ** 2 + along[1] ** 2);
  for (const axis of [0, 1] as const) {
    if (along[axis] === 0) continue;
    const edges = [-from[axis] / along[axis], (pageSize[axis] - from[axis]) / along[axis]];
    far = Math.min(Math.max(far, Math.min(...edges)), Math.max(...edges));
  }
  return [from[0] + along[0] * far, from[1] + along[1] * far];
}
