import { describe, expect, it } from 'vitest';
import type { LessonObject } from '../../../src/format';
import {
  alignMoves,
  centreMoves,
  boundsOfAll,
  distributeMoves,
  backWithinReach,
  limitMove,
  limitMoveInClass,
  reachOf,
  roomToDraw,
  wholeOnPage,
  objectKind,
  objectName,
  restack,
  shiftInStack,
  stackOf,
} from '../../../src/model';
import type { Measured, StackPatch } from '../../../src/model';
import { sampleLesson } from '../../helpers/sample';

const box = (id: string, left: number, top: number, width: number, height: number): Measured => ({
  id,
  bounds: { left, top, width, height },
});

/** Three boxes of different sizes, scattered. Together they cover 10..210 across and 20..160 down. */
const scattered = [box('a', 10, 20, 40, 30), box('b', 100, 60, 20, 100), box('c', 150, 40, 60, 10)];

/** Applies moves to boxes, to see where they end up. */
function moved(items: readonly Measured[], moves: ReturnType<typeof alignMoves>): Measured[] {
  return items.map((item) => {
    const move = moves.find((candidate) => candidate.id === item.id);
    return move
      ? box(item.id, item.bounds.left + move.dx, item.bounds.top + move.dy, item.bounds.width, item.bounds.height)
      : item;
  });
}

describe('boundsOfAll', () => {
  it('is the smallest box that holds them all', () => {
    expect(boundsOfAll(scattered)).toEqual({ left: 10, top: 20, width: 200, height: 140 });
  });
});

describe('alignMoves', () => {
  it('lines up left edges on the leftmost one', () => {
    const after = moved(scattered, alignMoves(scattered, 'left'));
    expect(after.map((item) => item.bounds.left)).toEqual([10, 10, 10]);
    expect(after.map((item) => item.bounds.top)).toEqual([20, 60, 40]);
  });

  it('lines up right edges on the rightmost one', () => {
    const after = moved(scattered, alignMoves(scattered, 'right'));
    expect(after.map((item) => item.bounds.left + item.bounds.width)).toEqual([210, 210, 210]);
  });

  it('lines up centres on the middle of the space they cover', () => {
    const across = moved(scattered, alignMoves(scattered, 'center'));
    expect(across.map((item) => item.bounds.left + item.bounds.width / 2)).toEqual([110, 110, 110]);
    const down = moved(scattered, alignMoves(scattered, 'middle'));
    expect(down.map((item) => item.bounds.top + item.bounds.height / 2)).toEqual([90, 90, 90]);
  });

  it('lines up top and bottom edges', () => {
    const top = moved(scattered, alignMoves(scattered, 'top'));
    expect(top.map((item) => item.bounds.top)).toEqual([20, 20, 20]);
    const bottom = moved(scattered, alignMoves(scattered, 'bottom'));
    expect(bottom.map((item) => item.bounds.top + item.bounds.height)).toEqual([160, 160, 160]);
  });

  it('keeps the group where it is', () => {
    for (const how of ['left', 'center', 'right', 'top', 'middle', 'bottom'] as const) {
      const after = boundsOfAll(moved(scattered, alignMoves(scattered, how)));
      const before = boundsOfAll(scattered);
      if (how === 'left' || how === 'center' || how === 'right') {
        expect([after.top, after.height], how).toEqual([before.top, before.height]);
      } else {
        expect([after.left, after.width], how).toEqual([before.left, before.width]);
      }
    }
  });

  it('leaves out objects that are already in place', () => {
    expect(alignMoves(scattered, 'left').map((move) => move.id)).toEqual(['b', 'c']);
    expect(alignMoves([box('a', 5, 0, 10, 10), box('b', 5, 50, 30, 10)], 'left')).toEqual([]);
  });

  it('treats a hair’s breadth as already in place, since bounds are measured from the screen', () => {
    const nearly = [box('a', 5, 0, 10, 10), box('b', 5.004, 50, 30, 10)];
    expect(alignMoves(nearly, 'left')).toEqual([]);
    const evenly = [box('a', 0, 0, 20, 10), box('b', 60.003, 0, 20, 10), box('c', 120, 0, 20, 10)];
    expect(distributeMoves(evenly, 'horizontal')).toEqual([]);
  });

  it('needs two or more objects', () => {
    expect(alignMoves([scattered[0]!], 'left')).toEqual([]);
    expect(alignMoves([], 'left')).toEqual([]);
  });
});

describe('centreMoves', () => {
  /** Together the scattered boxes cover 10 to 210 across and 20 to 160 down, so their middle is at 110, 90. */
  const page: [number, number] = [600, 800];

  it('moves them all by one amount across, so that the middle of what they cover is the middle of the page', () => {
    const moves = centreMoves(scattered, page, 'horizontal');
    expect(moves).toEqual(scattered.map(({ id }) => ({ id, dx: 190, dy: 0 })));
    const after = boundsOfAll(moved(scattered, moves));
    expect(after.left + after.width / 2).toBe(300);
    expect(after.top).toBe(20);
  });

  it('moves them all by one amount down, and not across', () => {
    expect(centreMoves(scattered, page, 'vertical')).toEqual(scattered.map(({ id }) => ({ id, dx: 0, dy: 310 })));
  });

  it('centres one by itself', () => {
    expect(centreMoves([scattered[1]!], page, 'horizontal')).toEqual([{ id: 'b', dx: 190, dy: 0 }]);
  });

  it('puts the amount on the hundredths, so that what is on them stays as far apart', () => {
    // The middle of what they cover is at 55.125, which is 244.875 from the middle of the page.
    const items = [box('a', 10.25, 0, 40, 10), box('b', 60, 0, 40, 10)];
    expect(centreMoves(items, page, 'horizontal')).toEqual([
      { id: 'a', dx: 244.88, dy: 0 },
      { id: 'b', dx: 244.88, dy: 0 },
    ]);
  });

  it('has nothing to do when they are there already, to within a hair, or there are none', () => {
    expect(centreMoves([box('a', 280, 0, 40, 10)], page, 'horizontal')).toEqual([]);
    expect(centreMoves([box('a', 280.004, 0, 40, 10)], page, 'horizontal')).toEqual([]);
    expect(centreMoves([], page, 'vertical')).toEqual([]);
  });
});

describe('distributeMoves', () => {
  it('makes the gaps between neighbours equal, and leaves the two ends where they are', () => {
    const items = [box('a', 0, 0, 20, 10), box('b', 30, 0, 40, 10), box('c', 160, 0, 40, 10)];
    const after = moved(items, distributeMoves(items, 'horizontal'));

    expect(after[0]!.bounds.left).toBe(0);
    expect(after[2]!.bounds.left).toBe(160);
    const gaps = [
      after[1]!.bounds.left - (after[0]!.bounds.left + after[0]!.bounds.width),
      after[2]!.bounds.left - (after[1]!.bounds.left + after[1]!.bounds.width),
    ];
    expect(gaps).toEqual([50, 50]);
  });

  it('goes by where the objects are, not the order they were selected in', () => {
    const items = [box('c', 160, 0, 40, 10), box('a', 0, 0, 20, 10), box('b', 30, 0, 40, 10)];
    expect(distributeMoves(items, 'horizontal')).toEqual([{ id: 'b', dx: 40, dy: 0 }]);
  });

  it('works down the page too', () => {
    const items = [box('a', 0, 0, 10, 10), box('b', 0, 20, 10, 10), box('c', 0, 100, 10, 10), box('d', 0, 150, 10, 10)];
    const after = moved(items, distributeMoves(items, 'vertical'));
    expect(after.map((item) => item.bounds.top)).toEqual([0, 50, 100, 150]);
  });

  it('pushes overlapping objects apart evenly', () => {
    const items = [box('a', 0, 0, 60, 10), box('b', 10, 0, 60, 10), box('c', 40, 0, 60, 10)];
    const after = moved(items, distributeMoves(items, 'horizontal'));
    expect(after.map((item) => item.bounds.left)).toEqual([0, 20, 40]);
  });

  it('has nothing to do with fewer than three', () => {
    expect(distributeMoves(scattered.slice(0, 2), 'horizontal')).toEqual([]);
  });
});

describe('reachOf', () => {
  it('is the page with a page’s width beside it each way and a page’s height above and below', () => {
    expect(reachOf([612, 792])).toEqual({ left: -612, top: -792, width: 1836, height: 2376 });
  });
});

describe('roomToDraw', () => {
  it('is as far as an object may be from its page while preparing, so that a shape can be drawn out past the edge', () => {
    expect(roomToDraw([612, 792], [612, 792], false)).toEqual(reachOf([612, 792]));
  });

  it('is the part of the page that shows while teaching, where nothing off the page is seen', () => {
    expect(roomToDraw([612, 792], [612, 792], true)).toEqual({ left: 0, top: 0, width: 612, height: 792 });
    // Above the revealer's cover.
    expect(roomToDraw([612, 792], [612, 300], true)).toEqual({ left: 0, top: 0, width: 612, height: 300 });
  });
});

describe('limitMove', () => {
  const page = [612, 792] as const;
  const at = (left: number, top: number, width = 50, height = 40) => ({ left, top, width, height });

  it('lets a move through when everything stays on the page', () => {
    expect(limitMove([at(100, 100), at(300, 400)], [50, -20], page)).toEqual([50, -20]);
  });

  it('lets an object be dragged right off the page, every way', () => {
    expect(limitMove([at(100, 100)], [-300, 0], page)).toEqual([-300, 0]);
    expect(limitMove([at(100, 100)], [0, -400], page)).toEqual([0, -400]);
    expect(limitMove([at(100, 100)], [700, 900], page)).toEqual([700, 900]);
  });

  it('stops it when it is a page’s width or height clear of the page', () => {
    // To the left and above, it is the far side of the object that is a page clear: 100 + 50 + 612, and 100 + 40 + 792.
    expect(limitMove([at(100, 100)], [-5000, 0], page)).toEqual([-762, 0]);
    expect(limitMove([at(100, 100)], [0, -5000], page)).toEqual([0, -932]);
    // To the right and below, the near side: 2 × 612 - 100, and 2 × 792 - 100.
    expect(limitMove([at(100, 100)], [5000, 5000], page)).toEqual([1124, 1484]);
  });

  it('stops everything together when one object reaches the limit', () => {
    const covers = [at(30, 100), at(300, 400)];
    expect(limitMove(covers, [-5000, 0], page)).toEqual([-692, 0]);
    expect(limitMove(covers, [5000, 5000], page)).toEqual([924, 1184]);
  });

  it('is a move by whole hundredths of a point, which is what is saved, and no distance at all when it is less than half of one', () => {
    expect(limitMove([at(100, 100)], [12.3449, -0.0051], page)).toEqual([12.34, -0.01]);
    expect(limitMove([at(100, 100)], [0.004, 5.684e-14], page)).toEqual([0, 0]);
    expect(limitMove([at(100, 100)], [-0.004, -5.684e-14], page)).toEqual([0, 0]);
    expect(limitMove([], [0.004, 3.14159], page)).toEqual([0, 3.14]);
  });

  it('lets an object that is already past the limit come back, and no further out', () => {
    expect(limitMove([at(-700, 100)], [-10, 0], page)).toEqual([0, 0]);
    expect(limitMove([at(-700, 100)], [60, 0], page)).toEqual([60, 0]);
    expect(limitMove([at(100, 1700)], [0, 10], page)).toEqual([0, 0]);
    expect(limitMove([at(100, 1700)], [0, -60], page)).toEqual([0, -60]);
  });
});

describe('limitMoveInClass', () => {
  const page = [612, 792] as const;
  /** The rectangle an object covers: 100 across and 60 down unless said. */
  const at = (left: number, top: number, width = 100, height = 60) => ({ left, top, width, height });

  it('lets a move through when everything stays on the page', () => {
    expect(limitMoveInClass([at(100, 100), at(300, 400)], [50, -20], page)).toEqual([50, -20]);
  });

  it('lets an object hang off any of the four edges, with thirty points of it left on the page', () => {
    const one = [at(200, 300)];
    // To the left its right edge stops 30 in from the page's left: its left edge is then 70 off the page.
    expect(limitMoveInClass(one, [-5000, 0], page)).toEqual([-270, 0]);
    // Up, its bottom edge stops 30 down from the page's top.
    expect(limitMoveInClass(one, [0, -5000], page)).toEqual([0, -330]);
    // To the right and down, its left and top edges stop 30 short of the page's.
    expect(limitMoveInClass(one, [5000, 0], page)).toEqual([382, 0]);
    expect(limitMoveInClass(one, [0, 5000], page)).toEqual([0, 462]);
  });

  it('keeps an object narrower or shorter than thirty points wholly on the page that way', () => {
    const small = [at(200, 300, 20, 20)];
    expect(limitMoveInClass(small, [-5000, -5000], page)).toEqual([-200, -300]);
    expect(limitMoveInClass(small, [5000, 5000], page)).toEqual([392, 472]);
    // Narrow and tall: wholly on the page across, and hanging off it down.
    const narrow = [at(200, 300, 20, 60)];
    expect(limitMoveInClass(narrow, [-5000, -5000], page)).toEqual([-200, -330]);
    expect(limitMoveInClass(narrow, [5000, 5000], page)).toEqual([392, 462]);
  });

  it('has one rule meet the other at thirty points: an object of just that size stays wholly on, and one a hair less does too', () => {
    expect(limitMoveInClass([at(200, 300, 30, 30)], [-5000, -5000], page)).toEqual([-200, -300]);
    expect(limitMoveInClass([at(200, 300, 30, 30)], [5000, 5000], page)).toEqual([382, 462]);
    expect(limitMoveInClass([at(200, 300, 29.99, 60)], [5000, 0], page)).toEqual([382.01, 0]);
    expect(limitMoveInClass([at(200, 300, 30.01, 60)], [-5000, 0], page)).toEqual([-200.01, 0]);
  });

  it('stops everything together when one object reaches its limit', () => {
    const covers = [at(30, 100), at(300, 400)];
    expect(limitMoveInClass(covers, [-800, 0], page)).toEqual([-100, 0]);
    expect(limitMoveInClass(covers, [0, -500], page)).toEqual([0, -130]);
    expect(limitMoveInClass(covers, [900, 900], page)).toEqual([282, 362]);
  });

  it('is a move by whole hundredths of a point, as any move is', () => {
    expect(limitMoveInClass([at(100, 100)], [12.3449, -0.0051], page)).toEqual([12.34, -0.01]);
    expect(limitMoveInClass([at(100, 100)], [0.004, 5.684e-14], page)).toEqual([0, 0]);
  });

  it('lets an object that is already further off than that come back, and takes it no further out, on any side', () => {
    // Ten points of it on the page at the left, as it could be prepared.
    expect(limitMoveInClass([at(-90, 100)], [-10, 0], page)).toEqual([0, 0]);
    expect(limitMoveInClass([at(-90, 100)], [60, 0], page)).toEqual([60, 0]);
    // Twelve points of it on the page at the right, as a drag while teaching could leave it before thirty were kept.
    expect(limitMoveInClass([at(600, 100)], [5, 0], page)).toEqual([0, 0]);
    expect(limitMoveInClass([at(600, 100)], [-50, 0], page)).toEqual([-50, 0]);
    // Five points of it on the page at the top, and wholly off it at the bottom.
    expect(limitMoveInClass([at(100, -55)], [0, -10], page)).toEqual([0, 0]);
    expect(limitMoveInClass([at(100, -55)], [0, 40], page)).toEqual([0, 40]);
    expect(limitMoveInClass([at(100, 800)], [0, 10], page)).toEqual([0, 0]);
    expect(limitMoveInClass([at(100, 800)], [0, -500], page)).toEqual([0, -500]);
    // A small one, part of it off the page.
    expect(limitMoveInClass([at(-5, 100, 20, 20)], [-10, 0], page)).toEqual([0, 0]);
    expect(limitMoveInClass([at(-5, 100, 20, 20)], [50, 0], page)).toEqual([50, 0]);
  });

  it('holds an object that a move left half a hundredth past its limit, which putting a move on the hundredths can do', () => {
    expect(limitMoveInClass([at(582.004, 100)], [50, 0], page)).toEqual([0, 0]);
    expect(limitMoveInClass([at(582.004, 100)], [-50, 0], page)).toEqual([-50, 0]);
  });
});

describe('a drag while teaching, of a group with a member that hangs further off the page than a drag would leave it', () => {
  const page = [612, 792] as const;
  const at = (left: number, top: number) => ({ left, top, width: 100, height: 60 });

  it('is held by the members that are within the rule, and not stopped by one that is not', () => {
    // One member has nothing on the page: it ends 50 points off the left edge. The other is on the page.
    const group = [at(-150, 100), at(100, 100)];
    expect(limitMoveInClass(group, [-20, 0], page)).toEqual([-20, 0]);
    expect(limitMoveInClass(group, [-300, 0], page)).toEqual([-170, 0]);
    expect(limitMoveInClass(group, [900, 0], page)).toEqual([482, 0]);
  });

  it('moves across with members off both sides, as far as the ones within the rule may go', () => {
    const group = [at(-150, 100), at(300, 100), at(700, 100)];
    expect(limitMoveInClass(group, [-1000, 0], page)).toEqual([-370, 0]);
    expect(limitMoveInClass(group, [1000, 0], page)).toEqual([282, 0]);
  });

  it('takes a member that is off the page no further than an object may be from its page, by the rectangle it covers', () => {
    // The one on the page could go 570 to the left. The one off it ends 112 short of a page's width clear.
    expect(limitMoveInClass([at(-600, 100), at(500, 100)], [-1000, 0], page)).toEqual([-112, 0]);
    expect(limitMoveInClass([at(1100, 100), at(100, 100)], [1000, 0], page)).toEqual([124, 0]);
    expect(limitMoveInClass([at(100, 1500), at(100, 100)], [0, 1000], page)).toEqual([0, 84]);
  });

  it('with no member within the rule, is held by the one nearest to being, which can come back and goes no further out', () => {
    // Both hang off: one 80 further than it may at the left, one 118 further at the right.
    const group = [at(-150, 100), at(700, 100)];
    expect(limitMoveInClass(group, [-30, 0], page)).toEqual([0, 0]);
    expect(limitMoveInClass(group, [30, 0], page)).toEqual([30, 0]);
    // The nearest comes onto the page and on to its far side, unless the other would be out of reach first.
    expect(limitMoveInClass(group, [5000, 0], page)).toEqual([524, 0]);
  });

  it('goes by each way of the page by itself', () => {
    // Too far off the top, and within the rule across: across it is held as any object is.
    expect(limitMoveInClass([at(100, -80), at(300, 200)], [-500, -500], page)).toEqual([-170, -230]);
  });

  it('is still held by a member that a move left half a hundredth past its limit', () => {
    // Were that member taken for one already too far off, the other would hold alone, and the first would be dragged on out.
    expect(limitMoveInClass([at(582.004, 100), at(100, 100)], [50, 0], page)).toEqual([0, 0]);
    expect(limitMoveInClass([at(100, 100), at(-70.004, 300)], [-50, 0], page)).toEqual([0, 0]);
  });
});

describe('backWithinReach', () => {
  const page = [400, 300] as const;
  const at = (left: number, top: number) => ({ left, top, width: 50, height: 40 });

  it('is no move at all for something on the page, or off it and no more than a page clear', () => {
    expect(backWithinReach(at(0, 0), page)).toEqual([0, 0]);
    expect(backWithinReach(at(500, 100), page)).toEqual([0, 0]);
    expect(backWithinReach(at(-440, -330), page)).toEqual([0, 0]);
    expect(backWithinReach(at(800, 600), page)).toEqual([0, 0]);
    expect(backWithinReach(at(-450, -340), page)).toEqual([0, 0]);
  });

  it('brings something further off than that back until it is a page clear, by as little as that takes', () => {
    expect(backWithinReach(at(900, 100), page)).toEqual([-100, 0]);
    expect(backWithinReach(at(100, 700), page)).toEqual([0, -100]);
    expect(backWithinReach(at(-500, -400), page)).toEqual([50, 60]);
  });
});

describe('wholeOnPage', () => {
  it('leaves something where it is wanted when all of it is on the page there', () => {
    expect(wholeOnPage(100, 50, 612)).toBe(100);
  });

  it('brings it back by as little as keeps the whole of it on the page, at either end', () => {
    expect(wholeOnPage(600, 50, 612)).toBe(562);
    expect(wholeOnPage(-30, 50, 612)).toBe(0);
  });

  it('starts it at the page’s edge when it is longer than the page', () => {
    expect(wholeOnPage(200, 700, 612)).toBe(0);
  });

  it('puts it on the hundredths, and never at a zero with a minus sign', () => {
    expect(wholeOnPage(10.123456, 5, 612)).toBe(10.12);
    expect(Object.is(wholeOnPage(-0.001, 5, 612), 0)).toBe(true);
  });
});

describe('stacking', () => {
  const object = (id: string, layer: LessonObject['layer'], z: number): LessonObject => ({ id, type: 'note', layer, z });
  /** Middle, top first: c, b, a. Upper: u. Base: empty. */
  const objects = [object('a', 'middle', 0), object('b', 'middle', 1), object('u', 'upper', 0), object('c', 'middle', 2)];

  /** The stacks after applying patches, each top first. */
  function stacksAfter(patches: readonly StackPatch[]) {
    const next = objects.map((item) => ({ ...item, ...patches.find((patch) => patch.id === item.id) }));
    return Object.fromEntries(
      (['upper', 'middle', 'base'] as const).map((layer) => [layer, stackOf(next, layer).map((item) => item.id)]),
    );
  }

  it('lists a layer top first', () => {
    expect(stackOf(objects, 'middle').map((item) => item.id)).toEqual(['c', 'b', 'a']);
    expect(stackOf(objects, 'base')).toEqual([]);
  });

  it('moves an object to a place in its own layer', () => {
    expect(stacksAfter(restack(objects, ['a'], 'middle', 0)).middle).toEqual(['a', 'c', 'b']);
    expect(stacksAfter(restack(objects, ['c'], 'middle', 2)).middle).toEqual(['b', 'a', 'c']);
    expect(stacksAfter(restack(objects, ['c'], 'middle', 1)).middle).toEqual(['b', 'c', 'a']);
  });

  it('moves an object into another layer, at the place asked for', () => {
    expect(stacksAfter(restack(objects, ['a'], 'upper', 0))).toEqual({ upper: ['a', 'u'], middle: ['c', 'b'], base: [] });
    expect(stacksAfter(restack(objects, ['a'], 'upper', 1))).toEqual({ upper: ['u', 'a'], middle: ['c', 'b'], base: [] });
    expect(stacksAfter(restack(objects, ['b'], 'base', 0))).toEqual({ upper: ['u'], middle: ['c', 'a'], base: ['b'] });
  });

  it('moves several together, keeping their order among themselves', () => {
    expect(stacksAfter(restack(objects, ['a', 'c'], 'upper', 1))).toEqual({ upper: ['u', 'c', 'a'], middle: ['b'], base: [] });
    expect(stacksAfter(restack(objects, ['c', 'a'], 'middle', 1)).middle).toEqual(['b', 'c', 'a']);
  });

  it('changes only what has to change', () => {
    expect(restack(objects, ['c'], 'middle', 0)).toEqual([]);
    expect(restack(objects, ['b'], 'middle', 0)).toEqual([
      { id: 'b', layer: 'middle', z: 2 },
      { id: 'c', layer: 'middle', z: 1 },
    ]);
    expect(restack(objects, ['nobody'], 'upper', 0)).toEqual([]);
  });

  it('treats a place past the end as the bottom', () => {
    expect(stacksAfter(restack(objects, ['c'], 'middle', 99)).middle).toEqual(['b', 'a', 'c']);
    expect(stacksAfter(restack(objects, ['c'], 'middle', -5)).middle).toEqual(['c', 'b', 'a']);
  });

  it('brings to the front and sends to the back, within the layer', () => {
    expect(stacksAfter(shiftInStack(objects, ['a'], 'front'))).toEqual({ upper: ['u'], middle: ['a', 'c', 'b'], base: [] });
    expect(stacksAfter(shiftInStack(objects, ['c'], 'back')).middle).toEqual(['b', 'a', 'c']);
  });

  it('moves one place forward or backward', () => {
    expect(stacksAfter(shiftInStack(objects, ['a'], 'forward')).middle).toEqual(['c', 'a', 'b']);
    expect(stacksAfter(shiftInStack(objects, ['c'], 'backward')).middle).toEqual(['b', 'c', 'a']);
  });

  it('does nothing at the end of the stack', () => {
    expect(shiftInStack(objects, ['c'], 'forward')).toEqual([]);
    expect(shiftInStack(objects, ['a'], 'backward')).toEqual([]);
    expect(shiftInStack(objects, ['c'], 'front')).toEqual([]);
  });

  it('moves two neighbours together without one jumping the other', () => {
    expect(stacksAfter(shiftInStack(objects, ['a', 'b'], 'forward')).middle).toEqual(['b', 'a', 'c']);
    expect(stacksAfter(shiftInStack(objects, ['b', 'c'], 'backward')).middle).toEqual(['a', 'c', 'b']);
  });
});

describe('naming objects for the layers panel', () => {
  const [text, button, ink] = sampleLesson().pages[0]!.objects;

  it('names a text box by its first line with words in it', () => {
    expect(objectName(text!)).toBe('Kinetic energy');
    expect(objectName({ ...text!, text: '\n  \n  Second line  \nthird' } as LessonObject)).toBe('Second line');
    expect(objectName({ ...text!, text: '   ' } as LessonObject)).toBe('Text');
  });

  it('names a shape by its label, or by its kind', () => {
    expect(objectName(button!)).toBe('Reveal');
    expect(objectName({ ...button!, label: undefined } as LessonObject)).toBe('Rectangle');
    expect(objectName({ ...button!, label: '', shape: 'ellipse' } as LessonObject)).toBe('Ellipse');
    expect(objectName({ ...button!, label: undefined, shape: 'line' } as LessonObject)).toBe('Line');
  });

  it('names ink, and anything from a newer version, by what it is', () => {
    expect(objectName(ink!)).toBe('Ink');
    expect(objectName({ id: 'o9', type: 'sticker', layer: 'base', z: 0 })).toBe('Sticker');
  });

  it('knows the kind of each, for its icon', () => {
    expect([text!, button!, ink!].map(objectKind)).toEqual(['text', 'shape', 'ink']);
    expect(objectKind({ id: 'o9', type: 'sticker', layer: 'base', z: 0 })).toBe('other');
  });
});
