import { describe, expect, it } from 'vitest';
import { validateObject } from '../../../src/format';
import type { ShapeObject } from '../../../src/format';
import {
  DEFAULT_PAINT,
  DEFAULT_SHAPE_STYLE,
  OUTLINE_WIDTH_STEP,
  WIDEST_OUTLINE,
  NARROWEST_OUTLINE,
  clampToPage,
  isInvisibleShape,
  isTooSmallToDraw,
  labelColourOn,
  labelRefused,
  outlineWidthFrom,
  paintRefused,
  shapeBounds,
  shapeFromDrag,
} from '../../../src/model';

/** The whole of a Letter page, as room to draw in. */
const PAGE = { left: 0, top: 0, width: 612, height: 792 };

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

  it('with Shift and room to keep to, makes the square no bigger than there is room for from where the drag started', () => {
    // 62 of room below, and 50 to the left.
    expect(shapeFromDrag('rect', [100, 730], [400, 760], true, PAGE)).toEqual({ x: 100, y: 730, width: 62, height: 62 });
    expect(shapeFromDrag('ellipse', [50, 300], [-200, 310], true, PAGE)).toEqual({ x: 0, y: 300, width: 50, height: 50 });
    // Room to spare changes nothing.
    expect(shapeFromDrag('rect', [100, 100], [180, 130], true, PAGE)).toEqual({ x: 100, y: 100, width: 80, height: 80 });
  });

  it('with Shift and room that runs past the page, as there is while preparing, makes the square or the line as big as that room allows', () => {
    // A page's width clear of a page 612 by 792, every way.
    const reach = { left: -612, top: -792, width: 1836, height: 2376 };
    expect(shapeFromDrag('rect', [100, 730], [400, 760], true, reach)).toEqual({ x: 100, y: 730, width: 300, height: 300 });
    // 712 of room to the left of 100, and plenty below.
    expect(shapeFromDrag('ellipse', [100, 300], [-2000, 310], true, reach)).toEqual({ x: -612, y: 300, width: 712, height: 712 });
    expect(shapeFromDrag('line', [500, 100], [900, 100], true, reach)).toEqual({ x: 500, y: 100, width: 400, height: 0 });
    // Up to the left at 45 degrees from (100, 100): it leaves the room 712 along, at the left.
    expect(shapeFromDrag('line', [100, 100], [-1900, -1900], true, reach)).toEqual({ x: 100, y: 100, width: -712, height: -712 });
  });

  it('with Shift and room to keep to, stops a line where it leaves the room, without turning it', () => {
    // Down to the right at 45 degrees from 20 above the bottom: it stops 20 along and 20 down.
    expect(shapeFromDrag('line', [100, 772], [300, 960], true, PAGE)).toEqual({ x: 100, y: 772, width: 20, height: 20 });
    // Level, off the right.
    expect(shapeFromDrag('line', [500, 100], [900, 104], true, PAGE)).toEqual({ x: 500, y: 100, width: 112, height: 0 });
    // Room to spare changes nothing.
    expect(shapeFromDrag('line', [100, 100], [200, 100], true, PAGE)).toEqual({ x: 100, y: 100, width: 100, height: 0 });
  });

  it('with Shift and room to keep to, runs a line along the limit of the room it starts on, whichever way it goes', () => {
    const size = [612, 400] as const;
    const room = { left: 0, top: 0, width: size[0], height: size[1] };
    // Far enough that the stray digits a turn leaves in a level line's height are not lost in the sum.
    const far = 300;
    const ways = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
    // From the middle of each side of the room, and from just inside the right-hand side.
    for (const start of [[300, 400], [300, 0], [0, 200], [612, 200], [611.99, 300]] as const) {
      for (const [across, down] of ways) {
        const line = shapeFromDrag('line', start, [start[0] + across * far, start[1] + down * far], true, room);
        const about = `from ${start.join(', ')} going ${across}, ${down}`;
        // As long as the drag, or as much of that as is in the room: none of it, for one that sets off out of the room from its limit.
        const share = Math.min(
          1,
          across > 0 ? (size[0] - start[0]) / far : across < 0 ? start[0] / far : 1,
          down > 0 ? (size[1] - start[1]) / far : down < 0 ? start[1] / far : 1,
        );
        expect(line.width, about).toBeCloseTo(across * far * share, 1);
        expect(line.height, about).toBeCloseTo(down * far * share, 1);
      }
    }
    // Level along the bottom of the room, and back along it.
    expect(shapeFromDrag('line', [400, 400], [100, 400], true, room)).toEqual({ x: 400, y: 400, width: -300, height: 0 });
    expect(shapeFromDrag('line', [100, 400], [400, 400], true, room)).toEqual({ x: 100, y: 400, width: 300, height: 0 });
    expect(shapeFromDrag('line', [611.99, 300], [0, 300], true, { left: 0, top: 0, width: 612, height: 300 })).toEqual({ x: 611.99, y: 300, width: -611.99, height: 0 });
  });

  it('puts both ends of the drag on the hundredths of a point, so a shape dragged to a place ends on it', () => {
    // At 0.625 points to a pixel a press lands half-way between two hundredths. Its left edge and its width,
    // each rounded by itself, would put its right edge at 612.01: past the edge of the page it was dragged to.
    const toTheEdge = shapeFromDrag('rect', [100.625, 20.004], [612, 60.006]);
    expect(toTheEdge).toEqual({ x: 100.63, y: 20, width: 511.37, height: 40.01 });
    expect(toTheEdge.x + toTheEdge.width).toBe(612);
    // A line's two ends are what matter: each is on the hundredths, whichever way it runs.
    const line = shapeFromDrag('line', [612, 60.006], [100.625, 20.004]);
    expect(line).toEqual({ x: 612, y: 60.01, width: -511.37, height: -40.01 });
  });

  it('with Shift, a square is exactly square and a line exactly level or diagonal, wherever the pointer was', () => {
    const square = shapeFromDrag('rect', [100.625, 20.004], [180.337, 60.006], true);
    expect(square.width).toBe(square.height);
    expect(square).toEqual({ x: 100.63, y: 20, width: 79.71, height: 79.71 });
    const back = shapeFromDrag('ellipse', [180.337, 60.006], [100.625, 20.004], true);
    expect(back.width).toBe(back.height);
    // The sum of two saved numbers, which leaves its own stray digits.
    expect(back.x + back.width).toBeCloseTo(180.34, 9);

    const level = shapeFromDrag('line', [100.625, 20.004], [300.337, 24.006], true);
    expect(level.height).toBe(0);
    const diagonal = shapeFromDrag('line', [100.625, 20.004], [200.337, 124.006], true);
    expect(diagonal.width).toBe(diagonal.height);
    for (const each of [...Object.values(level), ...Object.values(diagonal)]) expect(Math.round(each * 100) / 100).toBe(each);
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

describe('outlineWidthFrom', () => {
  it('gives a typed width on the halves of a point', () => {
    expect(OUTLINE_WIDTH_STEP).toBe(0.5);
    expect(outlineWidthFrom(3)).toBe(3);
    expect(outlineWidthFrom(2.5)).toBe(2.5);
    expect(outlineWidthFrom(1.3)).toBe(1.5);
    expect(outlineWidthFrom(2.2)).toBe(2);
  });

  it('keeps a width from nothing to the widest an outline can be', () => {
    expect([NARROWEST_OUTLINE, WIDEST_OUTLINE]).toEqual([0, 40]);
    expect(outlineWidthFrom(0)).toBe(0);
    expect(outlineWidthFrom(-3)).toBe(0);
    expect(outlineWidthFrom(40.2)).toBe(40);
    expect(outlineWidthFrom(99)).toBe(40);
  });
});

describe('paintRefused', () => {
  it('refuses nothing the shape controls give', () => {
    expect(paintRefused(DEFAULT_PAINT)).toBeNull();
    expect(paintRefused({})).toBeNull();
    expect(paintRefused({ fill: null, stroke: null })).toBeNull();
    expect(paintRefused({ fill: '#fdf0c4', stroke: '#ab12cd' })).toBeNull();
    for (const typed of [-3, 0, 0.2, 1.3, 2.5, 39.8, 40, 99]) expect(paintRefused({ strokeWidth: outlineWidthFrom(typed) })).toBeNull();
  });

  it('refuses a width the width field never gives, and says which widths it does', () => {
    const widths = 'strokeWidth must be from 0 to 40 in halves of a point, which are the widths the app makes an outline.';
    for (const strokeWidth of [40.5, 99, 1.3, 2.25, -0.5, Number.NaN, '3', null]) expect(paintRefused({ strokeWidth })).toBe(widths);
  });

  it('refuses a fill or an outline in a colour no colour control gives, and says what one is', () => {
    const colour = 'must be a color as the app gives one: # and six hex digits in small letters, such as #c0392b, or null for none.';
    for (const value of ['#FDF0C4', '#fdf0c480', 'yellow', undefined]) {
      expect(paintRefused({ fill: value })).toBe(`fill ${colour}`);
      expect(paintRefused({ stroke: value })).toBe(`stroke ${colour}`);
    }
  });
});

describe('labelRefused', () => {
  it('refuses nothing the label field gives: words on one line, or nothing, which takes a label off', () => {
    for (const label of ['Reveal', '', '  Tap me  ', 'One\ttwo']) expect(labelRefused(label)).toBeNull();
  });

  it('refuses a label with a line break in it, which the label field cannot hold', () => {
    for (const label of ['One\ntwo', 'One\r\ntwo', 'One\r', '\n']) expect(labelRefused(label)).toBe('label must be on one line: the app gives a label no line break.');
  });
});
