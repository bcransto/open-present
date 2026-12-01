import { describe, expect, it } from 'vitest';
import { validateObject } from '../../../src/format';
import type { ShapeObject } from '../../../src/format';
import {
  DEFAULT_SHAPE_STYLE,
  clampToPage,
  isInvisibleShape,
  isTooSmallToDraw,
  labelColourOn,
  shapeBounds,
  shapeFromDrag,
  shapeStyleOf,
} from '../../../src/model';
import { sampleLesson } from '../../helpers/sample';

describe('shapeFromDrag', () => {
  it('makes a rectangle the box between the two corners, whichever way it was dragged', () => {
    const box = { x: 100, y: 200, width: 60, height: 40 };
    expect(shapeFromDrag('rect', [100, 200], [160, 240])).toEqual(box);
    expect(shapeFromDrag('rect', [160, 240], [100, 200])).toEqual(box);
    expect(shapeFromDrag('rect', [160, 200], [100, 240])).toEqual(box);
    expect(shapeFromDrag('ellipse', [100, 240], [160, 200])).toEqual(box);
  });

  it('keeps a line’s direction: it starts where the drag started', () => {
    expect(shapeFromDrag('line', [100, 200], [160, 240])).toEqual({ x: 100, y: 200, width: 60, height: 40 });
    expect(shapeFromDrag('line', [160, 240], [100, 200])).toEqual({ x: 160, y: 240, width: -60, height: -40 });
  });

  it('with Shift, makes a rectangle square and an ellipse round, on the longer side', () => {
    expect(shapeFromDrag('rect', [100, 100], [180, 130], true)).toEqual({ x: 100, y: 100, width: 80, height: 80 });
    expect(shapeFromDrag('ellipse', [100, 100], [130, 180], true)).toEqual({ x: 100, y: 100, width: 80, height: 80 });
  });

  it('with Shift, grows the square toward the pointer', () => {
    expect(shapeFromDrag('rect', [100, 100], [20, 70], true)).toEqual({ x: 20, y: 20, width: 80, height: 80 });
  });

  it('with Shift, snaps a line to the nearest 45 degrees and keeps its length', () => {
    // Eleven degrees above level snaps to level.
    const level = shapeFromDrag('line', [100, 100], [200, 80], true);
    expect(level.width).toBeCloseTo(Math.hypot(100, 20), 2);
    expect(Math.abs(level.height)).toBe(0);

    // Forty-three degrees snaps to the diagonal, not to level.
    const steep = shapeFromDrag('line', [100, 100], [200, 8], true);
    expect(steep.width).toBeCloseTo(-steep.height, 5);

    const upright = shapeFromDrag('line', [100, 100], [95, 0], true);
    expect(upright.width).toBeCloseTo(0, 5);
    expect(upright.height).toBeCloseTo(-100.12, 2);

    const diagonal = shapeFromDrag('line', [0, 0], [100, 90], true);
    expect(diagonal.width).toBeCloseTo(diagonal.height, 5);
    expect(Math.hypot(diagonal.width, diagonal.height)).toBeCloseTo(Math.hypot(100, 90), 1);
  });

  it('makes shapes the format accepts', () => {
    for (const kind of ['rect', 'ellipse', 'line'] as const) {
      const shape: ShapeObject = {
        id: 'o9',
        type: 'shape',
        layer: 'middle',
        z: 0,
        ...DEFAULT_SHAPE_STYLE,
        shape: kind,
        ...shapeFromDrag(kind, [160, 240], [100, 200]),
      };
      expect(validateObject(shape), kind).toMatchObject({ ok: true });
    }
  });
});

describe('isTooSmallToDraw', () => {
  it('is true only when the drag barely moved in both directions', () => {
    expect(isTooSmallToDraw({ x: 0, y: 0, width: 1, height: 2 })).toBe(true);
    expect(isTooSmallToDraw({ x: 0, y: 0, width: -2, height: -1 })).toBe(true);
    expect(isTooSmallToDraw({ x: 0, y: 0, width: 0, height: 0 })).toBe(true);
  });

  it('lets a level or upright line through', () => {
    expect(isTooSmallToDraw({ x: 0, y: 0, width: 80, height: 0 })).toBe(false);
    expect(isTooSmallToDraw({ x: 0, y: 0, width: 0, height: -80 })).toBe(false);
  });
});

describe('shapeBounds', () => {
  it('is the shape’s own box for a rectangle', () => {
    expect(shapeBounds({ x: 10, y: 20, width: 30, height: 40 })).toEqual({ left: 10, top: 20, width: 30, height: 40 });
  });

  it('covers a line that runs up and to the left', () => {
    expect(shapeBounds({ x: 160, y: 240, width: -60, height: -40 })).toEqual({ left: 100, top: 200, width: 60, height: 40 });
  });
});

describe('clampToPage', () => {
  it('keeps a point within the page, edges included', () => {
    expect(clampToPage([300, 400], [612, 792])).toEqual([300, 400]);
    expect(clampToPage([-5, 900], [612, 792])).toEqual([0, 792]);
    expect(clampToPage([700, -1], [612, 792])).toEqual([612, 0]);
  });
});

describe('shape style', () => {
  it('is read from a shape, and nothing else is', () => {
    const shape = sampleLesson().pages[0]!.objects[1] as ShapeObject;
    expect(shapeStyleOf(shape)).toEqual({ shape: 'rect', fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1 });
  });
});

describe('isInvisibleShape', () => {
  const base = { shape: 'rect', fill: null, stroke: null, strokeWidth: 2 } as const;

  it('is true with no fill, no outline and no label', () => {
    expect(isInvisibleShape(base)).toBe(true);
    expect(isInvisibleShape({ ...base, stroke: '#000000', strokeWidth: 0 })).toBe(true);
    expect(isInvisibleShape({ ...base, label: '' })).toBe(true);
  });

  it('is false once there is a fill, an outline or a label', () => {
    expect(isInvisibleShape({ ...base, fill: '#ffffff' })).toBe(false);
    expect(isInvisibleShape({ ...base, stroke: '#000000' })).toBe(false);
    expect(isInvisibleShape({ ...base, label: 'Reveal' })).toBe(false);
  });

  it('counts only the outline for a line, which has no fill or label to show', () => {
    expect(isInvisibleShape({ ...base, shape: 'line', fill: '#ffffff', label: 'x' })).toBe(true);
    expect(isInvisibleShape({ ...base, shape: 'line', stroke: '#000000' })).toBe(false);
  });
});

describe('labelColourOn', () => {
  it('is dark ink on pale fills and on no fill', () => {
    expect(labelColourOn(null)).toBe('#1c2530');
    expect(labelColourOn('#ffffff')).toBe('#1c2530');
    expect(labelColourOn('#d6ecf3')).toBe('#1c2530');
    expect(labelColourOn('#fdf0c4')).toBe('#1c2530');
  });

  it('is white on dark fills', () => {
    expect(labelColourOn('#1c2530')).toBe('#ffffff');
    expect(labelColourOn('#0b6e8f')).toBe('#ffffff');
    expect(labelColourOn('#c0392b')).toBe('#ffffff');
    expect(labelColourOn('#000000ff')).toBe('#ffffff');
  });
});
