import { describe, expect, it } from 'vitest';
import { FEWEST_SIDES, MOST_SIDES, cornerFinishedOn, cornersFrom, isSideCount, nextCorner, polygonBounds, polygonBoxFromDrag, polygonFromDrag, rectOf, regularPolygon } from '../../../src/model';
import { insidePolygon } from '../../../src/model/polygon';

/** How long each side of a polygon is, in order. */
const sides = (points: ReadonlyArray<readonly [number, number]>): number[] =>
  points.map(([x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % points.length]!;
    return Math.hypot(nextX - x, nextY - y);
  });

const LETTER: [number, number] = [612, 792];

describe('the corners of a regular polygon', () => {
  it('are a triangle’s, standing on a side with its point at the top, fitted to the box', () => {
    expect(regularPolygon(3, { left: 100, top: 50, width: 200, height: 120 })).toEqual([[200, 50], [300, 170], [100, 170]]);
  });

  it('are a square’s, which fills its box', () => {
    expect(regularPolygon(4, { left: 10, top: 20, width: 30, height: 40 })).toEqual([[10, 20], [40, 20], [40, 60], [10, 60]]);
  });

  it('are a hexagon’s, flat at the top and the bottom, with a corner at each side', () => {
    expect(regularPolygon(6, { left: 0, top: 0, width: 200, height: 100 })).toEqual([[50, 0], [150, 0], [200, 50], [150, 100], [50, 100], [0, 50]]);
  });

  it('are a pentagon’s, with its point in the middle of the top and its foot on the bottom', () => {
    const corners = regularPolygon(5, { left: 0, top: 0, width: 100, height: 100 });
    expect(corners[0]).toEqual([50, 0]);
    expect(corners.map(([, y]) => y)).toEqual([0, 38.2, 100, 100, 38.2]);
    expect(corners.map(([x]) => x)).toEqual([50, 100, 80.9, 19.1, 0]);
  });

  it('go round the way the clock does, from the top, for every number of sides from 3 to 12', () => {
    expect([FEWEST_SIDES, MOST_SIDES]).toEqual([3, 12]);
    for (let count = FEWEST_SIDES; count <= MOST_SIDES; count++) {
      const box = { left: 36.25, top: 72.5, width: 240.4, height: 180.2 };
      const corners = regularPolygon(count, box);
      expect(corners, String(count)).toHaveLength(count);
      // The first is on the top edge, and it stands on a side: two corners are on the bottom edge.
      expect(corners[0]![1], String(count)).toBe(72.5);
      expect(corners.filter(([, y]) => y === 252.7), String(count)).toHaveLength(2);
      // It fills the box exactly: it touches all four of its sides, and nothing is outside it.
      const xs = corners.map(([x]) => x);
      const ys = corners.map(([, y]) => y);
      expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], String(count)).toEqual([36.25, 276.65, 72.5, 252.7]);
      // Clockwise: the area the shoelace sum gives is more than nothing, with y running down the page.
      const turn = corners.reduce((sum, [x, y], index) => {
        const [nextX, nextY] = corners[(index + 1) % count]!;
        return sum + (x * nextY - nextX * y);
      }, 0);
      expect(turn, String(count)).toBeGreaterThan(0);
      // Every number is on the hundredths.
      for (const number of corners.flat()) expect(Math.round(number * 100) / 100, String(count)).toBe(number);
    }
  });

  it('are the same from one side to the other: each has its mirror image across the middle of the box', () => {
    for (let count = FEWEST_SIDES; count <= MOST_SIDES; count++) {
      const corners = regularPolygon(count, { left: 0, top: 0, width: 300, height: 200 });
      for (const [x, y] of corners) {
        // 300 less a number on the hundredths is one too, once the stray digits of the sum are taken off.
        const across = Math.round((300 - x) * 100) / 100;
        expect(corners.some(([otherX, otherY]) => otherX === across && otherY === y), `${count}: ${x}, ${y}`).toBe(true);
      }
    }
  });

  it('are no polygon’s for a number of sides it cannot have: a whole number from 3 to 12 is asked for, and anything else is refused', () => {
    const box = { left: 0, top: 0, width: 100, height: 100 };
    const refusal = 'A polygon is drawn with a whole number of sides from 3 to 12.';
    for (const count of [3, 7, 12]) {
      expect(isSideCount(count), String(count)).toBe(true);
      expect(regularPolygon(count, box), String(count)).toHaveLength(count);
    }
    for (const count of [2, 1, 13, 0, -3, 2.5, 4.5, Number.NaN, Infinity, '5', null, undefined]) {
      expect(isSideCount(count), String(count)).toBe(false);
      // Each of these would otherwise give corners that are no numbers, or no polygon.
      expect(() => regularPolygon(count as number, box), String(count)).toThrow(refusal);
      expect(() => polygonBoxFromDrag(count as number, [0, 0], [50, 50], true, rectOf(LETTER)), String(count)).toThrow(refusal);
      expect(() => polygonBoxFromDrag(count as number, [0, 0], [50, 50], false, rectOf(LETTER)), String(count)).toThrow(refusal);
      expect(() => polygonFromDrag(count as number, [0, 0], [50, 50], false, rectOf(LETTER)), String(count)).toThrow(refusal);
    }
  });
});

describe('the polygon a drag draws', () => {
  it('is the regular polygon fitted to the box the drag makes, which is on the page', () => {
    expect(polygonFromDrag(3, [100, 50], [300, 170], false, rectOf(LETTER))).toEqual([[200, 50], [300, 170], [100, 170]]);
    // Dragged off the side of the page, it is the box that is cut short, and the polygon is fitted to what is left.
    expect(polygonFromDrag(3, [560, 100], [660, 200], false, rectOf(LETTER))).toEqual([[586, 100], [612, 200], [560, 200]]);
    expect(polygonFromDrag(6, [500, 700], [900, 900], true, rectOf(LETTER))).toEqual(regularPolygon(6, polygonBoxFromDrag(6, [500, 700], [900, 900], true, rectOf(LETTER))));
  });

  it('is none for a drag so short it was a click that slipped', () => {
    expect(polygonFromDrag(5, [100, 100], [102, 102.9], false, rectOf(LETTER))).toBeNull();
    expect(polygonFromDrag(5, [100, 100], [100, 100], false, rectOf(LETTER))).toBeNull();
    expect(polygonFromDrag(5, [100, 100], [103, 101], false, rectOf(LETTER))).not.toBeNull();
  });

  it('is none for a drag straight across or straight down, which leaves no room for a polygon: its corners would be in one line, some of them at one place', () => {
    for (let count = FEWEST_SIDES; count <= MOST_SIDES; count++) {
      expect(polygonFromDrag(count, [200, 100], [200, 300], false, rectOf(LETTER)), String(count)).toBeNull();
      expect(polygonFromDrag(count, [100, 200], [300, 200], false, rectOf(LETTER)), String(count)).toBeNull();
    }
    // Against the edge of the page, where the box has nowhere to go.
    expect(polygonFromDrag(4, [612, 100], [700, 300], false, rectOf(LETTER))).toBeNull();
  });

  it('has no corner twice, for any number of sides, even in the thinnest box it is drawn in', () => {
    for (let count = FEWEST_SIDES; count <= MOST_SIDES; count++) {
      for (const end of [[103, 100.01], [100.01, 103], [400, 100.01]] as const) {
        const corners = polygonFromDrag(count, [100, 100], end, false, rectOf(LETTER))!;
        expect(new Set(corners.map(String)).size, `${count} sides to ${end}`).toBe(count);
      }
    }
  });
});

describe('the box a drag makes for a regular polygon', () => {
  it('is the box between where the drag started and where it has got to, whichever way it went', () => {
    expect(polygonBoxFromDrag(5, [100, 200], [160, 240], false, rectOf(LETTER))).toEqual({ left: 100, top: 200, width: 60, height: 40 });
    expect(polygonBoxFromDrag(5, [160, 240], [100, 200], false, rectOf(LETTER))).toEqual({ left: 100, top: 200, width: 60, height: 40 });
    expect(polygonBoxFromDrag(5, [160, 200], [100, 240], false, rectOf(LETTER))).toEqual({ left: 100, top: 200, width: 60, height: 40 });
  });

  it('is on the hundredths, so that a polygon drawn in it can be drawn again from the box around its corners', () => {
    const box = polygonBoxFromDrag(7, [100.123456, 200.987654], [333.333333, 444.444444], false, rectOf(LETTER));
    expect(box).toEqual({ left: 100.12, top: 200.99, width: 233.21, height: 243.45 });
    const corners = regularPolygon(7, box);
    const xs = corners.map(([x]) => x);
    const ys = corners.map(([, y]) => y);
    const around = { left: Math.min(...xs), top: Math.min(...ys), width: Math.round((Math.max(...xs) - Math.min(...xs)) * 100) / 100, height: Math.round((Math.max(...ys) - Math.min(...ys)) * 100) / 100 };
    expect(around).toEqual(box);
    expect(regularPolygon(7, around)).toEqual(corners);
  });

  it('is kept on the page', () => {
    expect(polygonBoxFromDrag(3, [500, 700], [900, 1000], false, rectOf(LETTER))).toEqual({ left: 500, top: 700, width: 112, height: 92 });
    expect(polygonBoxFromDrag(3, [-20, -30], [50, 60], false, rectOf(LETTER))).toEqual({ left: 0, top: 0, width: 50, height: 60 });
  });

  it('can run on past the edge of the page, where it is given room that does', () => {
    // A page's width clear of a page 612 by 792, every way, as there is while preparing.
    const reach = { left: -612, top: -792, width: 1836, height: 2376 };
    expect(polygonBoxFromDrag(3, [500, 700], [900, 1000], false, reach)).toEqual({ left: 500, top: 700, width: 400, height: 300 });
    expect(polygonBoxFromDrag(3, [100, 100], [-5000, 5000], false, reach)).toEqual({ left: -612, top: 100, width: 712, height: 1484 });
    // With Shift it keeps its shape, and is as big as the room allows: 712 to the left of 100.
    expect(polygonBoxFromDrag(4, [100, 300], [-5000, 310], true, reach)).toEqual({ left: -612, top: 300, width: 712, height: 712 });
    expect(polygonFromDrag(4, [600, 100], [700, 300], false, reach)).toEqual(regularPolygon(4, { left: 600, top: 100, width: 100, height: 200 }));
  });

  it('with Shift held is the shape of a polygon whose sides are all the same length, as big as the further way the drag went', () => {
    for (let count = FEWEST_SIDES; count <= MOST_SIDES; count++) {
      const box = polygonBoxFromDrag(count, [100, 100], [300, 130], true, rectOf(LETTER));
      // Across is the further way, so it is as wide as the drag.
      expect(box.left, String(count)).toBe(100);
      expect(box.width, String(count)).toBe(200);
      const lengths = sides(regularPolygon(count, box));
      expect(Math.max(...lengths) - Math.min(...lengths), String(count)).toBeLessThan(0.03);
    }
  });

  it('with Shift held is a square for four sides, and goes the way the drag went', () => {
    expect(polygonBoxFromDrag(4, [300, 300], [200, 350], true, rectOf(LETTER))).toEqual({ left: 200, top: 300, width: 100, height: 100 });
    expect(polygonBoxFromDrag(4, [300, 300], [320, 150], true, rectOf(LETTER))).toEqual({ left: 300, top: 150, width: 150, height: 150 });
  });

  it('with Shift held stops growing where it would leave the page, and keeps its shape', () => {
    // 62 points of room down from 730: a square can be no bigger.
    expect(polygonBoxFromDrag(4, [100, 730], [400, 760], true, rectOf(LETTER))).toEqual({ left: 100, top: 730, width: 62, height: 62 });
    expect(polygonBoxFromDrag(4, [50, 300], [-200, 310], true, rectOf(LETTER))).toEqual({ left: 0, top: 300, width: 50, height: 50 });
  });
});

describe('the corners a polygon is made from', () => {
  it('are kept on the page, to a hundredth of a point', () => {
    expect(cornersFrom([[10.004, 20.005], [700, 300.333], [-5, 900]], rectOf(LETTER))).toEqual([[10, 20.01], [612, 300.33], [0, 792]]);
  });

  it('are one for each place: a corner where the one before it is, is left out, and so is a last one where the first is', () => {
    expect(cornersFrom([[10, 10], [10, 10], [50, 10], [50.001, 10], [50, 60], [10, 10]], rectOf(LETTER))).toEqual([[10, 10], [50, 10], [50, 60]]);
    // Off the page they are brought to the same place on its edge, and are one.
    expect(cornersFrom([[10, 10], [700, 50], [800, 50], [300, 300]], rectOf(LETTER))).toEqual([[10, 10], [612, 50], [300, 300]]);
  });

  it('come out the same when what came out is put in again', () => {
    const once = cornersFrom([[10.004, 20.005], [700, 300.333], [-5, 900], [10, 20.01]], rectOf(LETTER));
    expect(cornersFrom(once, rectOf(LETTER))).toEqual(once);
  });

  it('can be fewer than three, which is no polygon', () => {
    expect(cornersFrom([[10, 10], [50, 10], [10, 10]], rectOf(LETTER))).toEqual([[10, 10], [50, 10]]);
    expect(cornersFrom([], rectOf(LETTER))).toEqual([]);
  });
});

describe('where the next corner of a polygon drawn corner by corner goes', () => {
  const drawn: Array<[number, number]> = [[100, 100], [200, 100]];

  it('is where the pointer is, kept on the page and put on the hundredths', () => {
    expect(nextCorner(drawn, [250.004, 180.006], false, LETTER)).toEqual([250, 180.01]);
    expect(nextCorner(drawn, [700, -20], false, LETTER)).toEqual([612, 0]);
    expect(nextCorner([], [33.333, 44.444], false, LETTER)).toEqual([33.33, 44.44]);
  });

  it('with Shift held is as far from the last corner as the pointer is, at the nearest multiple of 45 degrees', () => {
    // Nearly level: level. Its height is exactly the last corner's.
    expect(nextCorner(drawn, [300, 110], true, LETTER)).toEqual([300.5, 100]);
    // Nearly straight down.
    expect(nextCorner(drawn, [205, 300], true, LETTER)).toEqual([200, 300.06]);
    // Up and to the left, as far across as up.
    const [x, y] = nextCorner(drawn, [150, 45], true, LETTER);
    expect(200 - x).toBeCloseTo(100 - y, 2);
    expect(x).toBeLessThan(200);
  });

  it('with Shift held and no corner yet is where the pointer is: there is nothing to hold it to', () => {
    expect(nextCorner([], [300, 110], true, LETTER)).toEqual([300, 110]);
  });

  it('with Shift held stops at the page’s edge on the line it is held to, and does not leave that line', () => {
    // Down and to the right from 600, 700: twelve points of room across, so twelve down.
    expect(nextCorner([[500, 600], [600, 700]], [700, 800], true, LETTER)).toEqual([612, 712]);
    // Level, to the left, past the edge.
    expect(nextCorner(drawn, [-300, 104], true, LETTER)).toEqual([0, 100]);
  });
});

describe('the corner a press finishes a polygon on', () => {
  const drawn: Array<[number, number]> = [[100, 100], [200, 100], [150, 180]];

  it('is its first, which closes it, or its last, as the second press of a double-click is, when the press is within reach of one', () => {
    expect(cornerFinishedOn(drawn, [103, 104], 6)).toBe(0);
    expect(cornerFinishedOn(drawn, [150, 185.9], 6)).toBe(2);
    expect(cornerFinishedOn(drawn, [150, 186.1], 6)).toBeNull();
    // A corner in the middle is only a place like any other.
    expect(cornerFinishedOn(drawn, [200, 100], 6)).toBeNull();
    expect(cornerFinishedOn(drawn, [400, 400], 6)).toBeNull();
  });

  it('is the first when the press is within reach of both', () => {
    expect(cornerFinishedOn([[100, 100], [200, 100], [104, 100]], [102, 100], 6)).toBe(0);
  });

  it('is none while there are fewer than three corners: there is no polygon to finish', () => {
    expect(cornerFinishedOn([[100, 100], [200, 100]], [100, 100], 6)).toBeNull();
    expect(cornerFinishedOn([[100, 100], [200, 100]], [200, 100], 6)).toBeNull();
    expect(cornerFinishedOn([], [0, 0], 6)).toBeNull();
  });
});

describe('a point inside a polygon', () => {
  it('is the middle of one with no hollow', () => {
    expect(insidePolygon([[0, 0], [100, 0], [100, 100], [0, 100]])).toEqual([50, 50]);
  });

  it('is in the polygon where the middle of its box is in a hollow', () => {
    // An L: the middle of its box, (50, 50), is outside it.
    expect(insidePolygon([[0, 0], [40, 0], [40, 60], [100, 60], [100, 100], [0, 100]])).toEqual([20, 50]);
    // A C, open to the right.
    expect(insidePolygon([[0, 0], [100, 0], [100, 20], [20, 20], [20, 80], [100, 80], [100, 100], [0, 100]])).toEqual([10, 50]);
  });

  it('is in the widest stretch of one that a level line crosses twice', () => {
    // Two arms of unlike width joined above the line.
    expect(insidePolygon([[0, 0], [100, 0], [100, 100], [40, 100], [40, 20], [10, 20], [10, 100], [0, 100]])).toEqual([70, 50]);
  });

  it('is in the head of one with a wide head and a thin stem, though the stem is what is at the middle of its height', () => {
    // The stem is ten across. Its middle would be five points from the outline, and the head's is twelve and a half.
    expect(insidePolygon([[0, 0], [100, 0], [100, 30], [55, 30], [55, 100], [45, 100], [45, 30], [0, 30]])).toEqual([50, 12.5]);
  });

  it('is well inside one whose outline runs along the middle of its height, and not on that outline', () => {
    // A U, whose bar begins at the middle of its height: the point is in the middle of the bar.
    expect(insidePolygon([[0, 0], [20, 0], [20, 50], [80, 50], [80, 0], [100, 0], [100, 100], [0, 100]])).toEqual([50, 75]);
  });

  it('is the same point of a polygon wherever the polygon is, though two places in it are as good as each other', () => {
    // A C has two arms as deep as each other, and a U two uprights as wide. Which is chosen must not turn on where the shape is,
    // or a shape that is moved would be taken hold of by another part of itself.
    const shapes: Array<Array<[number, number]>> = [
      [[0, 0], [100, 0], [100, 30], [30, 30], [30, 70], [100, 70], [100, 100], [0, 100]],
      [[0, 0], [30, 0], [30, 70], [70, 70], [70, 0], [100, 0], [100, 100], [0, 100]],
      [[0, 0], [61.37, 0], [61.37, 18.11], [18.11, 18.11], [18.11, 43.26], [61.37, 43.26], [61.37, 61.37], [0, 61.37]],
    ];
    let seed = 20261225;
    const next = (): number => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    for (const shape of shapes) {
      const [x, y] = insidePolygon(shape);
      for (let move = 0; move < 2000; move++) {
        const [dx, dy] = [Math.round((next() - 0.5) * 200_000) / 100, Math.round((next() - 0.5) * 200_000) / 100];
        const moved = shape.map(([px, py]): [number, number] => [Math.round((px + dx) * 100) / 100, Math.round((py + dy) * 100) / 100]);
        const [mx, my] = insidePolygon(moved);
        expect(Math.hypot(mx - dx - x, my - dy - y), `moved by ${dx}, ${dy}`).toBeLessThan(1e-6);
      }
    }
  });

  it('is a point of the line for corners that are all in one line', () => {
    expect(insidePolygon([[0, 0], [50, 0], [100, 0]])).toEqual([50, 0]);
  });

  // Corners are as many as whoever sends them makes them, and the point is found by passing along them a fixed
  // number of times. This holds only that it is found for so many, and is where it should be: it does not time it.
  it('is found for a polygon of a great many corners', () => {
    const corners = Array.from({ length: 50_000 }, (_, index): [number, number] => [Math.cos((index / 50_000) * 2 * Math.PI) * 100, Math.sin((index / 50_000) * 2 * Math.PI) * 100]);
    const [x, y] = insidePolygon(corners);
    expect(Math.hypot(x, y)).toBeLessThan(1);
  });
});

describe('the box around a polygon', () => {
  // Corners are as many as whoever sends them makes them, and a box worked out
  // by handing every corner to Math.min at once runs out of room on the stack.
  it('is worked out for a polygon of a great many corners', () => {
    const corners = Array.from({ length: 200_000 }, (_, index): [number, number] => [index % 1000, Math.floor(index / 1000)]);
    expect(polygonBounds(corners)).toEqual({ left: 0, top: 0, width: 999, height: 199 });
  });
});
