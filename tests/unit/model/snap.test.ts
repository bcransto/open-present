import { describe, expect, it } from 'vitest';
import type { LessonObject, Page } from '../../../src/format';
import { SNAP_DISTANCE, alignDragged, boundsOfAll, edit, linedUpWith } from '../../../src/model';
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
/** The held box dragged with these staying where they are. It is kept within reach of the page by the rectangle it covers, which is itself. */
const dragged = (still: Bounds[], leavesCopies = false) => ({ box: held, covers: [held], still, leavesCopies });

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
    // A drag may take its left edge as far as 2000 across, a page's width clear of the page. It would be at 1998,
    // five from an edge at 2003, which is past that. Down, its top would be two from the top of the same thing.
    const still = [box(2003, 500, 50, 50)];
    const { by, lines } = alignDragged(dragged(still), PAGE, nowhere(1898, 398), 1);
    expect(by).toEqual([1898, 400]);
    expect(lines).toEqual([{ runs: 'horizontal', at: 500, from: 1998, to: 2078 }]);
  });

  it('cuts a drag short where it is a page clear of the page before it pulls, as a drag with no pull is cut short', () => {
    // Wanted far off the left of the page: it stops with its right edge a page's width from the page's left.
    const { by, lines } = alignDragged(dragged([]), PAGE, nowhere(-5000, 123), 1);
    expect(by).toEqual([-1180, 123]);
    expect(lines).toEqual([]);
    // And is pulled to something there only as far as that: its right edge would be at -1003, three past the limit.
    expect(alignDragged(dragged([box(-1100, 500, 97, 50)]), PAGE, nowhere(-1178, 123), 1).by).toEqual([-1178, 123]);
  });

  it('lines up with the page from off it, and with what else is off it', () => {
    // Its right edge would be three short of the page's left edge, and its top two below the top of a box out in the grey.
    const { by, lines } = alignDragged(dragged([box(-300, 225, 60, 60)]), PAGE, nowhere(-183, 127), 1);
    expect(by).toEqual([-180, 125]);
    expect(lines).toEqual([
      { runs: 'vertical', at: 0, from: 0, to: 800 },
      { runs: 'horizontal', at: 225, from: -300, to: 0 },
    ]);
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

/**
 * Two rectangles whose box, taken together, has a far edge one step of a floating-point number from
 * the far edge of the rectangle that makes it. A pull back to where they began then comes out a
 * hair from no distance, and not no distance, unless a move is decided by what is saved of it.
 */
describe('several objects dragged together, pulled back to where they began', () => {
  const rect = (id: string, x: number, y: number, width: number, height: number): LessonObject => ({ id, type: 'shape', layer: 'middle', z: 0, shape: 'rect', x, y, width, height, fill: null, stroke: '#000000', strokeWidth: 1 });
  const o1 = rect('o1', 446.45, 264.73, 106.21, 187.57);
  const o2 = rect('o2', 215.59, 156.53, 71.44, 46.43);
  const o3 = rect('o3', 700, 264.73, 30, 187.57);
  const page: Page = { id: 'p1', size: [1000, 800], background: null, objects: [o1, o2, o3] };
  const bounds = (object: LessonObject): Bounds => {
    const { x, y, width, height } = object as LessonObject & { x: number; y: number; width: number; height: number };
    return box(x, y, width, height);
  };
  const both = {
    box: boundsOfAll([o1, o2].map((object) => ({ id: object.id, bounds: bounds(object) }))),
    covers: [o1, o2].map(bounds),
  };
  const newId = (() => {
    let next = 10;
    return () => `o${next++}`;
  })();

  it('are not left as copies exactly on what they are copies of', () => {
    const { by } = alignDragged({ ...both, still: [o1, o2, o3].map(bounds), leavesCopies: true }, page.size, [0.7, 5.4], 1);
    // Pulled back across, and left as far down as they were dragged.
    expect(by).toEqual([0, 5.4]);
    const made = edit.dragCopies(page, ['o1', 'o2'], by[0], by[1], newId, measureText);
    expect(made).not.toBeNull();
  });

  it('make no copies when the drag comes to less than is saved, by whatever road', () => {
    expect(edit.dragCopies(page, ['o1', 'o2'], 0, 5.684e-14, newId, measureText)).toBeNull();
    expect(edit.dragCopies(page, ['o1', 'o2'], 0.004, -0.004, newId, measureText)).toBeNull();
  });

  it('are not moved at all, and leave no step to undo, when a move is pulled back to where it began', () => {
    const { by } = alignDragged({ ...both, still: [bounds(o3)], leavesCopies: false }, page.size, [0, 3], 1);
    expect(by).toEqual([0, 0]);
    expect(edit.moveObjects(page, ['o1', 'o2'], by[0], by[1], measureText)).toBeNull();
    expect(edit.moveObjects(page, ['o1', 'o2'], 0, 5.684e-14, measureText)).toBeNull();
  });

  it('never end as copies on their originals, whatever two rectangles they are and however little they are dragged', () => {
    // The same numbers every run: a small generator of its own, not the clock's.
    let seed = 20261215;
    const next = (): number => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const hundredths = (from: number, to: number): number => Math.round((from + next() * (to - from)) * 100) / 100;
    for (let round = 0; round < 4000; round++) {
      const pair = ['a', 'b'].map((id) => rect(id, hundredths(50, 700), hundredths(50, 500), hundredths(20, 200), hundredths(20, 200)));
      const on: Page = { id: 'p1', size: [1000, 800], background: null, objects: pair };
      const wanted: [number, number] = [hundredths(-6, 6) / 1.3, hundredths(-6, 6) / 1.3];
      const dragged = {
        box: boundsOfAll(pair.map((object) => ({ id: object.id, bounds: bounds(object) }))),
        covers: pair.map(bounds),
        still: pair.map(bounds),
        leavesCopies: true,
      };
      const { by } = alignDragged(dragged, on.size, wanted, 1);
      const what = `${JSON.stringify(pair.map(bounds))} by ${wanted}`;
      expect(by.map((each) => Math.round(each * 100) / 100 + 0), what).toEqual(by);
      const dragWentSomewhere = Math.round(wanted[0] * 100) !== 0 || Math.round(wanted[1] * 100) !== 0;
      expect(by[0] !== 0 || by[1] !== 0, what).toBe(dragWentSomewhere);
      const made = edit.dragCopies(on, ['a', 'b'], by[0], by[1], newId, measureText);
      expect(made !== null, what).toBe(dragWentSomewhere);
    }
  });

  it('end on whole hundredths wherever they are pulled to', () => {
    for (const wanted of [[0.7, 5.4], [0, 3], [251.3, 2.9], [-213.1, -155.7]] as Array<[number, number]>) {
      const { by } = alignDragged({ ...both, still: [bounds(o3)], leavesCopies: false }, page.size, wanted, 1);
      expect(by.map((each) => Math.round(each * 100) / 100 + 0), String(wanted)).toEqual(by);
    }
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
