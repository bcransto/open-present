import type { LessonObject, Page } from '../format';
import type { ObjectPatch } from './commands';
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

/** How much of an object must stay on the page so it can always be found again, in points. */
export const KEEP_ON_PAGE = 10;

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
 * How far to move something so that it can be found on a page of this size:
 * back from beyond the right or bottom edge until ten points of it are on the
 * page. No move at all for something that is there already. This is for an
 * object that finds itself on a page it was not placed on: a page made
 * smaller under it, or one it is pasted onto.
 *
 * @param position the object's x and y
 */
export function moveOntoPage(position: readonly [number, number], pageSize: readonly [number, number]): [dx: number, dy: number] {
  const back = (axis: 0 | 1): number => Math.min(0, pageSize[axis] - KEEP_ON_PAGE - position[axis]);
  return [back(0), back(1)];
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
 * A change to an object that may leave it where it could not be found, with
 * the move that brings it back added: the least that puts ten points of it
 * on the page again. The change as it is, for an object it leaves on the
 * page. This is for a change that is not a move and can still carry an
 * object over the edge: a turn or a flip of one whose middle is already
 * beyond it.
 *
 * It goes by the rectangle the object covers once changed, and not by the
 * point of it a drag keeps on the page. A line's is its start, and a flip or
 * half a turn can put that beyond the edge and leave the line covering just
 * what it did. So nothing is moved that still reaches the page: only what
 * begins more than ten points short of the right or the bottom edge, or
 * ends before the left or the top one.
 *
 * So the limit is not the same all round. At the right and the bottom it is
 * where a drag stops, ten points showing. At the left and the top a drag
 * stops with the rectangle's corner at the page's edge, and the limit here
 * is further out: the rectangle ending at that edge. What is past either is
 * brought in until ten points show.
 *
 * There is an allowance for rounding, and for nothing else. An object can
 * rest a hair past the limit: a drag is put on the hundredths after it is
 * cut short, which can leave it half a hundredth of a point past. A change
 * that puts its own place on the hundredths can cost half a hundredth more.
 * So one that was within half a hundredth of the limit, or inside it, and is
 * left no more than half a hundredth further past than it was, is left
 * alone: at most a hundredth past in all. Without that, a flip of a picture
 * resting at the page's edge, which moves its rectangle by thousandths, would
 * be brought back by a whole hundredth that the flip back could not take off.
 * With it, two flips put back exactly a picture within half a hundredth of
 * the limit, as a drag leaves it. One that turns have left nearer the whole
 * hundredth can still be carried over it by a flip, brought back, and end a
 * hundredth from where it began.
 *
 * The allowance is measured from the limit and not from wherever the object
 * was, so it does not gather: however many small turns are made at the edge,
 * the object is never more than a hundredth past, and the next change that
 * would take it further brings it back. A hundredth past is not always
 * something showing: at the right and the bottom it is ten points less a
 * hundredth on the page, and at the left and the top it is the object ending
 * a hundredth before the page's edge, with nothing on it. One that was further
 * past than rounding leaves anything, as one that begins off the page is, is
 * brought back by any change that does not itself leave it within that
 * hundredth.
 */
export function keptOnPage(object: LessonObject, patch: ObjectPatch, page: Page, measureText: TextMeasurer): ObjectPatch {
  const changed = { ...object, ...patch } as LessonObject;
  const covered = boundsOf(changed, page, measureText);
  const was = boundsOf(object, page, measureText);
  if (!covered || !was) return patch;
  /** How far a rectangle is past where it may be along one side of the page: past the far limit, or short of the near edge. */
  const past = (from: number, extent: number, size: number): number => Math.max(from - (size - KEEP_ON_PAGE), -(from + extent), 0);
  const back = (from: number, extent: number, size: number, before: number): number => {
    if (past(from, extent, size) <= Math.min(before, ROUNDED_BY) + ROUNDED_BY) return 0;
    return from > size - KEEP_ON_PAGE ? size - KEEP_ON_PAGE - from : KEEP_ON_PAGE - (from + extent);
  };
  const dx = back(covered.left, covered.width, page.size[0], past(was.left, was.width, page.size[0]));
  const dy = back(covered.top, covered.height, page.size[1], past(was.top, was.height, page.size[1]));
  return dx === 0 && dy === 0 ? patch : { ...patch, ...movePatch(changed, dx, dy) };
}

/**
 * A crop of a picture, with the move added that brings back onto the page one
 * it leaves too little of there to be found: the least that puts ten points
 * of what shows on the page, across and down, or the whole of it if it is
 * less than that. The crop as it is, for any other.
 *
 * It is not `keptOnPage`, because a crop is to leave what shows where it was,
 * and a turn and a flip need not. That one looks at where a rectangle begins,
 * so a strip five points wide, all of it on the page and flush with the right
 * edge, is past its limit. This one asks how much is on the page. So a part
 * that is all there never moves, and cropped back to the whole it is where it
 * was. Nor does a picture move along a side of the page that it has no less
 * on than before: one cropped from the bottom is not moved across.
 *
 * The same hundredth is allowed for rounding as there: half for the picture,
 * which can rest that far over the edge already, and half for putting the
 * corner of a turned one on the hundredths.
 */
export function cropKeptOnPage(picture: LessonObject, crop: ObjectPatch, page: Page, measureText: TextMeasurer): ObjectPatch {
  const cropped = { ...picture, ...crop } as LessonObject;
  const covered = boundsOf(cropped, page, measureText);
  const was = boundsOf(picture, page, measureText);
  if (!covered || !was) return crop;
  /** How much of a rectangle is on the page along one side of it. Less than nothing, for one that is off it. */
  const onPage = (from: number, extent: number, size: number): number => Math.min(from + extent, size) - Math.max(from, 0);
  const back = (from: number, extent: number, size: number, before: number): number => {
    const needed = Math.min(KEEP_ON_PAGE, extent);
    if (onPage(from, extent, size) >= Math.min(needed, before) - 2 * ROUNDED_BY) return 0;
    return from > size - needed ? size - needed - from : needed - (from + extent);
  };
  const dx = back(covered.left, covered.width, page.size[0], onPage(was.left, was.width, page.size[0]));
  const dy = back(covered.top, covered.height, page.size[1], onPage(was.top, was.height, page.size[1]));
  return dx === 0 && dy === 0 ? crop : { ...crop, ...movePatch(cropped, dx, dy) };
}

/**
 * How far a drag moves what is dragged: as far as wanted, cut short so that
 * none of the objects being moved leaves the page, and then put on the
 * hundredths. They all move by the same amount, so they keep their places
 * among themselves.
 *
 * The move is put on the hundredths after it is cut short, so it can end as
 * much as half a hundredth of a point past where it was cut, whenever the
 * cut itself is not on the hundredths. That is whenever the place it is cut
 * by, or the page's size, is not: a turned object, which is kept on the page
 * by the rectangle it covers; an object from a file older than the
 * hundredths; any object on a page from a PDF, whose size is kept as it was
 * measured; and whatever else brings a number that is not a whole hundredth.
 * Ten points of each stay on the page to within that half hundredth, and
 * `keptOnPage` allows for it.
 *
 * A drag moves by whole hundredths of a point because that is all that is
 * saved of one: every place is saved to a hundredth. So this is also where it
 * is decided that a drag has gone no distance, which is when it answers
 * `[0, 0]`, exactly. Whatever asks whether anything moved asks that of what
 * comes from here: a move, a drag of copies, and a drag pulled into line. A
 * drag of less than half a hundredth, or a pull back to within a hair of
 * where things began, is then no move and makes no copy, and nothing has to
 * compare two sums of floating-point numbers to find that out.
 *
 * @param positions the x and y of each object before the drag
 */
export function limitMove(
  positions: ReadonlyArray<readonly [number, number]>,
  delta: readonly [number, number],
  pageSize: readonly [number, number],
): [dx: number, dy: number] {
  const limit = (wanted: number, axis: 0 | 1): number => {
    const least = Math.max(...positions.map((position) => -position[axis]));
    const most = Math.min(...positions.map((position) => pageSize[axis] - KEEP_ON_PAGE - position[axis]));
    // An object already past an edge is not dragged further out, and can come back.
    return Math.min(Math.max(wanted, Math.min(least, 0)), Math.max(most, 0));
  };
  return positions.length === 0 ? [saved(delta[0]), saved(delta[1])] : [saved(limit(delta[0], 0)), saved(limit(delta[1], 1))];
}
