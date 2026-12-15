import { describe, expect, it } from 'vitest';
import type { LessonObject, Page, TextObject } from '../../../src/format';
import { boxSelection, canBeSelectedOnPage, rowRange, rowsOn, selectableOn } from '../../../src/model';
import type { Bounds, TextMeasurer } from '../../../src/model';
import { wordsAcross } from '../../helpers/editing';

function deepFreeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null) return value;
  Object.freeze(value);
  for (const inner of Object.values(value)) deepFreeze(inner);
  return value;
}

const shape = (id: string, x: number, y: number, more: object = {}): LessonObject =>
  ({ id, type: 'shape', layer: 'middle', z: 0, shape: 'rect', x, y, width: 100, height: 50, fill: '#d6ecf3', stroke: null, strokeWidth: 0, ...more }) as LessonObject;

const ink = (id: string, layer: 'upper' | 'class'): LessonObject => ({
  id,
  type: 'ink',
  layer,
  z: 0,
  color: '#1c2530',
  width: 3,
  points: [
    [300, 300, 0.5],
    [340, 320, 0.5],
  ],
});

/** An object of a kind this build does not know, as a newer build might write it. */
const star = { id: 'o9', type: 'star', layer: 'middle', z: 9, x: 100, y: 100, points: 5 } as LessonObject;

/**
 * A page with a shape `o1`, a locked shape `o2`, a stroke of permanent ink
 * `o3`, a stroke of class ink `k1`, a shape drawn in class `o4` and a kind
 * from a newer build `o9`.
 */
const page: Page = deepFreeze({
  id: 'p1',
  size: [612, 792],
  background: null,
  objects: [
    shape('o1', 100, 100),
    shape('o2', 100, 200, { locked: true }),
    ink('o3', 'upper'),
    ink('k1', 'class'),
    shape('o4', 100, 400, { layer: 'class' }),
    star,
  ],
});

const byId = (id: string): LessonObject => page.objects.find((object) => object.id === id)!;

describe('what can be selected on the page', () => {
  it('is text, shapes and permanent ink that are not locked', () => {
    expect(canBeSelectedOnPage(byId('o1'), 'kept')).toBe(true);
    expect(canBeSelectedOnPage(byId('o3'), 'kept')).toBe(true);
  });

  it('is not a locked object, unless locks are being ignored', () => {
    expect(canBeSelectedOnPage(byId('o2'), 'kept')).toBe(false);
    expect(canBeSelectedOnPage(byId('o2'), 'ignored')).toBe(true);
  });

  it('is never a stroke of class ink, though a shape drawn in class is', () => {
    expect(canBeSelectedOnPage(byId('k1'), 'kept')).toBe(false);
    expect(canBeSelectedOnPage(byId('k1'), 'ignored')).toBe(false);
    expect(canBeSelectedOnPage(byId('o4'), 'kept')).toBe(true);
  });

  it('is never a kind of object from a newer build, which is not drawn', () => {
    expect(canBeSelectedOnPage(star, 'kept')).toBe(false);
    expect(canBeSelectedOnPage(star, 'ignored')).toBe(false);
  });

  it('lists everything on a page that can be, in the page’s own order', () => {
    expect(selectableOn(page, 'kept')).toEqual(['o1', 'o3', 'o4']);
    expect(selectableOn(page, 'ignored')).toEqual(['o1', 'o2', 'o3', 'o4']);
  });
});

describe('what a box dragged on the page selects', () => {
  /** Stands in for the screen: every letter is half its font size wide, on one line 1.25 times the font size tall. */
  const measureText: TextMeasurer = (text: TextObject) => {
    const width = text.autoWidth ? text.text.length * (text.fontSize / 2) : text.width;
    return { width, height: text.fontSize * 1.25, words: wordsAcross(text, width) };
  };
  const box = (left: number, top: number, width: number, height: number): Bounds => ({ left, top, width, height });
  const all = box(0, 0, 612, 792);

  it('is whatever it touches, not only what it holds whole, in the page’s own order', () => {
    // Crosses the corner of o1, at 100..200 across and 100..150 down, and holds the stroke o3.
    expect(boxSelection(page, box(190, 140, 200, 200), measureText, 'kept')).toEqual(['o1', 'o3']);
  });

  it('is nothing when it touches nothing', () => {
    expect(boxSelection(page, box(400, 600, 50, 50), measureText, 'kept')).toEqual([]);
  });

  it('leaves out a locked object, unless locks are being ignored', () => {
    expect(boxSelection(page, box(90, 90, 120, 170), measureText, 'kept')).toEqual(['o1']);
    expect(boxSelection(page, box(90, 90, 120, 170), measureText, 'ignored')).toEqual(['o1', 'o2']);
  });

  it('leaves out class ink and kinds from a newer build, however much it covers', () => {
    expect(boxSelection(page, all, measureText, 'kept')).toEqual(['o1', 'o3', 'o4']);
    expect(boxSelection(page, all, measureText, 'ignored')).toEqual(['o1', 'o2', 'o3', 'o4']);
  });

  it('takes a text box at the size it is measured to be', () => {
    const words = { id: 'o5', type: 'text', layer: 'middle', z: 5, x: 300, y: 600, width: 250, autoWidth: true, text: 'Hi', fontSize: 20, bold: false, italic: false, align: 'left', color: '#1c2530' } as LessonObject;
    const withWords: Page = deepFreeze({ ...page, objects: [...page.objects, words] });
    // The two letters are drawn 20 wide, though 250 is the width saved.
    expect(boxSelection(withWords, box(310, 605, 5, 5), measureText, 'kept')).toEqual(['o5']);
    expect(boxSelection(withWords, box(330, 605, 100, 5), measureText, 'kept')).toEqual([]);
  });
});

describe('the rows of the layers panel', () => {
  /**
   * Seven rows in three layers, top first: `u2`, `u1` on Upper, `m3`, `m2`,
   * `m1` on Middle and `b2`, `b1` on Base. The page holds them in no order,
   * with a stroke of class ink `k1` and a shape drawn in class `c1` beside them.
   */
  const stacked: Page = deepFreeze({
    id: 'p1',
    size: [612, 792],
    background: null,
    objects: [
      shape('m2', 0, 0, { z: 1 }),
      shape('b1', 0, 0, { layer: 'base', z: 0 }),
      shape('u2', 0, 0, { layer: 'upper', z: 5, locked: true }),
      ink('k1', 'class'),
      shape('m1', 0, 0, { z: 0 }),
      shape('c1', 0, 0, { layer: 'class', z: 1 }),
      shape('u1', 0, 0, { layer: 'upper', z: 2 }),
      shape('m3', 0, 0, { z: 2 }),
      shape('b2', 0, 0, { layer: 'base', z: 1 }),
      { ...star, id: 'm4', z: 3 },
    ],
  });

  it('are every object but a stroke of class ink, top first through the four layers', () => {
    expect(rowsOn(stacked).map((object) => object.id)).toEqual(['c1', 'u2', 'u1', 'm4', 'm3', 'm2', 'm1', 'b2', 'b1']);
  });

  it('are selected from the row selected last to the row clicked, across layers, whichever is higher', () => {
    expect(rowRange(stacked, ['u1'], 'm1')).toEqual(['m1', 'm2', 'm3', 'm4', 'u1']);
    expect(rowRange(stacked, ['m1'], 'u1')).toEqual(['u1', 'm4', 'm3', 'm2', 'm1']);
  });

  it('hold a locked object and a kind from a newer build, as a row selects either on purpose', () => {
    expect(rowRange(stacked, ['c1'], 'm4')).toEqual(['m4', 'u1', 'u2', 'c1']);
  });

  it('keep the row the range runs from last, so that the next range runs from it too and takes the place of this one', () => {
    const first = rowRange(stacked, ['b2', 'm3'], 'm1');
    expect(first).toEqual(['m1', 'm2', 'm3']);
    expect(rowRange(stacked, first, 'u1')).toEqual(['u1', 'm4', 'm3']);
  });

  it('are the one row clicked when the range has nowhere to run from', () => {
    expect(rowRange(stacked, [], 'm2')).toEqual(['m2']);
    // Class ink has no row of its own, and nor has an object that has gone.
    expect(rowRange(stacked, ['k1'], 'm2')).toEqual(['m2']);
    expect(rowRange(stacked, ['gone'], 'm2')).toEqual(['m2']);
    expect(rowRange(stacked, ['m2'], 'm2')).toEqual(['m2']);
  });

  it('are none when the row clicked is no row of the page', () => {
    expect(rowRange(stacked, ['m2'], 'k1')).toEqual([]);
    expect(rowRange(stacked, ['m2'], 'gone')).toEqual([]);
  });
});
