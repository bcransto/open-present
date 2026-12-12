import { describe, expect, it } from 'vitest';
import type { InkObject, LessonObject, Page, ShapeObject, TextObject } from '../../../src/format';
import { boundsOf, boxSelection, measure, alignMoves, touchesBox } from '../../../src/model';
import type { TextMeasurer } from '../../../src/model';
import { boxOf, outlineOf, rotationOf } from '../../../src/model/kinds';
import { turnedAbout } from '../../../src/model/geometry';
import { wordsAcross } from '../../helpers/editing';

/**
 * What a turned object covers, worked out with no screen. An object with an
 * angle is turned clockwise about its own top-left corner.
 */

/** Stands in for the screen: every letter is half its font size wide, and a line is 1.25 times it tall. */
const measureText: TextMeasurer = (text, pageWidth) => {
  const longest = Math.max(...text.text.split('\n').map((line) => line.length)) * (text.fontSize / 2);
  const width = text.autoWidth ? Math.min(longest, pageWidth - text.x) : text.width;
  return { width, height: text.text.split('\n').length * text.fontSize * 1.25, words: wordsAcross(text, width) };
};

const look = { layer: 'middle', z: 0, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
/** 200 across and 100 down from (300, 200), before it is turned. */
const upright: ShapeObject = { id: 'o1', type: 'shape', shape: 'rect', ...look, x: 300, y: 200, width: 200, height: 100 };
const quarter: ShapeObject = { ...upright, id: 'o2', rotation: 90 };
const slanted: ShapeObject = { ...upright, id: 'o3', shape: 'ellipse', rotation: 30 };
const words = { type: 'text', layer: 'middle', z: 1, fontSize: 20, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
/** One line of ten letters: 100 across and 25 down, turned upside down about (300, 600). */
const upsideDown: TextObject = { ...words, id: 'o4', x: 300, y: 600, width: 100, text: 'Ten digits', rotation: 180 };
const line: ShapeObject = { id: 'o5', type: 'shape', shape: 'line', ...look, x: 100, y: 500, width: 200, height: -100 };
const ink: InkObject = { id: 'o6', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 4, points: [[100, 700, 0.5], [200, 720, 0.5]] };
/** The same stroke, a quarter turn about the middle of its points, (150, 710): it runs down the page from (160, 660) to (140, 760). */
const turnedInk: InkObject = { ...ink, id: 'o7', rotation: 90 };
const star = { id: 'o99', type: 'star', layer: 'middle', z: 9, rotation: 45 } as LessonObject;

const page: Page = { id: 'p1', size: [612, 792], background: null, objects: [upright, quarter, slanted, upsideDown, line, ink, star] };

const close = (points: ReadonlyArray<readonly [number, number]>): number[][] => points.map(([x, y]) => [Math.round(x * 1000) / 1000 + 0, Math.round(y * 1000) / 1000 + 0]);

describe('turning a point about another', () => {
  it('goes clockwise as the page is seen, with y running down', () => {
    expect(turnedAbout([10, 0], [0, 0], 90)).toEqual([0, 10]);
    expect(turnedAbout([10, 0], [0, 0], 180)).toEqual([-10, 0]);
    expect(turnedAbout([10, 0], [0, 0], 270)).toEqual([0, -10]);
    expect(turnedAbout([110, 50], [100, 50], -90)).toEqual([100, 40]);
  });

  it('is exact for quarter turns, and leaves a point alone for no turn', () => {
    expect(turnedAbout([12.34, 56.78], [1.5, 2.5], 0)).toEqual([12.34, 56.78]);
    expect(turnedAbout([12.34, 56.78], [1.5, 2.5], 360)).toEqual([12.34, 56.78]);
    const [x, y] = turnedAbout([3, 4], [0, 0], 30);
    expect(x).toBeCloseTo(3 * Math.cos(Math.PI / 6) - 4 * Math.sin(Math.PI / 6), 12);
    expect(y).toBeCloseTo(3 * Math.sin(Math.PI / 6) + 4 * Math.cos(Math.PI / 6), 12);
  });
});

describe('how far an object is turned', () => {
  it('is its saved angle, and nothing for one with none', () => {
    expect([upright, quarter, slanted, upsideDown].map(rotationOf)).toEqual([0, 90, 30, 180]);
  });

  it('is the saved angle of a stroke of ink too', () => {
    expect([ink, turnedInk].map(rotationOf)).toEqual([0, 90]);
  });

  it('is nothing for a line, which is turned by its ends, and for a kind from a newer build', () => {
    expect([line, star].map(rotationOf)).toEqual([0, 0]);
  });
});

describe('the box, the outline and the rectangle a turned object covers', () => {
  it('keeps its own box as it is stored, whatever its angle', () => {
    expect(boxOf(quarter, page, measureText)).toEqual({ left: 300, top: 200, width: 200, height: 100 });
    expect(boxOf(upsideDown, page, measureText)).toEqual({ left: 300, top: 600, width: 100, height: 25 });
    expect(boxOf(star, page, measureText)).toBeNull();
  });

  it('has its outline at the corners of that box, turned about the top-left one', () => {
    expect(outlineOf(upright, page, measureText)).toEqual([[300, 200], [500, 200], [500, 300], [300, 300]]);
    // A quarter turn swings it down and to the left of its corner.
    expect(outlineOf(quarter, page, measureText)).toEqual([[300, 200], [300, 400], [200, 400], [200, 200]]);
    expect(outlineOf(upsideDown, page, measureText)).toEqual([[300, 600], [200, 600], [200, 575], [300, 575]]);
    expect(close(outlineOf(slanted, page, measureText)!)).toEqual([[300, 200], [473.205, 300], [423.205, 386.603], [250, 286.603]]);
    expect(outlineOf(star, page, measureText)).toBeNull();
  });

  it('covers the upright rectangle around that outline', () => {
    expect(boundsOf(quarter, page, measureText)).toEqual({ left: 200, top: 200, width: 100, height: 200 });
    expect(boundsOf(upsideDown, page, measureText)).toEqual({ left: 200, top: 575, width: 100, height: 25 });
    const bounds = boundsOf(slanted, page, measureText)!;
    expect(close([[bounds.left, bounds.top], [bounds.width, bounds.height]])).toEqual([[250, 200], [223.205, 186.603]]);
  });

  it('covers exactly what it did before, for one that is not turned', () => {
    expect(boundsOf(upright, page, measureText)).toEqual({ left: 300, top: 200, width: 200, height: 100 });
    expect(boundsOf(line, page, measureText)).toEqual({ left: 100, top: 400, width: 200, height: 100 });
    expect(boundsOf(ink, page, measureText)).toEqual({ left: 98, top: 698, width: 104, height: 24 });
  });
});

describe('a turned stroke of ink', () => {
  it('keeps its points as they were drawn, and its own box round them', () => {
    expect(boxOf(turnedInk, page, measureText)).toEqual({ left: 98, top: 698, width: 104, height: 24 });
  });

  it('is turned about the middle of its points, not a corner', () => {
    // Its box is 104 by 24 about (150, 710). A quarter turn stands it on end about that same middle.
    expect(outlineOf(turnedInk, page, measureText)).toEqual([[162, 658], [162, 762], [138, 762], [138, 658]]);
    expect(boundsOf(turnedInk, page, measureText)).toEqual({ left: 138, top: 658, width: 24, height: 104 });
  });

  it('is touched by a selection box where it is drawn', () => {
    const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });
    // Where it was before it was turned, out to the right of where it is now.
    expect(touchesBox(turnedInk, box(180, 700, 20, 20), page, measureText)).toBe(false);
    expect(touchesBox(turnedInk, box(145, 740, 10, 10), page, measureText)).toBe(true);
  });
});

describe('what a selection box touches, when an object is turned', () => {
  const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });

  it('is the turned outline, not the rectangle around it', () => {
    // The top-right corner of the rectangle around the slanted one is empty: the outline runs below it.
    expect(touchesBox(slanted, box(440, 202, 30, 30), page, measureText)).toBe(false);
    // The same size of box further down lies across its edge.
    expect(touchesBox(slanted, box(440, 270, 30, 30), page, measureText)).toBe(true);
    // And one wholly inside it, or holding it whole.
    expect(touchesBox(slanted, box(350, 280, 5, 5), page, measureText)).toBe(true);
    expect(touchesBox(slanted, box(200, 150, 350, 300), page, measureText)).toBe(true);
  });

  it('is where the object is drawn, not where it would be upright', () => {
    // Upright, the quarter-turned one would reach to (500, 300). Turned, it is down and to the left.
    expect(touchesBox(quarter, box(400, 210, 50, 50), page, measureText)).toBe(false);
    expect(touchesBox(quarter, box(210, 350, 20, 20), page, measureText)).toBe(true);
    expect(touchesBox(upsideDown, box(310, 600, 50, 20), page, measureText)).toBe(false);
    expect(touchesBox(upsideDown, box(210, 580, 10, 10), page, measureText)).toBe(true);
  });

  it('counts meeting at a corner or an edge, as it does for one that is not turned', () => {
    expect(touchesBox(quarter, box(300, 100, 50, 100), page, measureText)).toBe(true);
    expect(touchesBox(upright, box(500, 300, 10, 10), page, measureText)).toBe(true);
  });

  it('selects what a dragged box reaches on the page', () => {
    expect(boxSelection(page, box(205, 380, 10, 10), measureText, 'kept')).toEqual(['o2']);
    expect(boxSelection(page, box(440, 202, 30, 30), measureText, 'kept')).toEqual(['o1']);
  });
});

describe('lining turned objects up', () => {
  it('goes by the rectangle each covers', () => {
    const moves = alignMoves(measure([upright, quarter], page, measureText), 'left');
    // The quarter-turned one covers from 200, the upright one from 300.
    expect(moves).toEqual([{ id: 'o1', dx: -100, dy: 0 }]);
  });
});
