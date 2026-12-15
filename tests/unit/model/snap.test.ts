import { describe, expect, it } from 'vitest';
import { SNAP_DISTANCE, alignDragged } from '../../../src/model';
import type { Bounds } from '../../../src/model';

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

describe('lining a drag up', () => {
  it('leaves a drag alone when nothing is near', () => {
    const still = [box(300, 500, 50, 50)];
    expect(alignDragged(held, still, PAGE, nowhere(37, 123), 1)).toEqual({ by: [37, 123], lines: [] });
  });

  it('pulls an edge onto the edge of something that stays, and draws a line through both', () => {
    // Its left edge would be at 303, three from the other's left edge at 300.
    const still = [box(300, 500, 50, 50)];
    const { by, lines } = alignDragged(held, still, PAGE, nowhere(203, 123), 1);
    expect(by).toEqual([200, 123]);
    // Down the page at 300, from the top of the dragged box to the bottom of the other.
    expect(lines).toEqual([{ runs: 'vertical', at: 300, from: 223, to: 550 }]);
  });

  it('pulls each of an edge, the middle and the other edge onto each of the same three', () => {
    const still = [box(300, 500, 50, 50)];
    // Left, middle and right of the dragged box are at 100, 140 and 180. The other's are at 300, 325 and 350.
    for (const mine of [100, 140, 180]) {
      for (const theirs of [300, 325, 350]) {
        const { by, lines } = alignDragged(held, still, PAGE, nowhere(theirs - mine + 2, 123), 1);
        expect(by, `${mine} to ${theirs}`).toEqual([theirs - mine, 123]);
        expect(lines.map((line) => line.at)).toContain(theirs);
      }
    }
  });

  it('pulls down the page as it does across, and both at once', () => {
    const still = [box(300, 500, 50, 50)];
    // Its bottom would be at 498, two above the other's top, and its left edge at 303.
    const { by, lines } = alignDragged(held, still, PAGE, nowhere(203, 358), 1);
    expect(by).toEqual([200, 360]);
    expect(lines).toEqual([
      { runs: 'vertical', at: 300, from: 460, to: 550 },
      { runs: 'horizontal', at: 500, from: 300, to: 380 },
    ]);
  });

  it('pulls to the edges and the middle of the page, with a line the whole way across or down it', () => {
    // Its middle would be two short of the middle of the page across, and its top one below the top edge.
    const { by, lines } = alignDragged(held, [], PAGE, nowhere(358, -99), 1);
    expect(by).toEqual([360, -100]);
    expect(lines).toEqual([
      { runs: 'vertical', at: 500, from: 0, to: 800 },
      { runs: 'horizontal', at: 0, from: 0, to: 1000 },
    ]);
  });

  it('takes the nearest when two would pull', () => {
    const still = [box(300, 500, 50, 50), box(304, 600, 50, 50)];
    // Its left edge would be at 303: one from 304, three from 300.
    expect(alignDragged(held, still, PAGE, nowhere(203, 123), 1).by).toEqual([204, 123]);
  });

  it('draws one line where several things line up at the same place, long enough for all of them', () => {
    const still = [box(300, 500, 50, 50), box(300, 700, 20, 20)];
    const { lines } = alignDragged(held, still, PAGE, nowhere(201, 123), 1);
    expect(lines).toEqual([{ runs: 'vertical', at: 300, from: 223, to: 720 }]);
  });

  it('draws a line for every way it lines up once pulled, not only the one that pulled it', () => {
    // As wide as the dragged box: pulled by its left edge, its middle and right edge line up too.
    const still = [box(300, 500, 80, 50)];
    const { lines } = alignDragged(held, still, PAGE, nowhere(201, 123), 1);
    expect(lines.map((line) => line.at)).toEqual([300, 340, 380]);
  });

  it('pulls from as far as the snap distance and no further', () => {
    // Wide, so that only its left edge is anywhere near.
    const still = [box(300, 500, 400, 50)];
    expect(alignDragged(held, still, PAGE, nowhere(200 + SNAP_DISTANCE, 123), 1).by[0]).toBe(200);
    expect(alignDragged(held, still, PAGE, nowhere(200 - SNAP_DISTANCE, 123), 1).by[0]).toBe(200);
    expect(alignDragged(held, still, PAGE, nowhere(200 + SNAP_DISTANCE + 0.5, 123), 1).by[0]).toBe(200 + SNAP_DISTANCE + 0.5);
  });

  it('pulls from as far on screen however big the page is drawn', () => {
    const still = [box(300, 500, 400, 50)];
    // Drawn at twice the size, the same distance on screen is half as many points.
    expect(alignDragged(held, still, PAGE, nowhere(200 + SNAP_DISTANCE / 2, 123), 2).by[0]).toBe(200);
    expect(alignDragged(held, still, PAGE, nowhere(200 + SNAP_DISTANCE / 2 + 0.5, 123), 2).by[0]).not.toBe(200);
    // Drawn at half the size, twice as many.
    expect(alignDragged(held, still, PAGE, nowhere(200 + SNAP_DISTANCE * 2, 123), 0.5).by[0]).toBe(200);
  });

  it('shows a line for what lines up exactly with no pull at all', () => {
    const still = [box(300, 500, 50, 50)];
    const { by, lines } = alignDragged(held, still, PAGE, nowhere(200, 123), 1);
    expect(by).toEqual([200, 123]);
    expect(lines).toHaveLength(1);
  });
});
