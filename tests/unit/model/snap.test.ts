import { describe, expect, it } from 'vitest';
import type { LessonObject, Page } from '../../../src/format';
import { SNAP_DISTANCE, alignDragged, linedUpWith } from '../../../src/model';
import type { Bounds } from '../../../src/model';
import { measureText } from '../../helpers/editing';

/**
 * Where a drag is pulled to so that what is dragged lines up with what stays, and the lines that
 * show it. No screen: boxes in, a move and lines out.
 */

const PAGE: [number, number] = [1000, 800];
const box = (left: number, top: number, width: number, height: number): Bounds => ({ left, top, width, height });
/** A box picked up at 100, 100: 80 wide and 40 tall. */
const held = box(100, 100, 80, 40);
/** Far from every stop of the page, so that only what a test puts there pulls. */
const nowhere = (dx: number, dy: number): [number, number] => [dx, dy];
/** The held box dragged with these staying where they are. It is kept on the page by its own corner, as a shape is. */
const dragged = (still: Bounds[], leavesCopies = false) => ({ box: held, footings: [[held.left, held.top]] as Array<[number, number]>, still, leavesCopies });

describe('lining a drag up', () => {
  it('leaves a drag alone when nothing is near', () => {
    const still = [box(300, 500, 50, 50)];
    expect(alignDragged(dragged(still), PAGE, nowhere(37, 123), 1)).toEqual({ by: [37, 123], lines: [] });
  });

  it('pulls an edge onto the edge of something that stays, and draws a line through both', () => {
    // Its left edge would be at 303, three from the other's left edge at 300.
    const still = [box(300, 500, 50, 50)];
    const { by, lines } = alignDragged(dragged(still), PAGE, nowhere(203, 123), 1);
    expect(by).toEqual([200, 123]);
    // Down the page at 300, from the top of the dragged box to the bottom of the other.
    expect(lines).toEqual([{ runs: 'vertical', at: 300, from: 223, to: 550 }]);
  });

  it('pulls each of an edge, the middle and the other edge onto each of the same three', () => {
    const still = [box(300, 500, 50, 50)];
    // Left, middle and right of the dragged box are at 100, 140 and 180. The other's are at 300, 325 and 350.
    for (const mine of [100, 140, 180]) {
      for (const theirs of [300, 325, 350]) {
        const { by, lines } = alignDragged(dragged(still), PAGE, nowhere(theirs - mine + 2, 123), 1);
        expect(by, `${mine} to ${theirs}`).toEqual([theirs - mine, 123]);
        expect(lines.map((line) => line.at)).toContain(theirs);
      }
    }
  });

  it('pulls down the page as it does across, and both at once', () => {
    const still = [box(300, 500, 50, 50)];
    // Its bottom would be at 498, two above the other's top, and its left edge at 303.
    const { by, lines } = alignDragged(dragged(still), PAGE, nowhere(203, 358), 1);
    expect(by).toEqual([200, 360]);
    expect(lines).toEqual([
      { runs: 'vertical', at: 300, from: 460, to: 550 },
      { runs: 'horizontal', at: 500, from: 300, to: 380 },
    ]);
  });

  it('pulls to the edges and the middle of the page, with a line the whole way across or down it', () => {
    // Its middle would be two short of the middle of the page across, and its top one below the top edge.
    const { by, lines } = alignDragged(dragged([]), PAGE, nowhere(358, -99), 1);
    expect(by).toEqual([360, -100]);
    expect(lines).toEqual([
      { runs: 'vertical', at: 500, from: 0, to: 800 },
      { runs: 'horizontal', at: 0, from: 0, to: 1000 },
    ]);
  });

  it('takes the nearest when two would pull', () => {
    const still = [box(300, 500, 50, 50), box(304, 600, 50, 50)];
    // Its left edge would be at 303: one from 304, three from 300.
    expect(alignDragged(dragged(still), PAGE, nowhere(203, 123), 1).by).toEqual([204, 123]);
  });

  it('draws one line where several things line up at the same place, long enough for all of them', () => {
    const still = [box(300, 500, 50, 50), box(300, 700, 20, 20)];
    const { lines } = alignDragged(dragged(still), PAGE, nowhere(201, 123), 1);
    expect(lines).toEqual([{ runs: 'vertical', at: 300, from: 223, to: 720 }]);
  });

  it('draws a line for every way it lines up once pulled, not only the one that pulled it', () => {
    // As wide as the dragged box: pulled by its left edge, its middle and right edge line up too.
    const still = [box(300, 500, 80, 50)];
    const { lines } = alignDragged(dragged(still), PAGE, nowhere(201, 123), 1);
    expect(lines.map((line) => line.at)).toEqual([300, 340, 380]);
  });

  it('pulls from as far as the snap distance and no further', () => {
    // Wide, so that only its left edge is anywhere near.
    const still = [box(300, 500, 400, 50)];
    expect(alignDragged(dragged(still), PAGE, nowhere(200 + SNAP_DISTANCE, 123), 1).by[0]).toBe(200);
    expect(alignDragged(dragged(still), PAGE, nowhere(200 - SNAP_DISTANCE, 123), 1).by[0]).toBe(200);
    expect(alignDragged(dragged(still), PAGE, nowhere(200 + SNAP_DISTANCE + 0.5, 123), 1).by[0]).toBe(200 + SNAP_DISTANCE + 0.5);
  });

  it('pulls from as far on screen however big the page is drawn', () => {
    const still = [box(300, 500, 400, 50)];
    // Drawn at twice the size, the same distance on screen is half as many points.
    expect(alignDragged(dragged(still), PAGE, nowhere(200 + SNAP_DISTANCE / 2, 123), 2).by[0]).toBe(200);
    expect(alignDragged(dragged(still), PAGE, nowhere(200 + SNAP_DISTANCE / 2 + 0.5, 123), 2).by[0]).not.toBe(200);
    // Drawn at half the size, twice as many.
    expect(alignDragged(dragged(still), PAGE, nowhere(200 + SNAP_DISTANCE * 2, 123), 0.5).by[0]).toBe(200);
  });

  it('shows a line for what lines up exactly with no pull at all', () => {
    const still = [box(300, 500, 50, 50)];
    const { by, lines } = alignDragged(dragged(still), PAGE, nowhere(200, 123), 1);
    expect(by).toEqual([200, 123]);
    expect(lines).toHaveLength(1);
  });

  it('keeps a pull one way when the pull the other way would take the box further off the page than a drag may', () => {
    // A drag may take its corner as far as 990 across. Its left edge would be at 988, five from an edge at 993,
    // which is past that. Down, its top would be two from the top of the same thing.
    const still = [box(993, 500, 50, 50)];
    const { by, lines } = alignDragged(dragged(still), PAGE, nowhere(888, 398), 1);
    expect(by).toEqual([888, 400]);
    expect(lines).toEqual([{ runs: 'horizontal', at: 500, from: 988, to: 1068 }]);
  });

  it('cuts a drag short at the edge of the page before it pulls, as a drag with no pull is cut short', () => {
    // Wanted far off the left of the page: its corner stops at the edge, where it lines up with the page.
    const { by, lines } = alignDragged(dragged([]), PAGE, nowhere(-400, 123), 1);
    expect(by).toEqual([-100, 123]);
    expect(lines).toEqual([{ runs: 'vertical', at: 0, from: 0, to: 800 }]);
  });

  it('never pulls a copy back exactly onto what it is a copy of, but lets it line up with it one way', () => {
    // The copy would be three across and two down from its original, which stays and is lined up with.
    const copy = alignDragged(dragged([held], true), PAGE, nowhere(3, 2), 1);
    // The way the drag went further is left as it was, and the other way is pulled.
    expect(copy.by).toEqual([3, 0]);
    expect(copy.lines.map((line) => line.runs)).toEqual(['horizontal', 'horizontal', 'horizontal']);
    expect(alignDragged(dragged([held], true), PAGE, nowhere(-1, 4), 1).by).toEqual([0, 4]);
    // By amounts that are no whole numbers, which a sum would bring back to a hair from nothing and not to nothing.
    expect(alignDragged(dragged([held], true), PAGE, nowhere(3.3, 2.1), 1).by).toEqual([3.3, 0]);
    expect(alignDragged(dragged([box(100, 500, 80, 40), box(300, 100, 80, 40)]), PAGE, nowhere(3.3, 2.1), 1).by).toEqual([0, 0]);
    // As far each way: across is the one left as it was.
    expect(alignDragged(dragged([held], true), PAGE, nowhere(2, -2), 1).by).toEqual([2, 0]);
    // A drag of no distance is no copy, and stays so.
    expect(alignDragged(dragged([held], true), PAGE, nowhere(0, 0), 1).by).toEqual([0, 0]);
    // Something moved may be pulled back to where it began: that is only no move.
    expect(alignDragged(dragged([box(100, 500, 80, 40), box(300, 100, 80, 40)]), PAGE, nowhere(3, 2), 1).by).toEqual([0, 0]);
  });
});

describe('what a drag is lined up with', () => {
  const shape = (id: string, x: number, y: number): LessonObject => ({ id, type: 'shape', layer: 'middle', z: 0, shape: 'rect', x, y, width: 50, height: 20, fill: null, stroke: '#000000', strokeWidth: 1 });
  const ink = (id: string, layer: 'upper' | 'class'): LessonObject => ({ id, type: 'ink', layer, z: 0, color: '#000000', width: 2, points: [[400, 400, 0.5], [450, 430, 0.5]] });
  const objects = [shape('o1', 10, 10), shape('o2', 200, 10), ink('o3', 'upper'), ink('k1', 'class'), shape('o4', 10, 300)];
  const page: Page = { id: 'p1', size: PAGE, background: null, objects };

  it('is every object that stays where it is, by the rectangle it covers', () => {
    expect(linedUpWith(page, [objects[0]!], measureText)).toEqual([box(200, 10, 50, 20), box(10, 300, 50, 20)]);
  });

  it('is never ink, of either kind: a page of handwriting would pull a drag every way at once', () => {
    expect(linedUpWith(page, [], measureText)).toEqual([box(10, 10, 50, 20), box(200, 10, 50, 20), box(10, 300, 50, 20)]);
  });

  it('still holds everything else when it is ink that is dragged', () => {
    expect(linedUpWith(page, [objects[2]!], measureText)).toHaveLength(3);
  });
});
