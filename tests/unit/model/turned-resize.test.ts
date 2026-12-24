import { describe, expect, it } from 'vitest';
import type { LessonObject, Page, ShapeObject, TextObject } from '../../../src/format';
import { handlesOf, resizePatch } from '../../../src/model';
import type { Handle } from '../../../src/model';
import { turnedAbout } from '../../../src/model/geometry';
import { outlineOf } from '../../../src/model/kinds';
import { measureText } from '../../helpers/editing';

/**
 * Resizing a turned object by a handle, worked out with no screen. Its
 * handles are on its turned corners and sides, and a drag is read in the
 * object's own frame: the side or corner opposite stays where it is.
 */

const look = { layer: 'middle', z: 0, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
/** 200 by 100 from (300, 300), turned a quarter turn: its top edge runs down the page from its corner. */
const quarter: ShapeObject = { id: 'o1', type: 'shape', shape: 'rect', ...look, x: 300, y: 300, width: 200, height: 100, rotation: 90 };
const slanted: ShapeObject = { ...quarter, id: 'o2', shape: 'ellipse', y: 200, rotation: 30 };
/** Ten letters, 100 by 25, upside down about (400, 200). */
const upsideDown: TextObject = { id: 'o3', type: 'text', layer: 'middle', z: 2, x: 400, y: 200, width: 100, text: 'Ten digits', fontSize: 20, bold: false, italic: false, align: 'left', color: '#1c2530', rotation: 180 };

const page: Page = { id: 'p1', size: [612, 792], background: null, objects: [quarter, slanted, upsideDown] };

const drag = (object: LessonObject, handle: Handle, to: readonly [number, number], keepProportions = false) =>
  resizePatch(object, handle, to, keepProportions, page, measureText);
const handleAt = (object: LessonObject, name: Handle): [number, number] => handlesOf(object, page, measureText).find(({ handle }) => handle === name)!.at;
const close = (points: ReadonlyArray<readonly [number, number]>): number[][] => points.map(([x, y]) => [Math.round(x * 100) / 100 + 0, Math.round(y * 100) / 100 + 0]);

describe('the handles of a turned object', () => {
  it('are the corners and sides of its own box, turned with it', () => {
    expect(handlesOf(quarter, page, measureText)).toEqual([
      { handle: 'top-left', at: [300, 300] },
      { handle: 'top', at: [300, 400] },
      { handle: 'top-right', at: [300, 500] },
      { handle: 'right', at: [250, 500] },
      { handle: 'bottom-right', at: [200, 500] },
      { handle: 'bottom', at: [200, 400] },
      { handle: 'bottom-left', at: [200, 300] },
      { handle: 'left', at: [250, 300] },
    ]);
  });

  it('are the two sides of a turned text box', () => {
    expect(handlesOf(upsideDown, page, measureText)).toEqual([
      { handle: 'left', at: [400, 187.5] },
      { handle: 'right', at: [300, 187.5] },
    ]);
  });
});

describe('dragging a handle of a turned rectangle or ellipse', () => {
  it('moves the side it is on along the object’s own direction, and nothing else', () => {
    // Its right side faces down the page. 60 points further down is 60 wider.
    expect(drag(quarter, 'right', [250, 560])).toEqual({ width: 260 });
    expect(drag(quarter, 'bottom', [150, 400])).toEqual({ height: 150 });
    // Sideways movement of the pointer does nothing to a side.
    expect(drag(quarter, 'right', [10, 560])).toEqual({ width: 260 });
  });

  it('moves the corner it turns about when its left or top is dragged, so the far side stays put', () => {
    expect(drag(quarter, 'left', [250, 260])).toEqual({ x: 300, y: 260, width: 240 });
    expect(drag(quarter, 'top', [340, 400])).toEqual({ x: 340, y: 300, height: 140 });
  });

  it('takes a corner to the pointer', () => {
    expect(drag(quarter, 'bottom-right', [150, 560])).toEqual({ width: 260, height: 150 });
    expect(drag(quarter, 'top-left', [330, 280])).toEqual({ x: 330, y: 280, width: 220, height: 130 });
  });

  it('keeps the side or corner opposite exactly where it is on the page, at any angle', () => {
    const opposite: Record<string, number[]> = { 'top-left': [2], top: [2, 3], 'top-right': [3], right: [0, 3], 'bottom-right': [0], bottom: [0, 1], 'bottom-left': [1], left: [1, 2] };
    for (const rotation of [30, 90, 137.5, 200, 315]) {
      const object: ShapeObject = { ...slanted, rotation };
      const before = outlineOf(object, page, measureText)!;
      for (const [handle, corners] of Object.entries(opposite)) {
        const from = handleAt(object, handle as Handle);
        const patch = drag(object, handle as Handle, [from[0] + 23, from[1] - 17]);
        const after = outlineOf({ ...object, ...patch } as LessonObject, page, measureText)!;
        for (const corner of corners) {
          const apart = Math.hypot(after[corner]![0] - before[corner]![0], after[corner]![1] - before[corner]![1]);
          expect(apart, `${rotation} degrees, ${handle}, corner ${corner}`).toBeLessThan(0.02);
        }
      }
    }
  });

  it('follows the pointer along a slant', () => {
    // 50 points further out along its own right, which runs 30 degrees below level.
    const to = turnedAbout([550, 250], [300, 200], 30);
    expect(drag(slanted, 'right', to)).toEqual({ width: 250 });
    const corner = turnedAbout([540, 330], [300, 200], 30);
    expect(drag(slanted, 'bottom-right', corner)).toEqual({ width: 240, height: 130 });
  });

  it('keeps the proportions of its own box with Shift', () => {
    // Whichever way the pointer has gone further decides: a quarter wider.
    expect(drag(quarter, 'top-left', [310, 250], true)).toEqual({ x: 325, y: 250, width: 250, height: 125 });
  });

  it('stops a corner a page clear of the page with Shift, whichever way it is that far first', () => {
    // Its top-left corner travels up the page as it grows, and is a page's height above the top at 6.46 times the size.
    expect(drag(quarter, 'top-left', [600, -5000], true)).toEqual({ x: 846, y: -792, width: 1292, height: 646 });
  });

  it('keeps the pointer within a page of the page, and a side a point from the one opposite', () => {
    expect(drag(quarter, 'right', [250, 5000])).toEqual({ width: 1284 });
    expect(drag(quarter, 'right', [250, 100])).toEqual({ width: 1 });
    expect(drag(quarter, 'left', [250, 2000])).toEqual({ x: 300, y: 499, width: 1 });
  });

  it('saves a slanted resize to a hundredth of a point', () => {
    const patch = drag(slanted, 'top-left', [280.123, 190.456])!;
    for (const value of Object.values(patch)) expect(Math.round((value as number) * 100) / 100).toBe(value);
    expect(Object.keys(patch).sort()).toEqual(['height', 'width', 'x', 'y']);
  });
});

describe('dragging a side of a turned text box', () => {
  it('changes the width it wraps at, along its own direction', () => {
    // Upside down, its right side is on the left of the page.
    expect(drag(upsideDown, 'right', [250, 187.5])).toStrictEqual({ width: 150, autoWidth: undefined });
    expect(drag(upsideDown, 'left', [420, 187.5])).toStrictEqual({ x: 420, y: 200, width: 120, autoWidth: undefined });
  });

  it('is never narrower than ten points', () => {
    expect(drag(upsideDown, 'right', [600, 187.5])).toStrictEqual({ width: 10, autoWidth: undefined });
  });

  it('keeps its far side where it is', () => {
    const before = close(outlineOf(upsideDown, page, measureText)!);
    const after = close(outlineOf({ ...upsideDown, ...drag(upsideDown, 'left', [420, 187.5]) } as LessonObject, page, measureText)!);
    // Its top-right and bottom-right corners.
    expect([after[1], after[2]]).toEqual([before[1], before[2]]);
  });
});
