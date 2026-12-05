import { describe, expect, it } from 'vitest';
import { isKnownObject, isObjectType } from '../../../src/format';
import type { LessonObject } from '../../../src/format';
import { canHaveTapAction, canMoveInClass, frameOf, framePatch, movePatch, objectKind, objectName, positionOf } from '../../../src/model';
import { allObjectsLessonFile } from '../../helpers/all-objects';

/** An object of a kind this build does not know, as a newer build might write it. */
const star = { id: 'o99', type: 'star', layer: 'middle', z: 0, points: 5 } as LessonObject;

async function oneOfEach(): Promise<{ text: LessonObject; shape: LessonObject; ink: LessonObject }> {
  const objects = (await allObjectsLessonFile()).lesson.pages[0]!.objects;
  const find = (type: string): LessonObject => objects.find((object) => object.type === type)!;
  return { text: find('text'), shape: find('shape'), ink: find('ink') };
}

describe('known and unknown kinds of object', () => {
  it('knows text, shapes and ink, and nothing else', async () => {
    const { text, shape, ink } = await oneOfEach();
    for (const object of [text, shape, ink]) expect(isKnownObject(object), object.type).toBe(true);
    expect(isKnownObject(star)).toBe(false);
  });

  it('does not take a name every JavaScript object has for a kind', () => {
    for (const type of ['constructor', 'toString', '__proto__', 'hasOwnProperty', '']) {
      expect(isObjectType(type), type).toBe(false);
    }
    expect(isObjectType(undefined)).toBe(false);
    expect(isObjectType(7)).toBe(false);
  });

  it('says which kind an object is, for its icon', async () => {
    const { text, shape, ink } = await oneOfEach();
    expect([text, shape, ink, star].map(objectKind)).toEqual(['text', 'shape', 'ink', 'other']);
  });

  it('names an unknown kind by its type', () => {
    expect(objectName(star)).toBe('Star');
  });

  it('moves each known kind, to a hundredth of a point', async () => {
    const { text, shape, ink } = await oneOfEach();
    expect(positionOf(text)).toEqual([100, 122]);
    expect(movePatch(text, 1.234, -2.345)).toEqual({ x: 101.23, y: 119.66 });
    expect(positionOf(shape)).toEqual([90, 110]);
    expect(movePatch(shape, 0.004, 0.005)).toEqual({ x: 90, y: 110.01 });

    const [x, y] = positionOf(ink)!;
    const moved = movePatch(ink, 10, 20) as { points: Array<[number, number, number]> };
    expect(Math.min(...moved.points.map((point) => point[0]))).toBeCloseTo(x + 10, 2);
    expect(Math.min(...moved.points.map((point) => point[1]))).toBeCloseTo(y + 20, 2);
    // Pressure goes with the point.
    expect(moved.points.map((point) => point[2])).toEqual((ink as unknown as typeof moved).points.map((point) => point[2]));
  });

  it('leaves an unknown kind where it is', () => {
    expect(positionOf(star)).toBeNull();
    expect(movePatch(star, 10, 10)).toBeNull();
  });

  it('lets text and shapes be given a tap action, and not ink', async () => {
    const { text, shape, ink } = await oneOfEach();
    expect(canHaveTapAction(text)).toBe(true);
    expect(canHaveTapAction(shape)).toBe(true);
    expect(canHaveTapAction(ink)).toBe(false);
  });

  it('lets a drag while teaching pick up text and shapes that are not locked, and not ink or a kind from a newer build', async () => {
    const { text, shape, ink } = await oneOfEach();
    expect([text, shape, ink, star].map(canMoveInClass)).toEqual([true, true, false, false]);
    expect(canMoveInClass({ ...shape, locked: true })).toBe(false);
  });
});

describe('the numbers typed to place and size an object', () => {
  it('are a shape’s corner, width and height', async () => {
    const { shape } = await oneOfEach();
    expect(frameOf(shape)).toEqual({ x: 90, y: 110, width: 430, height: 60 });
    expect(framePatch(shape, 'x', 12.5)).toEqual({ x: 12.5 });
    expect(framePatch(shape, 'height', 80)).toEqual({ height: 80 });
  });

  it('are a text box’s corner and width, and no height, which follows from its words', async () => {
    const { text } = await oneOfEach();
    expect(frameOf(text)).toEqual({ x: 100, y: 122, width: 190, height: null });
    expect(framePatch(text, 'y', 300)).toEqual({ y: 300 });
    expect(framePatch(text, 'height', 50)).toBeNull();
  });

  it('make a text box wrap at a width that is typed, and no narrower than ten points', async () => {
    const { text } = await oneOfEach();
    expect(framePatch(text, 'width', 240)).toEqual({ width: 240, autoWidth: false });
    expect(framePatch(text, 'width', 3)).toEqual({ width: 10, autoWidth: false });
  });

  it('are not there for ink, or for a kind from a newer build', async () => {
    const { ink } = await oneOfEach();
    for (const object of [ink, star]) {
      expect(frameOf(object)).toBeNull();
      expect(framePatch(object, 'x', 10)).toBeNull();
    }
  });
});
