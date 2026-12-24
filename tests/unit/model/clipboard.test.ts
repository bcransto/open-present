import { describe, expect, it } from 'vitest';
import type { LessonObject, Page, ShapeObject } from '../../../src/format';
import { PASTE_STEP, canBeCopied, landing } from '../../../src/model';
import { sampleLesson } from '../../helpers/sample';
import { measureText } from '../../helpers/editing';

/** The sample page: a hidden text box `o1`, a button `o2` that shows it, a stroke of ink `o3`, and class ink `k1`. */
const [text, button, ink, classInk] = sampleLesson().pages[0]!.objects as [LessonObject, ShapeObject, LessonObject, LessonObject];

/** A rectangle at a place, as bare as one can be. */
const rect = (id: string, x: number, y: number): ShapeObject => ({ ...button, id, x, y, onTap: undefined });

/** A blank page of a size, holding these. */
const pageOf = (objects: LessonObject[], size: [number, number] = [612, 792]): Page => ({ id: 'p9', size, background: null, objects });

describe('what can be copied', () => {
  it('is any object of a kind this version knows, locked or hidden or not', () => {
    expect(canBeCopied(text)).toBe(true);
    expect(canBeCopied(ink)).toBe(true);
    expect(canBeCopied({ ...button, locked: true, hidden: true })).toBe(true);
    // A shape drawn in class is an object like any other.
    expect(canBeCopied({ ...button, layer: 'class' })).toBe(true);
  });

  it('is never a stroke of class ink, which is not picked up one stroke at a time', () => {
    expect(canBeCopied(classInk)).toBe(false);
  });

  it('is not an object of a kind from a newer version, which may hold links this one cannot follow', () => {
    expect(canBeCopied({ id: 'o9', type: 'sticker', layer: 'middle', z: 0 })).toBe(false);
  });
});

describe('where copies land on a page', () => {
  it('is ten points', () => {
    expect(PASTE_STEP).toBe(10);
  });

  it('is where they were copied from, on a page with nothing of their kind there', () => {
    expect(landing(pageOf([]), [rect('c1', 100, 100), rect('c2', 300, 200)], measureText)).toEqual([[0, 0], [0, 0]]);
    // Something of another kind at the very same place is not in the way.
    const words = { ...text, x: 100, y: 100 } as LessonObject;
    expect(landing(pageOf([words]), [rect('c1', 100, 100)], measureText)).toEqual([[0, 0]]);
  });

  it('is a step down and to the right of an object of their kind at the very same place, all together', () => {
    const page = pageOf([rect('o1', 100, 100), rect('o2', 300, 200)]);
    expect(landing(page, [rect('c1', 100, 100), rect('c2', 300, 200)], measureText)).toEqual([[10, 10], [10, 10]]);
    // One of them in the way is enough: they keep their places among themselves.
    expect(landing(page, [rect('c1', 100, 100), rect('c2', 500, 500)], measureText)).toEqual([[10, 10], [10, 10]]);
  });

  it('is a further step for each copy already there, so that pasting again and again fans them out', () => {
    const page = pageOf([rect('o1', 100, 100), rect('o2', 110, 110), rect('o3', 120, 120)]);
    expect(landing(page, [rect('c1', 100, 100)], measureText)).toEqual([[30, 30]]);
  });

  it('goes by where ink is, as it does for anything else', () => {
    expect(landing(pageOf([ink]), [{ ...ink, id: 'c1' }], measureText)).toEqual([[10, 10]]);
  });

  it('steps on off the page as a drag goes, stops where a drag does, and stays there when there is nowhere further to go', () => {
    const atEdge = pageOf([rect('o1', 605, 785)]);
    expect(landing(atEdge, [rect('c1', 605, 785)], measureText)).toEqual([[10, 10]]);

    // An object is no further than a page's width clear of its page, so on a page 612 across its x is 1224 at most.
    const nearLimit = pageOf([rect('o1', 1219, 300), rect('o2', 100, 300)]);
    expect(landing(nearLimit, [rect('c1', 1219, 300), rect('c2', 100, 300)], measureText)).toEqual([[5, 10], [5, 10]]);

    const inCorner = pageOf([rect('o1', 1224, 1584)]);
    expect(landing(inCorner, [rect('c1', 1224, 1584)], measureText)).toEqual([[0, 0]]);
  });

  it('lands a copy where its original was on a smaller page, off it or not, and brings back each that would be out of reach of it', () => {
    // A page 400 by 300 is within reach as far as 800 across and 600 down.
    const small: [number, number] = [400, 300];
    expect(landing(pageOf([], small), [rect('c1', 100, 100), rect('c2', 500, 100), rect('c3', 900, 100), rect('c4', 380, 700)], measureText)).toEqual([
      [0, 0],
      [0, 0],
      [-100, 0],
      [0, -100],
    ]);
    // And steps on from there, if that is on top of one of its kind.
    expect(landing(pageOf([rect('o1', 800, 100)], small), [rect('c1', 900, 100)], measureText)).toEqual([[-100, 10]]);
  });

  it('is no move for an object of a kind from a newer version, which has no place this one knows', () => {
    expect(landing(pageOf([]), [{ id: 'c1', type: 'sticker', layer: 'middle', z: 0 }], measureText)).toEqual([[0, 0]]);
  });
});
