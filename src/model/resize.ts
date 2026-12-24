import type { LessonObject, Page } from '../format';
import type { ObjectPatch } from './commands';
import { keptInReach, reachOf } from './arrange';
import { clampWithin, turnedAbout } from './geometry';
import type { Bounds, TextMeasurer } from './geometry';
import { saved } from './hundredths';
import { fitPatch, frameOf, resizingOf, turnedBoxOf } from './kinds';
import type { TurnedBox } from './kinds';
import type { FrameChange, Resizing } from './kinds';

/**
 * Resizing an object by a handle: where its handles are on the page, and the
 * change that dragging one of them to a point makes. Nothing here knows about
 * the screen. Which handles a kind of object has, and how small it can be
 * made, is in the table of kinds, and so is what the box a drag arrives at
 * does to the object: see `resizingOf` and `fitPatch`.
 *
 * An object that is turned is resized in its own frame: its handles are on
 * the corners and sides of its own box as that is drawn, turned, and a point
 * a handle is dragged to is turned back to where it would be if the object
 * were upright. From there the sums are the same for every angle.
 */

/**
 * An object's own box and how it is turned, with the two ways between the
 * page and the box's own frame, in which the box is upright.
 */
function frameAround({ box, rotation, about }: TurnedBox) {
  return {
    box,
    turned: rotation !== 0,
    /** Where a point of the upright box is on the page. */
    onPage: (point: Point): Point => (rotation === 0 ? point : turnedAbout(point, about, rotation)),
    /** Where a point on the page is in the frame the box is upright in. */
    inFrame: (point: Point): Point => (rotation === 0 ? point : turnedAbout(point, about, -rotation)),
  };
}

type TurnedFrame = ReturnType<typeof frameAround>;

/**
 * An object's own box with the frame it is upright in, or `null` for a kind
 * of object from a newer build.
 */
function frameFor(object: LessonObject, page: Page, measureText: TextMeasurer): TurnedFrame | null {
  const turned = turnedBoxOf(object, page, measureText);
  return turned && frameAround(turned);
}

/** A corner or a side of the box around an object. */
export type BoxHandle = 'top-left' | 'top' | 'top-right' | 'right' | 'bottom-right' | 'bottom' | 'bottom-left' | 'left';

/** Something to take hold of an object by, to resize it: a corner or a side of its box, or an end of a line. */
export type Handle = BoxHandle | 'start' | 'end';

type Point = readonly [x: number, y: number];

/**
 * Which side of the box each handle moves, across and down: the left or the
 * top is -1, the right or the bottom 1, and 0 is neither. In the order they
 * go round the box, from the top-left.
 */
export const PULLS: Record<BoxHandle, readonly [across: -1 | 0 | 1, down: -1 | 0 | 1]> = {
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
  corners: ['top-left', 'top-right', 'bottom-right', 'bottom-left'],
  width: ['left', 'right'],
  height: ['top', 'bottom'],
  ends: ['start', 'end'],
};

/**
 * Whether a drag of one of an object's handles keeps its proportions, given
 * whether Shift is held. A rectangle, an ellipse or a polygon is pulled into
 * any shape and keeps its proportions only while Shift is held, as a line
 * keeps its direction. A picture is the other way about: squashed, it is spoilt, so it
 * keeps its proportions unless Shift is held. Whatever drags a handle asks
 * here, and hands the answer to `resizePatch`.
 */
export function keepsProportions(object: LessonObject, shiftHeld: boolean): boolean {
  return resizingOf(object)?.by === 'corners' ? !shiftHeld : shiftHeld;
}

/**
 * The handles an object is resized by, each with where it is on the page, in
 * points. A rectangle, an ellipse or a polygon has the four corners and four sides of
 * its box (a polygon whose corners are all in one line, only the two ends of that line), a picture the four corners of its, a line its two ends, and a text
 * box its left and right sides, where its words are drawn. Those of a turned object are turned with it.
 * None for ink, or for a kind of object from a newer build.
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

  const frame = frameFor(object, page, measureText);
  if (!frame) return [];
  const { box } = frame;
  return HANDLES[resizing.by].filter(isBoxHandle).map((handle) => {
    const [across, down] = PULLS[handle];
    const [x, y] = frame.onPage([box.left + (box.width * (across + 1)) / 2, box.top + (box.height * (down + 1)) / 2]);
    return { handle, at: [x, y] };
  });
}

/**
 * The change that dragging one of an object's handles to a point on its page
 * makes, or `null` for a handle the object does not have.
 *
 * The point it is dragged to can be off the page, and is kept within reach
 * of it: no further than a page's width or height clear, which `reachOf`
 * says. A side stops short of the one opposite by the least
 * the object can be, and the opposite side stays where it was on the page,
 * however the object is turned. Places and sizes are saved to a hundredth of
 * a point, as a move is.
 *
 * @param to where the handle is dragged to, in points
 * @param keepProportions true if a rectangle, an ellipse, a polygon or a picture dragged
 *   by a corner is to stay the shape it was, and a line to keep its
 *   direction. Which of those Shift asks for is `keepsProportions` to say.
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
    return fitPatch(object, endDragged(ends, handle, to, keepProportions, reachOf(page.size)));
  }

  const frame = frameFor(object, page, measureText);
  if (!frame || !isBoxHandle(handle)) return null;
  const patch = fitPatch(object, boxDragged(frame, PULLS[handle], to, keepProportions, resizing.smallest, reachOf(page.size)));
  // The handle is within reach, and that is not all of the object: a turned one made shorter from its near side is carried
  // away from the page by it, with the handle going nowhere it may not. So what it leaves is asked of as well.
  return patch && keptInReach(object, patch, page, measureText);
}

interface Sides {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The new numbers for a box when the sides a handle moves are dragged to a
 * point. It is worked out in the frame the box is upright in.
 *
 * @param within how far the handle may go: see `reachOf`
 */
function boxDragged(
  frame: TurnedFrame,
  [across, down]: readonly [across: -1 | 0 | 1, down: -1 | 0 | 1],
  to: Point,
  keepProportions: boolean,
  smallest: number,
  within: Bounds,
): FrameChange {
  const { box } = frame;
  const was: Sides = { left: box.left, top: box.top, right: box.left + box.width, bottom: box.top + box.height };
  const now = { ...was };
  const { width, height } = box;
  // The pointer is kept within reach of the page, and then seen from the box's own frame.
  const [x, y] = frame.inFrame(clampWithin(to, within));

  if (keepProportions && across !== 0 && down !== 0 && width > 0 && height > 0) {
    // The corner opposite stays put, and the box grows or shrinks from it by one amount both ways.
    const heldX = across === 1 ? was.left : was.right;
    const heldY = down === 1 ? was.top : was.bottom;
    // Whichever way the pointer has gone further decides, as it does when a square is drawn.
    const wanted = Math.max((across * (x - heldX)) / width, (down * (y - heldY)) / height);
    const most = mostWithin(frame.onPage([heldX, heldY]), frame.onPage([heldX + across * width, heldY + down * height]), within);
    const least = smallest / Math.min(width, height);
    const scale = Math.max(least, Math.min(wanted, most));
    if (across === 1) now.right = heldX + width * scale;
    else now.left = heldX - width * scale;
    if (down === 1) now.bottom = heldY + height * scale;
    else now.top = heldY - height * scale;
  } else {
    if (across === 1) now.right = Math.max(x, was.left + smallest);
    if (across === -1) now.left = Math.min(x, was.right - smallest);
    if (down === 1) now.bottom = Math.max(y, was.top + smallest);
    if (down === -1) now.top = Math.min(y, was.bottom - smallest);
  }

  // Only the numbers this handle changes. A side that moved is rounded first,
  // and the size is measured from where that put it.
  const left = across === -1 ? saved(now.left) : was.left;
  const top = down === -1 ? saved(now.top) : was.top;
  const size = {
    ...(across !== 0 && { width: saved(now.right - left) }),
    ...(down !== 0 && { height: saved(now.bottom - top) }),
  };
  if (across !== -1 && down !== -1) return size;

  // The box's top-left corner has moved in its own frame. Where it now is on
  // the page is where the object is to be fitted: for a turned object, both
  // numbers of it. A kind turned about that corner takes it as its place. A
  // kind turned about its middle, as a polygon is, puts its box where the
  // corner is then drawn there: its kind's fit says how.
  const [cornerX, cornerY] = frame.onPage([left, top]);
  return {
    ...((frame.turned || across === -1) && { x: saved(cornerX) }),
    ...((frame.turned || down === -1) && { y: saved(cornerY) }),
    ...size,
  };
}

/**
 * How many times its size a box can be, grown from a corner that stays put,
 * before the corner opposite goes further than it may. Both corners are given
 * as they are on the page, so this is the same sum however the box is turned.
 */
function mostWithin(held: Point, corner: Point, within: Bounds): number {
  const [near, far] = edgesOf(within);
  let most = Infinity;
  for (const axis of [0, 1] as const) {
    const grows = corner[axis] - held[axis];
    if (grows > 0) most = Math.min(most, (far[axis] - held[axis]) / grows);
    if (grows < 0) most = Math.min(most, (held[axis] - near[axis]) / -grows);
  }
  return most;
}

/** A rectangle's near corner and its far one: its left and top, and its right and bottom. */
const edgesOf = (box: Bounds): [near: Point, far: Point] => [
  [box.left, box.top],
  [box.left + box.width, box.top + box.height],
];

/** The new numbers for a line when one of its ends is dragged to a point. */
function endDragged(
  ends: { readonly start: Point; readonly end: Point },
  handle: 'start' | 'end',
  to: Point,
  keepProportions: boolean,
  within: Bounds,
): FrameChange {
  const held = handle === 'start' ? ends.end : ends.start;
  const dragged = ends[handle];
  const along: Point = [dragged[0] - held[0], dragged[1] - held[1]];
  // A line whose ends are together has no direction to keep.
  const keeping = keepProportions && (along[0] !== 0 || along[1] !== 0);
  const [x, y] = (keeping ? alongLine(held, along, to, within) : clampWithin(to, within)).map(saved) as [number, number];

  if (handle === 'end') return { width: saved(x - held[0]), height: saved(y - held[1]) };
  return { x, y, width: saved(held[0] - x), height: saved(held[1] - y) };
}

/**
 * The place nearest to a point on the line from `from` in the direction
 * `along`, either way along it, and no further than the line may go.
 */
function alongLine(from: Point, along: Point, to: Point, within: Bounds): Point {
  const [near, reach] = edgesOf(within);
  let far = ((to[0] - from[0]) * along[0] + (to[1] - from[1]) * along[1]) / (along[0] ** 2 + along[1] ** 2);
  for (const axis of [0, 1] as const) {
    if (along[axis] === 0) continue;
    const edges = [(near[axis] - from[axis]) / along[axis], (reach[axis] - from[axis]) / along[axis]];
    far = Math.min(Math.max(far, Math.min(...edges)), Math.max(...edges));
  }
  return [from[0] + along[0] * far, from[1] + along[1] * far];
}
