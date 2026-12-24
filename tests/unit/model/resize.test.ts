import { describe, expect, it } from 'vitest';
import type { ImageObject, InkObject, LessonObject, Page, ShapeObject, TextObject } from '../../../src/format';
import { handlesOf, keepsProportions, resizePatch } from '../../../src/model';
import type { Handle, TextMeasurer } from '../../../src/model';
import { wordsAcross } from '../../helpers/editing';

/**
 * Resizing by a handle, worked out with no screen: where an object's handles
 * are, and the change that dragging one of them to a point makes.
 */

/** Stands in for the screen: every letter is half its font size wide, and a line is 1.25 times it tall. */
const measureText: TextMeasurer = (text, pageWidth) => {
  const longest = Math.max(...text.text.split('\n').map((line) => line.length)) * (text.fontSize / 2);
  const width = text.autoWidth ? Math.min(longest, pageWidth - text.x) : text.width;
  return { width, height: text.text.split('\n').length * text.fontSize * 1.25, words: wordsAcross(text, width) };
};

const look = { layer: 'middle', z: 0, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
const rect: ShapeObject = { id: 'o1', type: 'shape', shape: 'rect', ...look, x: 100, y: 200, width: 200, height: 100 };
const ellipse: ShapeObject = { ...rect, id: 'o2', shape: 'ellipse' };
/** A line that runs up and to the right, from (100, 500) to (300, 400). */
const line: ShapeObject = { id: 'o3', type: 'shape', shape: 'line', ...look, x: 100, y: 500, width: 200, height: -100 };
const words = { type: 'text', layer: 'middle', z: 1, fontSize: 20, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
/** Wraps at 150 points, and is one line of 25 tall. */
const wrapping: TextObject = { ...words, id: 'o4', x: 100, y: 600, width: 150, text: 'Ten digits' };
/** Hugs its ten letters, which measure 100 across here though it was saved as 96. */
const hugging: TextObject = { ...words, id: 'o5', x: 300, y: 600, width: 96, autoWidth: true, text: 'Ten digits' };
const ink: InkObject = { id: 'o6', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 4, points: [[100, 700, 0.5], [200, 720, 0.5]] };
/** A picture twice as wide as it is tall, where the rectangle is. */
const picture: ImageObject = { id: 'o7', type: 'image', layer: 'middle', z: 2, x: 100, y: 200, width: 200, height: 100, asset: 'assets/0a1b2c.png' };
const star = { id: 'o99', type: 'star', layer: 'middle', z: 9, points: 5 } as LessonObject;

const page: Page = { id: 'p1', size: [612, 792], background: null, objects: [rect, ellipse, line, wrapping, hugging, ink, picture, star] };

const drag = (object: LessonObject, handle: Handle, to: [number, number], keepProportions = false) =>
  resizePatch(object, handle, to, keepProportions, page, measureText);

describe('the handles an object is resized by', () => {
  it('are the four corners and four sides of a rectangle or an ellipse', () => {
    for (const shape of [rect, ellipse]) {
      expect(handlesOf(shape, page, measureText)).toEqual([
        { handle: 'top-left', at: [100, 200] },
        { handle: 'top', at: [200, 200] },
        { handle: 'top-right', at: [300, 200] },
        { handle: 'right', at: [300, 250] },
        { handle: 'bottom-right', at: [300, 300] },
        { handle: 'bottom', at: [200, 300] },
        { handle: 'bottom-left', at: [100, 300] },
        { handle: 'left', at: [100, 250] },
      ]);
    }
  });

  it('are the two ends of a line, wherever they are in the box around it', () => {
    expect(handlesOf(line, page, measureText)).toEqual([
      { handle: 'start', at: [100, 500] },
      { handle: 'end', at: [300, 400] },
    ]);
  });

  it('are the two sides of a text box, where its words are drawn and not where its saved width says', () => {
    expect(handlesOf(wrapping, page, measureText)).toEqual([
      { handle: 'left', at: [100, 612.5] },
      { handle: 'right', at: [250, 612.5] },
    ]);
    expect(handlesOf(hugging, page, measureText)).toEqual([
      { handle: 'left', at: [300, 612.5] },
      { handle: 'right', at: [400, 612.5] },
    ]);
  });

  it('are none for ink, or for a kind from a newer build', () => {
    expect(handlesOf(ink, page, measureText)).toEqual([]);
    expect(handlesOf(star, page, measureText)).toEqual([]);
  });
});

describe('dragging a handle of a rectangle or an ellipse', () => {
  it('by a side moves that side and leaves the other three', () => {
    expect(drag(rect, 'right', [350, 9])).toEqual({ width: 250 });
    expect(drag(rect, 'bottom', [9, 340])).toEqual({ height: 140 });
    expect(drag(rect, 'left', [60, 9])).toEqual({ x: 60, width: 240 });
    expect(drag(ellipse, 'top', [9, 250])).toEqual({ y: 250, height: 50 });
  });

  it('by a corner moves the two sides that meet there', () => {
    expect(drag(rect, 'bottom-right', [350, 340])).toEqual({ width: 250, height: 140 });
    expect(drag(rect, 'top-left', [60, 170])).toEqual({ x: 60, y: 170, width: 240, height: 130 });
    expect(drag(rect, 'top-right', [350, 170])).toEqual({ y: 170, width: 250, height: 130 });
    expect(drag(ellipse, 'bottom-left', [60, 340])).toEqual({ x: 60, width: 240, height: 140 });
  });

  it('stops a side a point short of the one opposite, which stays where it was', () => {
    expect(drag(rect, 'right', [20, 250])).toEqual({ width: 1 });
    expect(drag(rect, 'left', [500, 250])).toEqual({ x: 299, width: 1 });
    expect(drag(rect, 'top', [200, 700])).toEqual({ y: 299, height: 1 });
    expect(drag(rect, 'top-left', [500, 700])).toEqual({ x: 299, y: 299, width: 1, height: 1 });
  });

  it('lets the handle be dragged off the page, and no further than a page clear of it', () => {
    expect(drag(rect, 'bottom-right', [900, 900])).toEqual({ width: 800, height: 700 });
    expect(drag(rect, 'top-left', [-50, -50])).toEqual({ x: -50, y: -50, width: 350, height: 350 });
    // The page is 612 by 792: a page's width clear to the right is 1224 across, and a page's height clear below is 1584 down.
    expect(drag(rect, 'bottom-right', [5000, 5000])).toEqual({ width: 1124, height: 1384 });
    expect(drag(rect, 'top-left', [-5000, -5000])).toEqual({ x: -612, y: -792, width: 912, height: 1092 });
  });

  it('saves a place and a size to a hundredth of a point, with the opposite side where it was', () => {
    expect(drag(rect, 'right', [333.3333, 0])).toEqual({ width: 233.33 });
    expect(drag(rect, 'left', [33.3366, 0])).toEqual({ x: 33.34, width: 266.66 });
  });

  it('keeps its proportions when asked, by a corner, going by whichever way the pointer has gone further', () => {
    // Twice as wide as tall. Here the pointer asks for half as wide again, or a quarter as tall again.
    expect(drag(rect, 'bottom-right', [400, 325], true)).toEqual({ width: 300, height: 150 });
    // And here for a quarter as wide again, or twice as tall.
    expect(drag(rect, 'bottom-right', [350, 400], true)).toEqual({ width: 400, height: 200 });
    expect(drag(rect, 'top-left', [200, 290], true)).toEqual({ x: 200, y: 250, width: 100, height: 50 });
    expect(drag(ellipse, 'top-right', [350, 100], true)).toEqual({ y: 100, width: 400, height: 200 });
  });

  it('keeps its proportions a page clear of the page and at its smallest', () => {
    // There are 1124 points from its left side to a page's width off the right, and 1384 below its top: across runs out first.
    expect(drag(rect, 'bottom-right', [5000, 5000], true)).toEqual({ width: 1124, height: 562 });
    // The shorter side stops at a point, and the longer at two.
    expect(drag(rect, 'bottom-right', [0, 0], true)).toEqual({ width: 2, height: 1 });
    expect(drag(rect, 'top-left', [600, 700], true)).toEqual({ x: 298, y: 299, width: 2, height: 1 });
  });

  it('does not keep proportions by a side, or for a shape with no width or height to keep', () => {
    expect(drag(rect, 'right', [350, 9], true)).toEqual({ width: 250 });
    const flat: ShapeObject = { ...rect, height: 0 };
    expect(drag(flat, 'bottom-right', [350, 240], true)).toEqual({ width: 250, height: 40 });
  });
});

describe('dragging an end of a line', () => {
  it('moves that end and leaves the other, in any direction', () => {
    expect(drag(line, 'end', [350, 450])).toEqual({ width: 250, height: -50 });
    expect(drag(line, 'end', [40, 560])).toEqual({ width: -60, height: 60 });
    expect(drag(line, 'start', [150, 380])).toEqual({ x: 150, y: 380, width: 150, height: 20 });
  });

  it('can bring the two ends together', () => {
    expect(drag(line, 'end', [100, 500])).toEqual({ width: 0, height: 0 });
  });

  it('lets an end be dragged off the page, and no further than a page clear of it', () => {
    expect(drag(line, 'end', [700, -40])).toEqual({ width: 600, height: -540 });
    expect(drag(line, 'end', [5000, -5000])).toEqual({ width: 1124, height: -1292 });
    expect(drag(line, 'start', [-5000, 5000])).toEqual({ x: -612, y: 1584, width: 912, height: -1184 });
  });

  it('keeps its direction when asked, going as far along it as the pointer has', () => {
    // Two across for each one up. The nearest place on that line to (350, 375) is (350, 375) itself.
    expect(drag(line, 'end', [350, 375], true)).toEqual({ width: 250, height: -125 });
    // Off the line, it goes to the nearest place on it: (340, 380) is nearest to (350, 400).
    expect(drag(line, 'end', [350, 400], true)).toEqual({ width: 240, height: -120 });
    expect(drag(line, 'start', [50, 525], true)).toEqual({ x: 50, y: 525, width: 250, height: -125 });
  });

  it('keeps its direction where it stops, a page clear of the page', () => {
    // From (100, 500), two across for one up is a page's width off the right at (1224, -62).
    expect(drag(line, 'end', [9000, -4000], true)).toEqual({ width: 1124, height: -562 });
  });

  it('stays level, or upright, with its direction kept', () => {
    const level: ShapeObject = { ...line, height: 0 };
    expect(drag(level, 'end', [420, 333], true)).toEqual({ width: 320, height: 0 });
    const upright: ShapeObject = { ...line, width: 0 };
    expect(drag(upright, 'start', [7, 600], true)).toEqual({ x: 100, y: 600, width: 0, height: -200 });
  });

  it('has no direction to keep when its ends are together', () => {
    const dot: ShapeObject = { ...line, width: 0, height: 0 };
    expect(drag(dot, 'end', [150, 450], true)).toEqual({ width: 50, height: -50 });
  });
});

describe('dragging a side of a text box', () => {
  it('gives it a width to wrap at, and leaves its height to its words', () => {
    expect(drag(wrapping, 'right', [300, 9])).toStrictEqual({ width: 200, autoWidth: undefined });
    expect(drag(wrapping, 'left', [60, 9])).toStrictEqual({ x: 60, width: 190, autoWidth: undefined });
  });

  it('goes by where the words of a box that hugs them are drawn', () => {
    // Its right side is drawn at 400, whatever width was saved for it.
    expect(drag(hugging, 'right', [420, 9])).toStrictEqual({ width: 120, autoWidth: undefined });
    expect(drag(hugging, 'left', [250, 9])).toStrictEqual({ x: 250, width: 150, autoWidth: undefined });
  });

  it('stops ten points short of the other side, and a page clear of the page', () => {
    expect(drag(wrapping, 'right', [20, 9])).toStrictEqual({ width: 10, autoWidth: undefined });
    expect(drag(wrapping, 'left', [500, 9])).toStrictEqual({ x: 240, width: 10, autoWidth: undefined });
    expect(drag(wrapping, 'right', [5000, 9])).toStrictEqual({ width: 1124, autoWidth: undefined });
    expect(drag(wrapping, 'left', [-5000, 9])).toStrictEqual({ x: -612, width: 862, autoWidth: undefined });
  });

  it('is the same with proportions kept: a text box has none', () => {
    expect(drag(wrapping, 'right', [300, 9], true)).toStrictEqual({ width: 200, autoWidth: undefined });
  });
});

describe('a handle an object does not have', () => {
  it('changes nothing', () => {
    expect(drag(rect, 'end', [10, 10])).toBeNull();
    expect(drag(line, 'top-left', [10, 10])).toBeNull();
    expect(drag(wrapping, 'top', [10, 10])).toBeNull();
    expect(drag(ink, 'right', [10, 10])).toBeNull();
    expect(drag(star, 'right', [10, 10])).toBeNull();
  });
});

describe('whether a drag of a handle keeps an object’s proportions', () => {
  it('is only with Shift held for a shape, a line or a text box', () => {
    for (const object of [rect, ellipse, line, wrapping]) {
      expect(keepsProportions(object, false), object.id).toBe(false);
      expect(keepsProportions(object, true), object.id).toBe(true);
    }
  });

  it('is the other way about for a picture: kept, unless Shift is held', () => {
    expect(keepsProportions(picture, false)).toBe(true);
    expect(keepsProportions(picture, true)).toBe(false);
  });
});

describe('dragging a handle of a picture', () => {
  it('has the four corners to drag, and no sides, which could only squash it', () => {
    expect(handlesOf(picture, page, measureText)).toEqual([
      { handle: 'top-left', at: [100, 200] },
      { handle: 'top-right', at: [300, 200] },
      { handle: 'bottom-right', at: [300, 300] },
      { handle: 'bottom-left', at: [100, 300] },
    ]);
    for (const side of ['top', 'right', 'bottom', 'left', 'start', 'end'] as const) expect(drag(picture, side, [50, 50]), side).toBeNull();
  });

  it('keeps its proportions, going by whichever way the pointer has gone further, with the opposite corner where it was', () => {
    expect(drag(picture, 'bottom-right', [400, 325], true)).toEqual({ width: 300, height: 150 });
    expect(drag(picture, 'bottom-right', [250, 290], true)).toEqual({ width: 180, height: 90 });
    expect(drag(picture, 'top-left', [0, 180], true)).toEqual({ x: 0, y: 150, width: 300, height: 150 });
  });

  it('is squashed or stretched when its proportions are not kept', () => {
    expect(drag(picture, 'bottom-right', [400, 325])).toEqual({ width: 300, height: 125 });
    expect(drag(picture, 'top-left', [60, 170])).toEqual({ x: 60, y: 170, width: 240, height: 130 });
  });

  it('is never less than a point across or down, and stops a page clear of the page still in proportion', () => {
    expect(drag(picture, 'bottom-right', [0, 0], true)).toEqual({ width: 2, height: 1 });
    expect(drag(picture, 'bottom-right', [0, 0])).toEqual({ width: 1, height: 1 });
    // A page's width off the right of a page 612 across is 1124 from its left side, and so 562 down.
    expect(drag(picture, 'bottom-right', [5000, 5000], true)).toEqual({ width: 1124, height: 562 });
  });

  it('is resized in its own frame when it is turned, with the opposite corner where it was on the page', () => {
    // A quarter turn about its corner at (300, 200): it lies from there down to (300, 400) and left to (200, 200).
    const turned: ImageObject = { ...picture, x: 300, y: 200, rotation: 90 };
    expect(handlesOf(turned, page, measureText)).toEqual([
      { handle: 'top-left', at: [300, 200] },
      { handle: 'top-right', at: [300, 400] },
      { handle: 'bottom-right', at: [200, 400] },
      { handle: 'bottom-left', at: [200, 200] },
    ]);
    // Its bottom-right corner dragged out to (150, 500): half as big again, and its own corner stays put.
    expect(drag(turned, 'bottom-right', [150, 500], true)).toEqual({ width: 300, height: 150 });
  });
});
