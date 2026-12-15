import { describe, expect, it } from 'vitest';
import { validateObject } from '../../../src/format';
import type { InkObject, InkPoint, LessonObject } from '../../../src/format';
import {
  DEFAULT_PEN,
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
  inkTouched,
  strokeTouches,
} from '../../../src/model';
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

describe('the pen’s presets', () => {
  it('start on one of the preset colours and widths', () => {
    expect(PEN_COLOURS.map((colour) => colour.value)).toContain(DEFAULT_PEN.color);
    expect(PEN_WIDTHS.map((width) => width.value)).toContain(DEFAULT_PEN.width);
  });

  it('all make ink the format accepts, the see-through highlighter included', () => {
    for (const colour of PEN_COLOURS) {
      for (const width of PEN_WIDTHS) {
        for (const layer of ['upper', 'class'] as const) {
          const stroke: InkObject = { id: 'o1', type: 'ink', layer, z: 0, color: colour.value, width: width.value, points: level };
          expect(validateObject(stroke), `${colour.name} ${width.name} on ${layer}`).toMatchObject({ ok: true });
        }
      }
    }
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
});

describe('strokeTouches', () => {
  /** An eraser that has not moved. */
  const at = (x: number, y: number, radius: number, points = level, width = 4): boolean =>
    strokeTouches(points, width, [x, y], [x, y], radius);

  it('is true on the stroke, and within reach of it', () => {
    expect(at(200, 200, 0)).toBe(true);
    expect(at(150, 201.9, 0)).toBe(true);
    expect(at(150, 206, 5)).toBe(true);
  });

  it('is false beyond reach, to the side or past an end', () => {
    expect(at(150, 208, 5)).toBe(false);
    expect(at(310, 200, 5)).toBe(false);
    expect(at(90, 200, 5)).toBe(false);
  });

  it('measures to the line between points, not just to the points', () => {
    const long: InkPoint[] = [[0, 0, 0.5], [1000, 0, 0.5]];
    expect(at(500, 3, 3, long, 2)).toBe(true);
  });

  it('catches a stroke the eraser crossed between two reports of where it was', () => {
    // Straight down through the stroke, starting and ending well clear of it.
    expect(strokeTouches(level, 4, [200, 100], [200, 300], 1)).toBe(true);
    expect(strokeTouches(level, 4, [200, 300], [200, 100], 1)).toBe(true);
    // A slanting pass that crosses it.
    expect(strokeTouches(level, 4, [120, 150], [280, 250], 1)).toBe(true);
  });

  it('does not catch a stroke the eraser passed beside', () => {
    // Down past the end of the stroke.
    expect(strokeTouches(level, 4, [320, 100], [320, 300], 5)).toBe(false);
    // Along it, a little way off.
    expect(strokeTouches(level, 4, [100, 215], [300, 215], 5)).toBe(false);
    // Toward it, stopping short.
    expect(strokeTouches(level, 4, [200, 100], [200, 180], 5)).toBe(false);
  });

  it('catches a stroke the eraser ran along within reach', () => {
    expect(strokeTouches(level, 4, [100, 206], [300, 206], 5)).toBe(true);
  });

  it('works for a dot', () => {
    const dot: InkPoint[] = [[100, 200, 0.5]];
    expect(at(103, 200, 2, dot)).toBe(true);
    expect(at(110, 200, 2, dot)).toBe(false);
    expect(strokeTouches(dot, 4, [100, 150], [100, 250], 1)).toBe(true);
    expect(strokeTouches(dot, 4, [120, 150], [120, 250], 1)).toBe(false);
  });

  it('is false for no points at all', () => {
    expect(strokeTouches([], 4, [0, 0], [0, 0], 100)).toBe(false);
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

describe('rubbing out a turned stroke', () => {
  /** Level from (100, 200) to (300, 200), then turned a quarter turn about its middle, (200, 200): it stands from (200, 100) to (200, 300). */
  const stroke: InkObject = { id: 'o1', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 4, points: [[100, 200, 0.5], [300, 200, 0.5]], rotation: 90 };

  it('goes by where the stroke is drawn, not where its points were put down', () => {
    // Across where it now stands.
    expect(inkTouched(stroke, [190, 120], [210, 120], 1)).toBe(true);
    // Across where it lay before it was turned.
    expect(inkTouched(stroke, [120, 190], [120, 210], 1)).toBe(false);
    // An eraser held still on its top end.
    expect(inkTouched(stroke, [200, 101], [200, 101], 1)).toBe(true);
  });

  it('is as it always was for a stroke that is not turned', () => {
    const level: InkObject = { ...stroke, rotation: undefined };
    expect(inkTouched(level, [120, 190], [120, 210], 1)).toBe(true);
    expect(inkTouched(level, [190, 120], [210, 120], 1)).toBe(false);
  });

  it('is in the middle of the box round its points that it turns', () => {
    expect(inkMiddle([[100, 200, 0.5], [300, 260, 0.5], [120, 180, 0.5]])).toEqual([200, 220]);
  });
});

describe('penRefused', () => {
  it('refuses none of the colours and widths the pen is offered in', () => {
    expect(penRefused(DEFAULT_PEN)).toBeNull();
    expect(penRefused({})).toBeNull();
    for (const { value } of PEN_COLOURS) expect(penRefused({ color: value })).toBeNull();
    for (const { value } of PEN_WIDTHS) expect(penRefused({ width: value })).toBeNull();
  });

  it('refuses any other colour, and says which the pen has', () => {
    const colours = "color must be one of the pen's colours: #1c2530 (Black), #c0392b (Red), #0b6e8f (Blue), #1e7b34 (Green), #ffd60a80 (Highlighter).";
    for (const color of ['#6b3fa0', '#C0392B', '#ffd60a', 'red', null]) expect(penRefused({ color })).toBe(colours);
  });

  it('refuses any other width, and says which the pen has', () => {
    const widths = "width must be one of the pen's widths: 1.5 (Fine), 3 (Medium), 6 (Thick), 14 (Marker).";
    for (const width of [2, 77, 0, -3, '3', null]) expect(penRefused({ width })).toBe(widths);
  });
});
