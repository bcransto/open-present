import { describe, expect, it } from 'vitest';
import { validateObject } from '../../../src/format';
import type { InkObject, InkPoint, LessonObject } from '../../../src/format';
import {
  DEFAULT_HIGHLIGHTER,
  DEFAULT_INK_STYLES,
  DEFAULT_PEN,
  HAND,
  HIGHLIGHTER_COLOURS,
  HIGHLIGHTER_WIDTHS,
  INK_TOOLS,
  inkStyleOf,
  NO_PRESSURE,
  PEN_COLOURS,
  PEN_WIDTHS,
  addPenPoint,
  inkBounds,
  inkPath,
  inkPoint,
  movePatch,
  penRefused,
  positionOf,
  inkMiddle,
  inkRubbed,
  pieceOf,
  pointsLeft,
  toHundredths,
  DEFAULT_ERASER,
  ERASER_SIZES,
  eraserRefused,
} from '../../../src/model';
import { turnedAbout } from '../../../src/model/geometry';
import { sampleLesson } from '../../helpers/sample';

/** A level stroke from (100, 200) to (300, 200), as a mouse would draw it. */
const level: InkPoint[] = [
  [100, 200, 0.5],
  [200, 200, 0.5],
  [300, 200, 0.5],
];

/** The numbers in a path, in pairs: the points its outline passes through. */
function outline(path: string): Array<[number, number]> {
  const numbers = path.match(/-?\d+(\.\d+)?/g)!.map(Number);
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i + 1 < numbers.length; i += 2) pairs.push([numbers[i]!, numbers[i + 1]!]);
  return pairs;
}

describe('inkPoint', () => {
  it('rounds to a hundredth of a point', () => {
    expect(inkPoint(100.123456, 200.987654, 0.5)).toEqual([100.12, 200.99, 0.5]);
  });

  it('keeps pressure between 0 and 1', () => {
    expect(inkPoint(0, 0, 1.4)[2]).toBe(1);
    expect(inkPoint(0, 0, -0.2)[2]).toBe(0);
  });
});

describe('the presets of the pen and of the highlighter', () => {
  it('start each on one of its own colours and widths', () => {
    for (const tool of ['pen', 'highlighter'] as const) {
      const { colours, widths, starts } = INK_TOOLS[tool];
      expect(colours.map((colour) => colour.value), tool).toContain(starts.color);
      expect(widths.map((width) => width.value), tool).toContain(starts.width);
    }
    expect(INK_TOOLS.pen).toEqual({ colours: PEN_COLOURS, widths: PEN_WIDTHS, starts: DEFAULT_PEN });
    expect(INK_TOOLS.highlighter).toEqual({ colours: HIGHLIGHTER_COLOURS, widths: HIGHLIGHTER_WIDTHS, starts: DEFAULT_HIGHLIGHTER });
  });

  it('all make ink the format accepts', () => {
    for (const { colours, widths } of Object.values(INK_TOOLS)) {
      for (const colour of colours) {
        for (const width of widths) {
          for (const layer of ['upper', 'class'] as const) {
            const stroke: InkObject = { id: 'o1', type: 'ink', layer, z: 0, color: colour.value, width: width.value, points: level };
            expect(validateObject(stroke), `${colour.name} ${width.name} on ${layer}`).toMatchObject({ ok: true });
          }
        }
      }
    }
  });

  it('give the pen solid colours, and no highlighter among them', () => {
    expect(PEN_COLOURS.map((colour) => colour.name)).toEqual(['Black', 'Red', 'Blue', 'Green']);
    for (const { value } of PEN_COLOURS) expect(value).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('give the highlighter see-through colours, each as see-through as the rest, and lines no narrower than the pen’s widest', () => {
    for (const { value } of HIGHLIGHTER_COLOURS) expect(value).toMatch(/^#[0-9a-f]{6}80$/);
    const widest = Math.max(...PEN_WIDTHS.map((width) => width.value));
    for (const { value } of HIGHLIGHTER_WIDTHS) expect(value).toBeGreaterThanOrEqual(widest);
    expect(DEFAULT_HIGHLIGHTER.width).toBeGreaterThan(widest);
  });

  it('still give the highlighter the yellow, and the width, that the pen’s highlighter had, so that ink drawn with that can be drawn again', () => {
    expect(penRefused({ color: '#ffd60a80', width: 14 }, 'highlighter')).toBeNull();
  });

  it('start every holder with what each tool starts with, and keep what a holder has chosen for one tool apart from the other', () => {
    expect(inkStyleOf(DEFAULT_INK_STYLES, 'pen', HAND)).toEqual(DEFAULT_PEN);
    expect(inkStyleOf(DEFAULT_INK_STYLES, 'highlighter', HAND)).toEqual(DEFAULT_HIGHLIGHTER);
    expect(inkStyleOf(DEFAULT_INK_STYLES, 'highlighter', 'epson-1')).toEqual(DEFAULT_HIGHLIGHTER);
    const chosen = { ...DEFAULT_INK_STYLES, pen: { 'epson-1': { color: '#c0392b', width: 6 } } };
    expect(inkStyleOf(chosen, 'pen', 'epson-1')).toEqual({ color: '#c0392b', width: 6 });
    expect(inkStyleOf(chosen, 'pen', HAND)).toEqual(DEFAULT_PEN);
    expect(inkStyleOf(chosen, 'highlighter', 'epson-1')).toEqual(DEFAULT_HIGHLIGHTER);
  });
});

describe('inkPath', () => {
  it('is a closed outline to be filled', () => {
    const path = inkPath(level, 4);
    expect(path.startsWith('M ')).toBe(true);
    expect(path.endsWith(' Z')).toBe(true);
  });

  it('is as wide as the pen for a mouse, which has no pressure of its own', () => {
    const ys = outline(inkPath(level, 6))
      .filter(([x]) => x > 150 && x < 250)
      .map(([, y]) => y);
    expect(Math.min(...ys)).toBeCloseTo(197, 0);
    expect(Math.max(...ys)).toBeCloseTo(203, 0);
    expect(NO_PRESSURE).toBe(0.5);
  });

  it('is thinner where a pen pressed lightly and wider where it pressed hard', () => {
    const spread = (pressure: number): number => {
      const points = level.map(([x, y]): InkPoint => [x, y, pressure]);
      const ys = outline(inkPath(points, 6))
        .filter(([x]) => x > 150 && x < 250)
        .map(([, y]) => y);
      return Math.max(...ys) - Math.min(...ys);
    };
    expect(spread(0.1)).toBeLessThan(spread(0.5));
    expect(spread(0.5)).toBeLessThan(spread(0.9));
  });

  it('runs the length of the stroke', () => {
    const xs = outline(inkPath(level, 4)).map(([x]) => x);
    expect(Math.min(...xs)).toBeCloseTo(98, 0);
    expect(Math.max(...xs)).toBeCloseTo(302, 0);
  });

  it('draws a dot for a single point', () => {
    const points = outline(inkPath([[100, 200, 0.5]], 6));
    expect(points.length).toBeGreaterThan(4);
    // A dot comes out a little wider than the pen, and stays close to where it was tapped.
    for (const [x, y] of points) expect(Math.hypot(x - 100, y - 200)).toBeLessThan(6);
  });

  it('gives the same outline for the same points every time', () => {
    expect(inkPath(level, 4)).toBe(inkPath(structuredClone(level), 4));
  });
});

describe('inkBounds', () => {
  it('covers the points and half the pen’s width beyond them', () => {
    expect(inkBounds(level, 4)).toEqual({ left: 98, top: 198, width: 204, height: 4 });
    expect(inkBounds([[10, 20, 0.5], [30, 5, 0.5]], 2)).toEqual({ left: 9, top: 4, width: 22, height: 17 });
  });

  // A stroke is as long as whoever sends it makes it, and a box worked out by
  // handing every point to Math.min at once runs out of room on the stack.
  it('is worked out for a stroke of a great many points', () => {
    const points = Array.from({ length: 200_000 }, (_, index): InkPoint => [index % 1000, Math.floor(index / 1000), 0.5]);
    expect(inkBounds(points, 2)).toEqual({ left: -1, top: -1, width: 1001, height: 201 });
  });
});

describe('pointsLeft', () => {
  /** What an eraser held still leaves of the level stroke. */
  const at = (x: number, y: number, radius: number, points = level, width = 4): InkPoint[][] | null => pointsLeft(points, width, [x, y], [x, y], radius);

  it('is the stroke as it was, said as null, when the eraser is beyond reach: to the side or past an end', () => {
    expect(at(150, 208, 5)).toBeNull();
    expect(at(310, 200, 5)).toBeNull();
    expect(at(90, 200, 5)).toBeNull();
    // Down past the end of the stroke, along it a little way off, and toward it, stopping short.
    expect(pointsLeft(level, 4, [320, 100], [320, 300], 5)).toBeNull();
    expect(pointsLeft(level, 4, [100, 215], [300, 215], 5)).toBeNull();
    expect(pointsLeft(level, 4, [200, 100], [200, 180], 5)).toBeNull();
  });

  it('takes out the part within reach, half the stroke’s width beyond the eraser’s own, and leaves a part each side', () => {
    // A circle of 6 on a stroke 4 wide clears 8 each way along it.
    expect(at(150, 200, 6)).toEqual([
      [[100, 200, 0.5], [142, 200, 0.5]],
      [[158, 200, 0.5], [200, 200, 0.5], [300, 200, 0.5]],
    ]);
  });

  it('cuts where the edge of the eraser meets the middle of the stroke, when it is held to one side', () => {
    // 6 below the stroke with a reach of 10: 8 each way along it.
    expect(at(150, 206, 8)).toEqual([
      [[100, 200, 0.5], [142, 200, 0.5]],
      [[158, 200, 0.5], [200, 200, 0.5], [300, 200, 0.5]],
    ]);
  });

  it('leaves one part when an end is rubbed out', () => {
    expect(at(100, 200, 6)).toEqual([[[108, 200, 0.5], [200, 200, 0.5], [300, 200, 0.5]]]);
    expect(at(302, 200, 6)).toEqual([[[100, 200, 0.5], [200, 200, 0.5], [294, 200, 0.5]]]);
  });

  it('leaves the rest of the stroke when what it takes ends exactly at one of the stroke’s points', () => {
    // A reach of 11.5 from the first point takes the first line whole, and none of the next.
    const bent: InkPoint[] = [[100, 100, 0.5], [111.5, 100, 0.5], [300, 100, 0.5]];
    expect(pointsLeft(bent, 3, [100, 100], [100, 100], 10)).toEqual([[[111.5, 100, 0.5], [300, 100, 0.5]]]);
    const longer: InkPoint[] = [[100, 100, 0.5], [111.5, 100, 0.5], [200, 100, 0.5], [300, 100, 0.5]];
    expect(pointsLeft(longer, 3, [100, 100], [100, 100], 10)).toEqual([[[111.5, 100, 0.5], [200, 100, 0.5], [300, 100, 0.5]]]);
    // And the other way about: what it takes begins exactly at a point.
    const back: InkPoint[] = [[300, 100, 0.5], [111.5, 100, 0.5], [100, 100, 0.5]];
    expect(pointsLeft(back, 3, [100, 100], [100, 100], 10)).toEqual([[[300, 100, 0.5], [111.5, 100, 0.5]]]);
  });

  it('takes a point of the stroke with the part round it, and cuts in the lines either side', () => {
    expect(at(200, 200, 6)).toEqual([
      [[100, 200, 0.5], [192, 200, 0.5]],
      [[208, 200, 0.5], [300, 200, 0.5]],
    ]);
  });

  it('takes out what the eraser crossed between two reports of where it was', () => {
    // Straight down through the stroke, starting and ending well clear of it, either way.
    const crossed = [
      [[100, 200, 0.5], [197, 200, 0.5]],
      [[203, 200, 0.5], [300, 200, 0.5]],
    ];
    expect(pointsLeft(level, 4, [200, 100], [200, 300], 1)).toEqual(crossed);
    expect(pointsLeft(level, 4, [200, 300], [200, 100], 1)).toEqual(crossed);
  });

  it('takes out all it ran along, and leaves nothing of a stroke it ran the length of', () => {
    expect(pointsLeft(level, 4, [150, 206], [250, 206], 8)).toEqual([
      [[100, 200, 0.5], [142, 200, 0.5]],
      [[258, 200, 0.5], [300, 200, 0.5]],
    ]);
    expect(pointsLeft(level, 4, [100, 206], [300, 206], 5)).toEqual([]);
  });

  it('cuts a slanting stroke where it goes into the eraser’s reach and where it comes out', () => {
    const slanting: InkPoint[] = [[0, 0, 0.5], [30, 40, 0.5]];
    // Reach 5 about the middle, (15, 20): a tenth of the way along each side.
    expect(pointsLeft(slanting, 2, [15, 20], [15, 20], 4)).toEqual([
      [[0, 0, 0.5], [12, 16, 0.5]],
      [[18, 24, 0.5], [30, 40, 0.5]],
    ]);
  });

  it('gives a new end the pressure the pen had there, between the points either side', () => {
    const pressed: InkPoint[] = [[0, 0, 0.2], [100, 0, 0.6]];
    expect(pointsLeft(pressed, 2, [50, 0], [50, 0], 24)).toEqual([
      [[0, 0, 0.2], [25, 0, 0.3]],
      [[75, 0, 0.5], [100, 0, 0.6]],
    ]);
  });

  it('puts a new end on the hundredths', () => {
    const [before, after] = pointsLeft([[0, 0, 0.5], [100, 0, 0.5]], 2, [50, 2], [50, 2], 3)!;
    // Reach 4, 2 off the line: the cut is the square root of 12 each way.
    expect(before!.at(-1)).toEqual([46.54, 0, 0.5]);
    expect(after![0]).toEqual([53.46, 0, 0.5]);
  });

  it('leaves no part that has no length', () => {
    // The first point is just in reach, and so is all of the stroke up to a thousandth short of the second.
    expect(pointsLeft([[0, 0, 0.5], [10, 0, 0.5], [20, 0, 0.5]], 2, [0, 0], [0, 0], 8.999)).toEqual([[[10, 0, 0.5], [20, 0, 0.5]]]);
  });

  it('says a stroke is as it was when all that is in reach is less than a hundredth of it', () => {
    // What is in reach is too short to move the end on the hundredths.
    expect(pointsLeft([[0, 0, 0.5], [10, 0, 0.5]], 2, [-4.002, 0], [-4.002, 0], 3.005)).toBeNull();
  });

  it('takes a dot whole, or leaves it', () => {
    const dot: InkPoint[] = [[100, 200, 0.5]];
    expect(at(103, 200, 2, dot)).toEqual([]);
    expect(at(110, 200, 2, dot)).toBeNull();
    expect(pointsLeft(dot, 4, [100, 150], [100, 250], 1)).toEqual([]);
    expect(pointsLeft(dot, 4, [120, 150], [120, 250], 1)).toBeNull();
  });

  it('takes two points in one place as it takes a dot', () => {
    const twice: InkPoint[] = [[100, 200, 0.5], [100, 200, 0.5]];
    expect(at(103, 200, 2, twice)).toEqual([]);
    expect(at(110, 200, 2, twice)).toBeNull();
  });

  it('is as it was for no points at all', () => {
    expect(pointsLeft([], 4, [0, 0], [0, 0], 100)).toBeNull();
  });

  it('does not alter the points it is given', () => {
    const points = structuredClone(level);
    at(150, 200, 6, points);
    expect(points).toEqual(level);
  });
});

describe('pointsLeft, for strokes and rubs made at random', () => {
  /** Numbers from 0 up to 1 that are the same every run. */
  function numbers(seed: number): () => number {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** How far a place is from the line between two others. */
  function farFrom(p: readonly number[], a: readonly number[], b: readonly number[]): number {
    const [dx, dy] = [b[0]! - a[0]!, b[1]! - a[1]!];
    const lengthSquared = dx * dx + dy * dy;
    const along = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((p[0]! - a[0]!) * dx + (p[1]! - a[1]!) * dy) / lengthSquared));
    return Math.hypot(p[0]! - (a[0]! + along * dx), p[1]! - (a[1]! + along * dy));
  }

  /** Places all the way along runs of points, 40 to each line between two points. */
  function* placesAlong(runs: readonly InkPoint[][]): Generator<[number, number]> {
    for (const run of runs) {
      for (let i = 1; i < run.length; i++) {
        const [a, b] = [run[i - 1]!, run[i]!];
        for (let step = 0; step <= 40; step++) yield [a[0] + ((b[0] - a[0]) * step) / 40, a[1] + ((b[1] - a[1]) * step) / 40];
      }
    }
  }

  /** How far a place is from the nearest of some runs of points. */
  const farFromRuns = (place: readonly number[], runs: readonly InkPoint[][]): number =>
    Math.min(Infinity, ...runs.flatMap((run) => run.slice(1).map((b, index) => farFrom(place, run[index]!, b))));

  // A new end is put on the hundredths, which moves it less than a hundredth, and the line to it with it.
  const ROUNDING = 0.02;

  it('takes nothing that is out of the eraser’s reach, and leaves nothing that is within it, but for rounding', () => {
    const next = numbers(20261219);
    const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)]!;
    for (let go = 0; go < 3000; go++) {
      // Short lines and long ones, some exactly as long as the eraser reaches.
      const spread = pick([20, 60, 200]);
      const origin = [100 + next() * 100, 100 + next() * 100] as const;
      const place = (): [number, number] => [origin[0] + (next() - 0.5) * spread, origin[1] + (next() - 0.5) * spread];
      const points: InkPoint[] = Array.from({ length: 2 + Math.floor(next() * 6) }, () => {
        const [x, y] = place();
        return [Math.round(x * 100) / 100, Math.round(y * 100) / 100, 0.5];
      });
      const width = pick([1.5, 3, 6, 14, 20, 28]);
      const radius = pick([4, 10, 24]);
      const reach = width / 2 + radius;
      // An eraser held still as often as not, and on one of the stroke's own points now and then.
      const from: [number, number] = next() < 0.3 ? [pick(points)[0], pick(points)[1]] : place();
      const to: [number, number] = next() < 0.4 ? from : place();
      // Now and then the stroke goes on, straight out from the eraser, through a point that is exactly as far off as the eraser reaches.
      if (next() < 0.3) {
        const [ax, ay] = pick([[1, 0], [-1, 0], [0, 1], [0, -1]] as const);
        const out = (far: number): InkPoint => [Math.round((from[0] + ax * far) * 100) / 100, Math.round((from[1] + ay * far) * 100) / 100, 0.5];
        const outward = [out(next() * reach), out(reach), out(reach + 20 + next() * 50), out(reach + 90)];
        points.splice(0, points.length, ...(next() < 0.5 ? outward : outward.reverse()));
      }

      const left = pointsLeft(points, width, from, to, radius) ?? [points];
      const about = JSON.stringify({ points, width, from, to, radius });
      for (const was of placesAlong([points])) {
        if (farFrom(was, from, to) > reach + ROUNDING && farFromRuns(was, left) > ROUNDING) {
          throw new Error(`Out of reach at ${was.join(', ')} and taken all the same: ${about}`);
        }
      }
      for (const is of placesAlong(left)) {
        if (farFrom(is, from, to) < reach - ROUNDING) throw new Error(`Within reach at ${is.join(', ')} and left all the same: ${about}`);
      }
    }
  });

  it('leaves what a pass of the eraser left exactly as it is when the same pass is made again', () => {
    const next = numbers(4);
    const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)]!;
    for (let go = 0; go < 3000; go++) {
      const spread = pick([20, 60, 200]);
      const place = (): [number, number] => [150 + (next() - 0.5) * spread, 150 + (next() - 0.5) * spread];
      const points: InkPoint[] = Array.from({ length: 2 + Math.floor(next() * 6) }, () => {
        const [x, y] = place();
        return [Math.round(x * 100) / 100, Math.round(y * 100) / 100, 0.5];
      });
      const width = pick([1.5, 3, 6, 14, 20, 28]);
      const radius = pick([4, 10, 24]);
      const from = place();
      // Often along the stroke's own first line, a little to one side: a new end there is moved a long way by a little.
      const to: [number, number] = next() < 0.4 ? from : next() < 0.5 ? [from[0] + points[1]![0] - points[0]![0], from[1] + points[1]![1] - points[0]![1] + next() * 0.2] : place();
      // Turned as often as not: a part of a turned stroke is set down on the hundredths again, which is another matter, below.
      const stroke: InkObject = { id: 'o1', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width, points, ...(next() < 0.5 ? { rotation: Math.round(next() * 360) } : {}) };
      const about = JSON.stringify({ stroke, from, to, radius });

      const once = inkRubbed(stroke, [points], from, to, radius);
      if (inkRubbed(stroke, once, from, to, radius) !== once) throw new Error(`The same pass again, before the eraser lifts, took more: ${about}`);
      // And once the eraser has lifted, and each part is a stroke of its own.
      for (const part of once) {
        const piece: InkObject = { ...stroke, points: pieceOf(stroke, part) };
        const left = [piece.points];
        const again = inkRubbed(piece, left, from, to, radius);
        if (again === left) continue;
        // Only a part of a turned stroke can lose more, and only what the eraser does reach, as the part is drawn now.
        if (stroke.rotation === undefined) throw new Error(`The same pass again, on a part left as a stroke of its own, took more: ${about}`);
        const middle = inkMiddle(piece.points);
        const [start, end] = [turnedAbout(from, middle, -stroke.rotation), turnedAbout(to, middle, -stroke.rotation)];
        for (const was of placesAlong(left)) {
          if (farFromRuns(was, [...again]) > ROUNDING && farFrom(was, start, end) > width / 2 + radius + ROUNDING) {
            throw new Error(`The same pass again took what is out of reach from a part of a turned stroke: ${about}`);
          }
        }
      }
    }
  });

  it('can take a little more of a part of a turned stroke when the same pass is made again after the eraser has lifted, and then no more', () => {
    // A stroke turned 225.43 degrees, and a pass nearly alongside its second line.
    const stroke: InkObject = { id: 'o1', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 20, rotation: 225.43, points: [[238.72, 312.11, 0.5], [316.71, 310.6, 0.5], [394.7, 312.35, 0.5]] };
    const from: [number, number] = [345.2208, 318.6015];
    const to: [number, number] = [319.4445, 296.5518];
    const lengthOf = (runs: readonly InkPoint[][]): number => runs.reduce((sum, run) => sum + run.slice(1).reduce((along, b, index) => along + Math.hypot(b[0] - run[index]![0], b[1] - run[index]![1]), 0), 0);
    /** The same pass over strokes, each left as the strokes its parts become. */
    const pass = (strokes: InkObject[]): InkObject[] => strokes.flatMap((each) => inkRubbed(each, [each.points], from, to, 4).map((part) => ({ ...each, points: pieceOf(each, part) })));
    const inkIn = (strokes: InkObject[]): number => lengthOf(strokes.map((each) => each.points));

    const once = pass([stroke]);
    const twice = pass(once);
    // The first part's end was within reach by less than is taken, until the part was set down on the hundredths, a hair nearer.
    expect(inkIn(once) - inkIn(twice)).toBeGreaterThan(0.1);
    expect(inkIn(once) - inkIn(twice)).toBeLessThan(0.5);
    expect(inkIn(pass(twice))).toBe(inkIn(twice));
  });
});

describe('moving objects', () => {
  const [text, shape, ink] = sampleLesson().pages[0]!.objects as [LessonObject, LessonObject, InkObject];

  it('finds where each kind of object is', () => {
    expect(positionOf(text)).toEqual([72, 140]);
    expect(positionOf(shape)).toEqual([72, 100]);
    expect(positionOf(ink)).toEqual([100, 200]);
    expect(positionOf({ id: 'o9', type: 'sticker', layer: 'base', z: 0 })).toBeNull();
  });

  it('moves a text box or a shape by its x and y', () => {
    expect(movePatch(text, 10, -5)).toEqual({ x: 82, y: 135 });
    expect(movePatch(shape, 0.004, 0)).toEqual({ x: 72, y: 100 });
  });

  it('moves ink by moving every point, and leaves the pressure alone', () => {
    expect(movePatch(ink, 10, -5)).toEqual({
      points: [
        [110, 195, 0.5],
        [114, 198, 0.6],
      ],
    });
    // The stroke itself is not touched: undo needs the old points.
    expect(ink.points).toEqual([
      [100, 200, 0.5],
      [104, 203, 0.6],
    ]);
  });

  it('cannot move a kind of object it does not know', () => {
    expect(movePatch({ id: 'o9', type: 'sticker', layer: 'base', z: 0 }, 1, 1)).toBeNull();
  });
});

describe('addPenPoint', () => {
  const page = [612, 792] as const;

  it('adds each place the pen has been, stored as an ink point', () => {
    const points: InkPoint[] = [];
    addPenPoint(points, [100.123456, 200.987654], 0.5, page);
    addPenPoint(points, [110, 205], 0.8, page);
    expect(points).toEqual([
      [100.12, 200.99, 0.5],
      [110, 205, 0.8],
    ]);
  });

  it('leaves out a place the same as the last, however hard the pen pressed', () => {
    const points: InkPoint[] = [];
    addPenPoint(points, [100, 200], 0.5, page);
    addPenPoint(points, [100.001, 200.002], 0.9, page);
    addPenPoint(points, [100, 201], 0.5, page);
    addPenPoint(points, [100, 200], 0.5, page);
    expect(points).toEqual([
      [100, 200, 0.5],
      [100, 201, 0.5],
      [100, 200, 0.5],
    ]);
  });

  it('keeps the stroke on the page', () => {
    const points: InkPoint[] = [];
    addPenPoint(points, [-20, 400], 0.5, page);
    addPenPoint(points, [700, 900], 0.5, page);
    expect(points).toEqual([
      [0, 400, 0.5],
      [612, 792, 0.5],
    ]);
  });
});

describe('rubbing out part of a stroke of ink', () => {
  const stroke: InkObject = { id: 'o1', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 4, points: level };

  it('gives back the very parts it was given when the eraser touches none of them', () => {
    const left = [stroke.points];
    expect(inkRubbed(stroke, left, [150, 250], [160, 250], 6)).toBe(left);
  });

  it('rubs out of what an earlier pass left, so that a rub is many passes one after another', () => {
    const once = inkRubbed(stroke, [stroke.points], [150, 200], [150, 200], 6);
    const twice = inkRubbed(stroke, once, [250, 200], [250, 200], 6);
    expect(twice).toEqual([
      [[100, 200, 0.5], [142, 200, 0.5]],
      [[158, 200, 0.5], [200, 200, 0.5], [242, 200, 0.5]],
      [[258, 200, 0.5], [300, 200, 0.5]],
    ]);
    // The part the second pass did not touch is the very one the first left.
    expect(twice[0]).toBe(once[0]);
  });

  it('leaves no parts of a stroke rubbed out bit by bit', () => {
    let left: readonly InkPoint[][] = [stroke.points];
    for (let x = 90; x <= 310; x += 5) left = inkRubbed(stroke, left, [x, 200], [x, 200], 6);
    expect(left).toEqual([]);
  });

  describe('that is turned', () => {
    /** Level from (100, 200) to (300, 200), then turned a quarter turn about its middle, (200, 200): it stands from (200, 100) to (200, 300). */
    const turned: InkObject = { ...stroke, points: [[100, 200, 0.5], [300, 200, 0.5]], rotation: 90 };

    it('goes by where the stroke is drawn, not where its points were put down', () => {
      const left = [turned.points];
      // Across where it lay before it was turned.
      expect(inkRubbed(turned, left, [120, 190], [120, 210], 1)).toBe(left);
      // Across where it now stands, a fifth of the way down it. The parts are in the points' own frame.
      expect(inkRubbed(turned, left, [190, 140], [210, 140], 1)).toEqual([
        [[100, 200, 0.5], [137, 200, 0.5]],
        [[143, 200, 0.5], [300, 200, 0.5]],
      ]);
    });

    it('is in the middle of the box round its points that it turns', () => {
      expect(inkMiddle([[100, 200, 0.5], [300, 260, 0.5], [120, 180, 0.5]])).toEqual([200, 220]);
    });

    it('makes a part into a stroke that is drawn where the part was: turned as far, about a middle of its own', () => {
      // The top part, as it stands: from (200, 100) to (200, 137). Its own middle is (200, 118.5).
      const points = pieceOf(turned, [[100, 200, 0.5], [137, 200, 0.5]]);
      expect(points).toEqual([[181.5, 118.5, 0.5], [218.5, 118.5, 0.5]]);
      const middle = inkMiddle(points);
      expect(turnedAbout([181.5, 118.5], middle, 90)).toEqual([200, 100]);
      expect(turnedAbout([218.5, 118.5], middle, 90)).toEqual([200, 137]);
    });

    it('moves a part by whole hundredths, so that it keeps its shape, and is drawn within half a hundredth each way of where it was', () => {
      const slanted: InkObject = { ...stroke, points: [[100, 200, 0.5], [163.37, 241.11, 0.7], [300, 260, 0.5]], rotation: 33 };
      const run: InkPoint[] = [[120.55, 213.33, 0.5], [163.37, 241.11, 0.7], [200.01, 246.17, 0.6]];
      const points = pieceOf(slanted, run);
      const [dx, dy] = [points[0]![0] - run[0]![0], points[0]![1] - run[0]![1]];
      points.forEach((point, index) => {
        expect(point[0]).toBeCloseTo(run[index]![0] + dx, 9);
        expect(point[1]).toBeCloseTo(run[index]![1] + dy, 9);
        expect(point[2]).toBe(run[index]![2]);
        expect(toHundredths(point[0])).toBe(point[0]);
        expect(toHundredths(point[1])).toBe(point[1]);
        const [wasX, wasY] = turnedAbout([run[index]![0], run[index]![1]], inkMiddle(slanted.points), 33);
        const [isX, isY] = turnedAbout([point[0], point[1]], inkMiddle(points), 33);
        expect(Math.abs(isX - wasX)).toBeLessThanOrEqual(0.005 + 1e-9);
        expect(Math.abs(isY - wasY)).toBeLessThanOrEqual(0.005 + 1e-9);
      });
    });
  });

  it('makes a part of a stroke that is not turned into a stroke with the very points of the part', () => {
    const run: InkPoint[] = [[100, 200, 0.5], [142, 200, 0.5]];
    expect(pieceOf(stroke, run)).toBe(run);
    expect(pieceOf({ ...stroke, rotation: 0 }, run)).toBe(run);
  });
});

describe('the eraser’s sizes', () => {
  it('are three, and it starts on one of them', () => {
    expect(ERASER_SIZES.map((size) => size.name)).toEqual(['Small', 'Medium', 'Large']);
    expect(ERASER_SIZES.map((size) => size.value)).toContain(DEFAULT_ERASER);
  });

  it('are each bigger than the last', () => {
    const values = ERASER_SIZES.map((size) => size.value);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(new Set(values).size).toBe(3);
  });

  it('are the only ones: any other is refused, with the ones there are', () => {
    for (const { value } of ERASER_SIZES) expect(eraserRefused(value)).toBeNull();
    for (const size of [0, 7, -4, '10', null, undefined]) expect(eraserRefused(size)).toBe('size must be one of the eraser’s sizes: 4 (Small), 10 (Medium), 24 (Large).');
  });
});

describe('penRefused', () => {
  it('refuses none of the colours and widths the pen is offered in', () => {
    expect(penRefused(DEFAULT_PEN)).toBeNull();
    expect(penRefused({})).toBeNull();
    for (const { value } of PEN_COLOURS) expect(penRefused({ color: value })).toBeNull();
    for (const { value } of PEN_WIDTHS) expect(penRefused({ width: value })).toBeNull();
  });

  it('refuses any other colour, the highlighter’s among them, and says which the pen has', () => {
    const colours = "color must be one of the pen's colours: #1c2530 (Black), #c0392b (Red), #0b6e8f (Blue), #1e7b34 (Green).";
    for (const color of ['#6b3fa0', '#C0392B', '#ffd60a', '#ffd60a80', 'red', null]) expect(penRefused({ color })).toBe(colours);
  });

  it('refuses any other width, and says which the pen has', () => {
    const widths = "width must be one of the pen's widths: 1.5 (Fine), 3 (Medium), 6 (Thick), 14 (Marker).";
    for (const width of [2, 77, 0, -3, '3', null]) expect(penRefused({ width })).toBe(widths);
  });

  it('holds the highlighter to its own colours and widths, and says which those are', () => {
    expect(penRefused(DEFAULT_HIGHLIGHTER, 'highlighter')).toBeNull();
    expect(penRefused({}, 'highlighter')).toBeNull();
    for (const { value } of HIGHLIGHTER_COLOURS) expect(penRefused({ color: value }, 'highlighter')).toBeNull();
    for (const { value } of HIGHLIGHTER_WIDTHS) expect(penRefused({ width: value }, 'highlighter')).toBeNull();
    const colours = "color must be one of the highlighter's colours: #ffd60a80 (Yellow), #5fd35f80 (Green), #ff6fb580 (Pink), #4fb3ff80 (Blue).";
    for (const color of ['#1c2530', '#ffd60a', '#FFD60A80', null]) expect(penRefused({ color }, 'highlighter')).toBe(colours);
    const widths = "width must be one of the highlighter's widths: 14 (Narrow), 20 (Medium), 28 (Wide).";
    for (const width of [3, 6, 16, '20', null]) expect(penRefused({ width }, 'highlighter')).toBe(widths);
  });
});
