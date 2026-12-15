import type { Axis } from './arrange';
import type { Bounds } from './geometry';

/**
 * How near a dragged thing must come to lining up before it is pulled the rest of the way, in
 * screen pixels. On screen and not on the page, so that it is as far for the hand however big the
 * page is drawn. Near enough to be found without hunting, and small enough that a place just beside
 * a line can still be reached, though the key that stops the pull is there for that too.
 */
export const SNAP_DISTANCE = 6;

/** Two places closer than this are the same place, in points: half of the hundredth a place is saved to. */
const SAME_PLACE = 0.005;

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
 * How much further to move along one direction so that one of the moving box's three places
 * meets one of the places of something that stays: the least that does, or nothing if none is
 * within reach.
 */
function pull(moving: Run, still: readonly Run[], within: number): number {
  let least: number | null = null;
  for (const stop of stopsOf(moving)) {
    for (const place of still.flatMap(stopsOf)) {
      const apart = place - stop;
      if (Math.abs(apart) <= within && (least === null || Math.abs(apart) < Math.abs(least))) least = apart;
    }
  }
  return least ?? 0;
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
 * @param moving the box being dragged, where it was when it was picked up
 * @param still the boxes of what stays where it is, which never includes anything being dragged
 * @param wanted how far the drag would move the box with no pull
 * @param scale how many screen pixels a point is drawn as, so that the reach is the same on screen
 */
export function alignDragged(
  moving: Bounds,
  still: readonly Bounds[],
  pageSize: readonly [number, number],
  wanted: readonly [dx: number, dy: number],
  scale: number,
): Aligned {
  const within = SNAP_DISTANCE / scale;
  const page: Bounds = { left: 0, top: 0, width: pageSize[0], height: pageSize[1] };
  const all = [...still, page];
  const across = (box: Bounds): Run => [box.left, box.width];
  const down = (box: Bounds): Run => [box.top, box.height];

  const dx = wanted[0] + pull([moving.left + wanted[0], moving.width], all.map(across), within);
  const dy = wanted[1] + pull([moving.top + wanted[1], moving.height], all.map(down), within);
  const moved: Bounds = { ...moving, left: moving.left + dx, top: moving.top + dy };

  /** The lines that run one way: `along` is the direction they are placed in, `length` the one they run in. */
  const linesFor = (runs: Axis, along: (box: Bounds) => Run, length: (box: Bounds) => Run): AlignmentLine[] => {
    const lines: AlignmentLine[] = [];
    const mine = stopsOf(along(moved));
    for (const other of all) {
      for (const at of stopsOf(along(other))) {
        if (!mine.some((stop) => Math.abs(stop - at) < SAME_PLACE)) continue;
        const ends = [moved, other].map(length);
        const from = Math.min(...ends.map(([start]) => start));
        const to = Math.max(...ends.map(([start, extent]) => start + extent));
        const same = lines.find((line) => Math.abs(line.at - at) < SAME_PLACE);
        if (same) [same.from, same.to] = [Math.min(same.from, from), Math.max(same.to, to)];
        else lines.push({ runs, at, from, to });
      }
    }
    return lines.sort((one, other) => one.at - other.at);
  };

  return { by: [dx, dy], lines: [...linesFor('vertical', across, down), ...linesFor('horizontal', down, across)] };
}
