import type { LessonObject, Page } from '../format';
import type { ObjectPatch } from './commands';
import { rectOf } from './geometry';
import type { Bounds, TextMeasurer } from './geometry';
import { saved, toHundredths } from './hundredths';
import { boundsOf, movePatch } from './kinds';
import { unlockedOn } from './locks';
import type { Locks } from './locks';

/** An object and the space it takes up. */
export interface Measured {
  id: string;
  bounds: Bounds;
}

/**
 * These objects with the space each takes up on its page. A kind of object
 * from a newer build, which this one cannot place, is left out.
 */
export function measure(objects: readonly LessonObject[], page: Page, measureText: TextMeasurer): Measured[] {
  const measured: Measured[] = [];
  for (const object of objects) {
    const bounds = boundsOf(object, page, measureText);
    if (bounds) measured.push({ id: object.id, bounds });
  }
  return measured;
}

/** How far to move one object. */
export interface Move {
  id: string;
  dx: number;
  dy: number;
}

export type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export type Axis = 'horizontal' | 'vertical';

/**
 * How far in from the page's edges the point an object is taken hold of by stays, when the object is dragged
 * while teaching, in points: room for a finger to press there. See `limitMoveInClass`.
 */
const GRIP_INSIDE_PAGE = 30;

/**
 * How far from its page an object may be while a lesson is prepared: the rectangle that the one it
 * covers has to touch. It is the page with a page's width beside it each way, and a page's height
 * above it and below it. So an object can be dragged right off its page, to wait in the grey round
 * it, and no further than a page's width or height clear of it, where it can still be found.
 *
 * This is the one place that says so. A drag is cut short by it, and so is a move by the arrow keys
 * or by a step of the command line tool: `limitMove`. A handle is dragged no further out than it.
 * And whatever else could leave an object beyond it brings the object back to it: `keptInReach`
 * and `backWithinReach`.
 */
export function reachOf(pageSize: readonly [number, number]): Bounds {
  return { left: -pageSize[0], top: -pageSize[1], width: 3 * pageSize[0], height: 3 * pageSize[1] };
}

/** How far putting a place on the hundredths can move it, in points: half a hundredth, and a hair for the sums. */
const ROUNDED_BY = 0.005 + 1e-9;

const right = (bounds: Bounds): number => bounds.left + bounds.width;
const bottom = (bounds: Bounds): number => bounds.top + bounds.height;

/** The smallest rectangle that holds all of these. */
export function boundsOfAll(items: readonly Measured[]): Bounds {
  const left = Math.min(...items.map((item) => item.bounds.left));
  const top = Math.min(...items.map((item) => item.bounds.top));
  return {
    left,
    top,
    width: Math.max(...items.map((item) => right(item.bounds))) - left,
    height: Math.max(...items.map((item) => bottom(item.bounds))) - top,
  };
}

/**
 * A move smaller than this is no move at all, in points. A text box's size is
 * measured, so objects that are already in place can come out a hair off.
 */
const STANDSTILL = 0.01;

function withoutStandstill(moves: Move[]): Move[] {
  return moves.filter((move) => Math.abs(move.dx) >= STANDSTILL || Math.abs(move.dy) >= STANDSTILL);
}

/**
 * The moves that line objects up with each other: by an edge, or by their
 * centres. They line up within the space they already cover, so the group as a
 * whole stays where it is. Objects already in place are left out.
 */
export function alignMoves(items: readonly Measured[], how: Alignment): Move[] {
  if (items.length < 2) return [];
  const all = boundsOfAll(items);
  return withoutStandstill(
    items.map(({ id, bounds }) => {
      switch (how) {
        case 'left':
          return { id, dx: all.left - bounds.left, dy: 0 };
        case 'center':
          return { id, dx: all.left + all.width / 2 - (bounds.left + bounds.width / 2), dy: 0 };
        case 'right':
          return { id, dx: right(all) - right(bounds), dy: 0 };
        case 'top':
          return { id, dx: 0, dy: all.top - bounds.top };
        case 'middle':
          return { id, dx: 0, dy: all.top + all.height / 2 - (bounds.top + bounds.height / 2) };
        case 'bottom':
          return { id, dx: 0, dy: bottom(all) - bottom(bounds) };
      }
    }),
  );
}

/**
 * What centring these objects on their page would place, with the space each takes up: those that
 * no lock holds and that this build can place. Empty when there is nothing to centre. The buttons
 * that centre ask this, so that they are offered only when one of them could move something, and
 * the editing function centres exactly these.
 */
export function toBeCentred(page: Page, ids: readonly string[], measureText: TextMeasurer, locks: Locks): Measured[] {
  return measure(unlockedOn(page, ids, locks), page, measureText);
}

/**
 * The moves that put objects in the middle of their page, across it (`horizontal`) or down it
 * (`vertical`). They move as one block, by one amount, so each stays where it was among the others:
 * it is the space they cover together that is centred. The amount is put on the hundredths, so that
 * objects whose places are on them stay exactly as far apart. None if they are there already.
 */
export function centreMoves(items: readonly Measured[], pageSize: readonly [number, number], axis: Axis): Move[] {
  if (items.length === 0) return [];
  const all = boundsOfAll(items);
  const dx = axis === 'horizontal' ? toHundredths(pageSize[0] / 2 - (all.left + all.width / 2)) : 0;
  const dy = axis === 'vertical' ? toHundredths(pageSize[1] / 2 - (all.top + all.height / 2)) : 0;
  return withoutStandstill(items.map(({ id }) => ({ id, dx, dy })));
}

/**
 * The moves that space objects out evenly along one direction. The two at the
 * ends stay put, and the gaps between neighbours are made equal. It takes
 * three or more to have anything to do.
 */
export function distributeMoves(items: readonly Measured[], axis: Axis): Move[] {
  if (items.length < 3) return [];
  const start = (bounds: Bounds): number => (axis === 'horizontal' ? bounds.left : bounds.top);
  const size = (bounds: Bounds): number => (axis === 'horizontal' ? bounds.width : bounds.height);

  const ordered = [...items].sort((a, b) => start(a.bounds) - start(b.bounds));
  const first = ordered[0]!.bounds;
  const last = ordered.at(-1)!.bounds;
  const span = start(last) + size(last) - start(first);
  const taken = ordered.reduce((sum, item) => sum + size(item.bounds), 0);
  const gap = (span - taken) / (ordered.length - 1);

  let next = start(first);
  return withoutStandstill(
    ordered.map(({ id, bounds }) => {
      const shift = next - start(bounds);
      next += size(bounds) + gap;
      return axis === 'horizontal' ? { id, dx: shift, dy: 0 } : { id, dx: 0, dy: shift };
    }),
  );
}

/**
 * What a drag of the Shape tool has to draw in. The drag starts on the page. While a lesson is
 * prepared it can run on past the page's edge, as far as an object may be from its page. While
 * teaching it stays on the part of the page that shows, since nothing off the page is seen there,
 * nor anything under the revealer's cover.
 *
 * @param showing the size of the part of the page that shows, from its top-left
 * @param inClass true for what is drawn while teaching
 */
export function roomToDraw(pageSize: readonly [number, number], showing: readonly [number, number], inClass: boolean): Bounds {
  return inClass ? rectOf(showing) : reachOf(pageSize);
}

/**
 * How far to move something so that it is within reach of a page of this size: back, by as little
 * as that takes, until it is a page's width or height clear of the page and no more. No move at
 * all for something that is there already, on the page or off it. This is for an object that finds
 * itself on a page it was not placed on: a page made smaller under it, or one it is pasted onto.
 *
 * @param covered the rectangle the object covers
 */
export function backWithinReach(covered: Bounds, pageSize: readonly [number, number]): [dx: number, dy: number] {
  const reach = reachOf(pageSize);
  const back = (from: number, extent: number, near: number, far: number): number => Math.min(0, far - from) + Math.max(0, near - (from + extent));
  return [back(covered.left, covered.width, reach.left, right(reach)), back(covered.top, covered.height, reach.top, bottom(reach))];
}

/**
 * Where something goes along one side of a page so that the whole of it is
 * on the page: where it is wanted, moved by as little as that takes, and at
 * the page's edge if it is longer than the page. It is put on the
 * hundredths. This is for what is put down at a place: a picture dropped
 * on the page, and an item dragged out of the library.
 *
 * @param wanted where its left or top edge is wanted, in points
 * @param extent how far it reaches from there
 * @param most how long that side of the page is
 */
export function wholeOnPage(wanted: number, extent: number, most: number): number {
  // Adding 0 makes a zero with a minus sign a plain one, which is what is saved.
  return saved(Math.max(0, Math.min(wanted, most - extent)));
}

/**
 * A change to an object that may leave it out of reach of its page, with the move that brings it
 * back added: the least that leaves it a page's width or height clear of the page and no more,
 * which `reachOf` says. The change as it is, for an object it leaves within reach. This is for a
 * change that is not a move and can still carry an object further off: a turn or a flip of one
 * that is already off the page, about a middle that is further off still, and a crop that takes
 * away the part of a picture that was within reach.
 *
 * It goes by the rectangle the object covers once changed. So nothing is moved that still touches
 * the reach, and a change that leaves an object covering just what it did, as half a turn of a
 * line does, moves nothing.
 *
 * There is an allowance for rounding, and for nothing else. An object can rest a hair past the
 * limit: a drag saved by a version that put a move on the nearest hundredth after cutting it short
 * could leave it half a hundredth of a point past. A change that puts its own place on the
 * hundredths can cost half a hundredth more. So one that was within half a hundredth of the limit, or inside it, and is left
 * no more than half a hundredth further past than it was, is left alone: at most a hundredth past
 * in all. Without that, a flip of a picture resting at the limit, which moves its rectangle by
 * thousandths, would be brought back by a whole hundredth that the flip back could not take off.
 *
 * The allowance is measured from the limit and not from wherever the object was, so it does not
 * gather: however many small turns are made at the limit, the object is never more than a
 * hundredth past, and the next change that would take it further brings it back. One that was
 * further past than rounding leaves anything, as one from a file made by hand can be, is brought
 * back by any change that does not itself leave it within that hundredth.
 */
export function keptInReach(object: LessonObject, patch: ObjectPatch, page: Page, measureText: TextMeasurer): ObjectPatch {
  const changed = { ...object, ...patch } as LessonObject;
  const covered = boundsOf(changed, page, measureText);
  const was = boundsOf(object, page, measureText);
  if (!covered || !was) return patch;
  const reach = reachOf(page.size);
  /** How far a rectangle is past where it may be along one way of the page: beyond the far limit, or short of the near one. */
  const past = (from: number, extent: number, near: number, far: number): number => Math.max(from - far, near - (from + extent), 0);
  const back = (from: number, extent: number, near: number, far: number, before: number): number => {
    if (past(from, extent, near, far) <= Math.min(before, ROUNDED_BY) + ROUNDED_BY) return 0;
    return from > far ? far - from : near - (from + extent);
  };
  const dx = back(covered.left, covered.width, reach.left, right(reach), past(was.left, was.width, reach.left, right(reach)));
  const dy = back(covered.top, covered.height, reach.top, bottom(reach), past(was.top, was.height, reach.top, bottom(reach)));
  return dx === 0 && dy === 0 ? patch : { ...patch, ...movePatch(changed, dx, dy) };
}

/**
 * A move along one way of the page, kept between the least and the most it may be, and put on the hundredths.
 *
 * A move that is cut short is put on the hundredth just inside its limit, not the nearest one. The nearest can
 * be half a hundredth past the limit, and the object would then be past it by that much: enough for the next
 * drag to find it a hair short or a hair over, and to move it a hundredth when it should move nothing.
 */
function cutShort(wanted: number, least: number, most: number): number {
  // What is already past a limit is not taken further out, and can come back.
  const [low, high] = [Math.min(least, 0), Math.max(most, 0)];
  // A hair is given for the sums, so that a limit which is on the hundredths but for them is not put a whole hundredth short.
  const justInside = (limit: number): number => saved(Math.trunc(limit * 100 + Math.sign(limit) * 1e-6) / 100);
  return Math.min(Math.max(saved(wanted), justInside(low)), justInside(high));
}

/**
 * How far a drag moves what is dragged while a lesson is prepared: as far as wanted, cut short so
 * that none of the objects being moved goes out of reach of the page, which `reachOf` says, and
 * then put on the hundredths. They all move by the same amount, so they keep their places among
 * themselves.
 *
 * A move that is cut short is put on the hundredth just inside where it was cut, so a drag never
 * leaves an object past its limit, however little: see `cutShort`. Where the cut is itself on the
 * hundredths, that is the cut. It is not whenever the rectangle it is cut by, or the page's size,
 * is not: a turned object; a text box, whose size is measured; an object from a file older than
 * the hundredths; any object on a page from a PDF, whose size is kept as it was measured.
 *
 * A drag moves by whole hundredths of a point because that is all that is saved of one: every
 * place is saved to a hundredth. So this is also where it is decided that a drag has gone no
 * distance, which is when it answers `[0, 0]`, exactly. Whatever asks whether anything moved asks
 * that of what comes from here: a move, a drag of copies, and a drag pulled into line. A drag of
 * less than half a hundredth, or a pull back to within a hair of where things began, is then no
 * move and makes no copy, and nothing has to compare two sums of floating-point numbers to find
 * that out.
 *
 * @param covers the rectangle each object covers before the drag
 */
export function limitMove(covers: readonly Bounds[], delta: readonly [number, number], pageSize: readonly [number, number]): [dx: number, dy: number] {
  if (covers.length === 0) return [saved(delta[0]), saved(delta[1])];
  const reach = reachOf(pageSize);
  const limit = (wanted: number, runs: ReadonlyArray<readonly [from: number, extent: number]>, near: number, far: number): number =>
    cutShort(wanted, Math.max(...runs.map(([from, extent]) => near - (from + extent))), Math.min(...runs.map(([from]) => far - from)));
  return [
    limit(delta[0], covers.map((cover) => [cover.left, cover.width]), reach.left, right(reach)),
    limit(delta[1], covers.map((cover) => [cover.top, cover.height]), reach.top, bottom(reach)),
  ];
}

/** An object that is dragged while teaching, as much as the rule for the drag needs of it. See `heldInClass`. */
export interface HeldInClass {
  /** The point it is taken hold of by, where it is drawn while teaching, before the drag: `gripOf`. */
  grip: readonly [x: number, y: number];
  /** Whether it is showing. One that is hidden is not drawn, and no press takes it. */
  shown: boolean;
}

/**
 * How far a drag moves what is dragged while teaching: as `limitMove` has it, but cut short near
 * the page. Nothing off the page is seen or pressed while teaching, so whatever a drag leaves
 * there must be something that can be taken hold of and brought back. Each object has a point it
 * is picked up by, its grip, which `gripOf` says: the middle of what a press takes of it. A drag
 * takes that point no nearer the page's edge than thirty points, the same on all four sides. So
 * up to half of an object can hang off the page, any side or corner of it, and its middle is
 * always there to press, with room for a finger.
 *
 * It is a point and not a share of the rectangle the object covers, because that rectangle is not
 * what a press takes: a corner of it holds nothing of an ellipse or of a turned shape, and the
 * empty end of a text box holds none of its words.
 *
 * An object whose grip is nearer an edge than that already, prepared so, is taken no nearer, and
 * can come back. Thirty points is how near a drag goes, not how near an object may be.
 *
 * A group is dragged as one and keeps its shape, so some of it must hold the rest. A member
 * holds if a press could take it now: it is showing, and its grip is on the page. Every one that
 * holds is kept as an object by itself is. One that does not hold goes where the others go: a
 * member that is hidden, such as an answer waiting to be shown, or one whose grip is off the
 * page, left there while the lesson was prepared. Its grip goes no further than an object may be
 * from its page, which `reachOf` says. So a drag cannot carry off the page anything that could be
 * picked up before it.
 *
 * If no member holds, the one nearest the page does, of those that are showing if any is: it can
 * come back, and goes no further out. That is all an object by itself whose grip is off the page
 * can do.
 */
export function limitMoveInClass(held: readonly HeldInClass[], delta: readonly [number, number], pageSize: readonly [number, number]): [dx: number, dy: number] {
  if (held.length === 0) return [saved(delta[0]), saved(delta[1])];
  /** How far off the page a grip is: nothing for one that is on it. */
  const off = ({ grip }: HeldInClass): number => Math.hypot(Math.max(-grip[0], grip[0] - pageSize[0], 0), Math.max(-grip[1], grip[1] - pageSize[1], 0));
  const pressed = held.some((each) => each.shown) ? held.filter((each) => each.shown) : held;
  const nearest = pressed.reduce((best, each) => (off(each) < off(best) ? each : best));
  const holding = new Set(off(nearest) === 0 ? pressed.filter((each) => off(each) === 0) : [nearest]);

  const reach = reachOf(pageSize);
  const limit = (axis: 0 | 1): number => {
    const [first, last] = [GRIP_INSIDE_PAGE, pageSize[axis] - GRIP_INSIDE_PAGE];
    const [near, far] = axis === 0 ? [reach.left, right(reach)] : [reach.top, bottom(reach)];
    return cutShort(
      delta[axis],
      Math.max(...held.map((each) => (holding.has(each) ? first : near) - each.grip[axis])),
      Math.min(...held.map((each) => (holding.has(each) ? last : far) - each.grip[axis])),
    );
  };
  return [limit(0), limit(1)];
}
