import { isInkObject } from '../format';
import type { LessonObject, Page } from '../format';
import { limitMove, measure } from './arrange';
import type { Axis } from './arrange';
import type { Bounds, TextMeasurer } from './geometry';

/**
 * How near a dragged thing must come to lining up before it is pulled the rest of the way, in
 * screen pixels. On screen and not on the page, so that it is as far for the hand however big the
 * page is drawn. Near enough to be found without hunting, and small enough that a place just beside
 * a line can still be reached, though the key that stops the pull is there for that too.
 */
export const SNAP_DISTANCE = 6;

/**
 * Two places no further apart than this are the same place, in points: half of the hundredth a
 * place is saved to, and a hair for the sums. A move is put on the hundredths, so what it lines up
 * can be left half a hundredth from what it is lined up with, and is lined up all the same.
 *
 * That reaches both ways. One place of the moving box, its middle say, can so be within reach of
 * two places of things that stay which are a hundredth apart, and a line is then shown for each.
 * Drawn a hair wide and a hundredth of a point apart, the two look like one, and both are true.
 */
const SAME_PLACE = 0.005 + 1e-9;

/** A line that shows what a dragged thing is lined up with. In points, on the page. */
export interface AlignmentLine {
  /** The way it runs: `vertical` is a line down the page, `horizontal` one across it. */
  runs: Axis;
  /** How far across the page a line down it is, or how far down the page a line across it is. */
  at: number;
  /** Where it starts and ends, along the way it runs: far enough to reach everything that is lined up on it. */
  from: number;
  to: number;
}

/** A drag pulled to where it lines up, and the lines that show what it lines up with there. */
export interface Aligned {
  by: [dx: number, dy: number];
  lines: AlignmentLine[];
}

/** One direction of a box: where it starts and how far it runs. */
type Run = readonly [start: number, extent: number];

/** The three places a box is lined up by, along one direction: one edge, the middle and the other edge. */
const stopsOf = ([start, extent]: Run): number[] => [start, start + extent / 2, start + extent];

/**
 * How far to move along one direction so that one of the moving box's three places meets one of
 * the places of something that stays: the move nearest to the one wanted, or the one wanted if none
 * is within reach of it. It is worked out from where the box began, as the place to meet less the
 * place that meets it. That is not yet the move that is made: it can be a hair from a whole
 * hundredth, and a pull back to where the box began a hair from no distance, the more so for a box
 * round several objects, whose far edge is a sum. `limitMove` puts it on the hundredths, and says
 * whether it is any distance at all.
 *
 * @param began the box where it was picked up, along this direction
 */
function pulled(began: Run, wanted: number, still: readonly Run[], within: number): number {
  let best = wanted;
  let least = Infinity;
  for (const stop of stopsOf(began)) {
    for (const place of still.flatMap(stopsOf)) {
      const apart = Math.abs(place - stop - wanted);
      if (apart <= within && apart < least) [best, least] = [place - stop, apart];
    }
  }
  return best;
}

/** What is being dragged, and what it may be lined up with. */
export interface Dragged {
  /** The rectangle everything dragged covers together, as it is drawn, where it was when it was picked up. */
  box: Bounds;
  /** The point of each object dragged that a drag keeps on the page, where it was then: see `limitMove`. */
  footings: ReadonlyArray<readonly [x: number, y: number]>;
  /** The rectangles of what stays where it is and is lined up with: see `linedUpWith`. */
  still: readonly Bounds[];
  /** True for a drag that leaves copies, which must end somewhere other than on what they are copies of. */
  leavesCopies: boolean;
}

/**
 * The rectangles of what a drag is lined up with: every object on the page that stays where it is,
 * but ink. A stroke of ink is a scribble or a word of handwriting, and a page can hold hundreds:
 * each would offer three places to line up with across and three down, and a drag would be pulled
 * every way at once. A stroke that is dragged is still lined up with everything else.
 *
 * @param moving the objects the drag moves. For a drag that leaves copies that is none: what is copied stays
 */
export function linedUpWith(page: Page, moving: readonly LessonObject[], measureText: TextMeasurer): Bounds[] {
  const moved = new Set(moving);
  const staying = page.objects.filter((object) => !moved.has(object) && !isInkObject(object));
  return measure(staying, page, measureText).map((each) => each.bounds);
}

/**
 * Where a drag ends up when what is dragged is pulled into line with what stays where it is, and
 * the lines that show it.
 *
 * What is dragged is one box, however many objects are in it and however any is turned: the
 * rectangle they cover together, as they are drawn. It is lined up by its edges and its middle,
 * across the page and down it, each by itself, with the edges and the middle of each thing that
 * stays and of the page. The nearest within reach wins. A line is drawn for every way the box
 * lines up where it ends, whether that pulled it or not, and one line serves for everything on it.
 *
 * The drag is first cut short as any drag is, so that ten points of each object stay on the page.
 * A pull that would take one further than that is not made, and that is decided for each direction
 * by itself: a box held at the page's edge across is still lined up down the page.
 *
 * The move that comes of it is `limitMove`'s, on the hundredths, as every drag's is. A copy is
 * not pulled back onto what it is a copy of, where it could not be seen and would not be made:
 * when the pull would leave no distance at all, the way the drag went further is left as it was,
 * and the copy may still line up with its original the other way. If the drag itself went no
 * distance, it stays none, and no copy is made.
 *
 * @param wanted how far the pointer has gone, which is how far the box would move with no pull and no page edge
 * @param scale how many screen pixels a point is drawn as, so that the reach is the same on screen
 */
export function alignDragged(
  { box: moving, footings, still, leavesCopies }: Dragged,
  pageSize: readonly [number, number],
  wanted: readonly [dx: number, dy: number],
  scale: number,
): Aligned {
  const within = SNAP_DISTANCE / scale;
  const page: Bounds = { left: 0, top: 0, width: pageSize[0], height: pageSize[1] };
  const all = [...still, page];
  const across = (box: Bounds): Run => [box.left, box.width];
  const down = (box: Bounds): Run => [box.top, box.height];

  const cut = limitMove(footings, wanted, pageSize);
  const lined: [number, number] = [pulled(across(moving), cut[0], all.map(across), within), pulled(down(moving), cut[1], all.map(down), within)];
  const allowed = limitMove(footings, lined, pageSize);
  // A pull is made where the page's edge does not cut it short: where the move that would be saved is the pull itself, on the hundredths.
  const made = (way: 0 | 1): number => (Math.abs(allowed[way] - lined[way]) <= SAME_PLACE ? allowed[way] : cut[way]);
  let [dx, dy] = [made(0), made(1)];
  // Both are moves that came from `limitMove`, the pulled one or the cut one, so nought is exactly no distance: the very case in which `dragCopies` would make no copy.
  if (leavesCopies && dx === 0 && dy === 0) {
    if (Math.abs(cut[0]) >= Math.abs(cut[1])) dx = cut[0];
    else dy = cut[1];
  }
  const moved: Bounds = { ...moving, left: moving.left + dx, top: moving.top + dy };

  /** The lines that run one way: `along` is the direction they are placed in, `length` the one they run in. */
  const linesFor = (runs: Axis, along: (box: Bounds) => Run, length: (box: Bounds) => Run): AlignmentLine[] => {
    const lines: AlignmentLine[] = [];
    const mine = stopsOf(along(moved));
    for (const other of all) {
      for (const at of stopsOf(along(other))) {
        if (!mine.some((stop) => Math.abs(stop - at) <= SAME_PLACE)) continue;
        const ends = [moved, other].map(length);
        const from = Math.min(...ends.map(([start]) => start));
        const to = Math.max(...ends.map(([start, extent]) => start + extent));
        const same = lines.find((line) => Math.abs(line.at - at) <= SAME_PLACE);
        if (same) [same.from, same.to] = [Math.min(same.from, from), Math.max(same.to, to)];
        else lines.push({ runs, at, from, to });
      }
    }
    return lines.sort((one, other) => one.at - other.at);
  };

  return { by: [dx, dy], lines: [...linesFor('vertical', across, down), ...linesFor('horizontal', down, across)] };
}
