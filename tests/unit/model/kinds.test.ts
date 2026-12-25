import { describe, expect, it } from 'vitest';
import { isKnownObject, isObjectType, isShapeObject } from '../../../src/format';
import type { ImageObject, LessonObject, Page } from '../../../src/format';
import {
  angleOf,
  boundsOf,
  canBeCopied,
  canBeFlipped,
  canHaveTapAction,
  canMoveInClass,
  fitPatch,
  flipPatch,
  frameOf,
  middleOf,
  mirroredAcross,
  movePatch,
  objectKind,
  objectName,
  positionOf,
  rotationOf,
} from '../../../src/model';
import { gripOf, holdOf, resizingOf, spineOf, touchesBox, turnPatchOf } from '../../../src/model/kinds';
import { measureText } from '../../helpers/editing';
import { allObjectsLessonFile } from '../../helpers/all-objects';

/** An object of a kind this build does not know, as a newer build might write it. */
const star = { id: 'o99', type: 'star', layer: 'middle', z: 0, points: 5 } as LessonObject;

async function oneOfEach(): Promise<{ text: LessonObject; shape: LessonObject; line: LessonObject; ink: LessonObject }> {
  const objects = (await allObjectsLessonFile()).lesson.pages[0]!.objects;
  const find = (type: string): LessonObject => objects.find((object) => object.type === type)!;
  const line = objects.find((object) => isShapeObject(object) && object.shape === 'line')!;
  return { text: find('text'), shape: find('shape'), line, ink: find('ink') };
}

/** A triangle with a right angle at its bottom-left, in a box 200 points by 150 with its corner at 40, 60. */
const triangle = { id: 'o51', type: 'polygon', layer: 'middle', z: 10, points: [[40, 60], [240, 210], [40, 210]], fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 4 } as LessonObject;

/** A picture 200 points by 150, with its corner at 40, 60. */
const picture = { id: 'o50', type: 'image', layer: 'middle', z: 9, x: 40, y: 60, width: 200, height: 150, asset: 'assets/0a1b2c.png' } as LessonObject;

describe('known and unknown kinds of object', () => {
  it('knows text, shapes, ink, pictures and polygons, and nothing else', async () => {
    const { text, shape, ink } = await oneOfEach();
    for (const object of [text, shape, ink, picture, triangle]) expect(isKnownObject(object), object.type).toBe(true);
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

describe('the numbers that place and size an object', () => {
  it('are a shape’s corner, width and height', async () => {
    const { shape } = await oneOfEach();
    expect(frameOf(shape)).toEqual({ x: 90, y: 110, width: 430, height: 60 });
  });

  it('are a line’s start and how far it is to its end, which can be up or to the left', async () => {
    const { line } = await oneOfEach();
    expect(frameOf(line)).toEqual({ x: 290, y: 520, width: -190, height: -110 });
  });

  it('are a text box’s corner and width, and no height, which follows from its words', async () => {
    const { text } = await oneOfEach();
    expect(frameOf(text)).toEqual({ x: 100, y: 122, width: 190, height: null });
  });

  it('are not there for ink, or for a kind from a newer build', async () => {
    const { ink } = await oneOfEach();
    for (const object of [ink, star]) expect(frameOf(object)).toBeNull();
  });
});

describe('the change that fits an object to a box', () => {
  it('gives a rectangle or an ellipse the box, or only the numbers of it that are given', async () => {
    const { shape } = await oneOfEach();
    expect(fitPatch(shape, { x: 12.5, y: 20, width: 300, height: 80 })).toEqual({ x: 12.5, y: 20, width: 300, height: 80 });
    expect(fitPatch(shape, { x: 12.5 })).toEqual({ x: 12.5 });
    expect(fitPatch(shape, { height: 80 })).toEqual({ height: 80 });
  });

  it('makes a rectangle or an ellipse no less than a point wide or tall', async () => {
    const { shape } = await oneOfEach();
    expect(fitPatch(shape, { width: 0.2, height: 1 })).toEqual({ width: 1, height: 1 });
    expect(fitPatch(shape, { width: -5 })).toEqual({ width: 1 });
    expect(fitPatch(shape, { height: 0 })).toEqual({ height: 1 });
  });

  it('gives a line its two ends, in any direction and however close', async () => {
    const { line } = await oneOfEach();
    expect(fitPatch(line, { x: 10, y: 20, width: -40, height: 0 })).toEqual({ x: 10, y: 20, width: -40, height: 0 });
    expect(fitPatch(line, { width: 0, height: 0 })).toEqual({ width: 0, height: 0 });
  });

  it('gives a text box its place and its width, and has nothing for a height', async () => {
    const { text } = await oneOfEach();
    expect(fitPatch(text, { y: 300 })).toEqual({ y: 300 });
    expect(fitPatch(text, { height: 50 })).toBeNull();
    expect(fitPatch(text, { x: 40, width: 240, height: 50 })).toBeNull();
  });

  it('makes a text box wrap at a width it is given, and no narrower than ten points', async () => {
    const { text } = await oneOfEach();
    expect(fitPatch(text, { width: 240 })).toStrictEqual({ width: 240, autoWidth: undefined });
    expect(fitPatch(text, { x: 40, width: 240 })).toStrictEqual({ x: 40, width: 240, autoWidth: undefined });
    expect(fitPatch(text, { width: 3 })).toStrictEqual({ width: 10, autoWidth: undefined });
    // Placed and not sized, it goes on hugging its words if it did.
    expect(fitPatch(text, { x: 40 })).toStrictEqual({ x: 40 });
  });

  it('says a text box wraps by taking the field off, and leaves alone one that wraps at that width already', async () => {
    const { text } = await oneOfEach();
    const hugging = { ...text, width: 240, autoWidth: true } as LessonObject;
    const { autoWidth: _hugs, ...wrapping } = hugging as LessonObject & { autoWidth: boolean };
    const saidToWrap = { ...wrapping, autoWidth: false } as LessonObject;
    // Hugging, it stops, even given the width it has.
    expect(fitPatch(hugging, { width: 240 })).toStrictEqual({ width: 240, autoWidth: undefined });
    // Wrapping at that width already, there is nothing to say, whichever way it was saved.
    expect(fitPatch(wrapping, { width: 240 })).toStrictEqual({ width: 240 });
    expect(fitPatch(saidToWrap, { width: 240 })).toStrictEqual({ width: 240 });
    // Given another width, one saved the old way is saved the one way there now is.
    expect(fitPatch(saidToWrap, { width: 200 })).toStrictEqual({ width: 200, autoWidth: undefined });
  });

  it('puts every number it is given on the hundredths of a point, as a typed 100.123 is not what is saved', async () => {
    const { text, shape, line } = await oneOfEach();
    const typed = { x: 100.123, y: 59.996, width: 240.005, height: 80.004 };
    expect(fitPatch(shape, typed)).toEqual({ x: 100.12, y: 60, width: 240.01, height: 80 });
    expect(fitPatch(line, { x: 100.123, y: 59.996, width: -40.127, height: -0.004 })).toEqual({ x: 100.12, y: 60, width: -40.13, height: 0 });
    expect(fitPatch(text, { x: 100.123, y: 59.996, width: 240.005 })).toMatchObject({ x: 100.12, y: 60, width: 240.01 });
    expect(fitPatch(picture, typed)).toEqual({ x: 100.12, y: 60, width: 240.01, height: 80 });
    expect(fitPatch(picture, { x: 100.123, width: 100 })).toEqual({ x: 100.12, width: 100, height: 75 });
    // The least a thing can be is held to before the number is rounded, so nothing is rounded below it.
    expect(fitPatch(shape, { width: 0.996 })).toEqual({ width: 1 });
    expect(fitPatch(text, { width: 9.999 })).toMatchObject({ width: 10 });
  });

  it('has no answer for ink, or for a kind from a newer build', async () => {
    const { ink } = await oneOfEach();
    for (const object of [ink, star]) expect(fitPatch(object, { x: 10 })).toBeNull();
  });
});

describe('the part of its box an object is picked up by', () => {
  /** Ten letters of 20 point text, 100 across and 25 down here, in a box 300 wide at 100, 200. */
  const label = { id: 'o60', type: 'text', layer: 'middle', z: 0, x: 100, y: 200, width: 300, text: 'Ten digits', fontSize: 20, bold: false, italic: false, align: 'left', color: '#1c2530' } as LessonObject;
  const set = (change: object): LessonObject => ({ ...label, ...change }) as LessonObject;
  const page: Page = { id: 'p1', size: [612, 792], background: null, objects: [] };
  const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });
  const hold = (object: LessonObject) => holdOf(object, page, measureText)?.box;

  it('is where its words are for a text box, however its lines are set, and as deep as the box', () => {
    expect(hold(label)).toEqual(box(100, 200, 100, 25));
    expect(hold(set({ align: 'center' }))).toEqual(box(200, 200, 100, 25));
    expect(hold(set({ align: 'right' }))).toEqual(box(300, 200, 100, 25));
    // One rectangle round all its lines: as wide as the longest, and as deep as them all.
    expect(hold(set({ text: 'Ten digits\nTwo' }))).toEqual(box(100, 200, 100, 50));
  });

  it('is the whole of a text box whose words fill it, as one that hugs them does', () => {
    expect(hold(set({ autoWidth: true }))).toEqual(box(100, 200, 100, 25));
    expect(hold(set({ width: 60 }))).toEqual(box(100, 200, 60, 25));
  });

  it('is turned with the box, about the corner the box is turned about', () => {
    // A quarter turn clockwise about 100, 200: the box runs down the page, and its words are at the top of it.
    const turned = set({ rotation: 90 });
    expect(holdOf(turned, page, measureText)).toEqual({ box: box(100, 200, 100, 25), rotation: 90, about: [100, 200] });
    expect(touchesBox(turned, box(80, 210, 10, 80), page, measureText)).toBe(true);
    expect(touchesBox(turned, box(80, 320, 10, 80), page, measureText)).toBe(false);
    // Set to the right, its words are at the far end of the box, which is now the bottom.
    const far = set({ rotation: 90, align: 'right' });
    expect(touchesBox(far, box(80, 210, 10, 80), page, measureText)).toBe(false);
    expect(touchesBox(far, box(80, 420, 10, 60), page, measureText)).toBe(true);
  });

  it('is what a box on the page has to touch: the empty part of a text box is passed over', () => {
    expect(touchesBox(label, box(150, 205, 10, 10), page, measureText)).toBe(true);
    expect(touchesBox(label, box(250, 205, 100, 10), page, measureText)).toBe(false);
    expect(touchesBox(set({ align: 'right' }), box(150, 205, 10, 10), page, measureText)).toBe(false);
    expect(touchesBox(set({ align: 'right' }), box(350, 205, 10, 10), page, measureText)).toBe(true);
  });

  it('measures a text box once, however much is asked of the answer', () => {
    let asked = 0;
    const counting: typeof measureText = (text, pageWidth) => {
      asked++;
      return measureText(text, pageWidth);
    };
    holdOf(set({ rotation: 30 }), page, counting);
    expect(asked).toBe(1);
    touchesBox(label, box(150, 205, 10, 10), page, counting);
    expect(asked).toBe(2);
  });

  it('is the whole box of every other kind, and nothing for a kind from a newer build', async () => {
    const { shape, ink } = await oneOfEach();
    for (const object of [shape, ink, picture, triangle]) expect(hold(object), object.type).toEqual(boundsOf(object, page, measureText));
    expect(holdOf(star, page, measureText)).toBeNull();
  });
});

describe('the point an object is taken hold of by', () => {
  /** Ten letters of 20 point text, 100 across and 25 down here, in a box 300 wide at 100, 200. */
  const label = { id: 'o60', type: 'text', layer: 'middle', z: 0, x: 100, y: 200, width: 300, text: 'Ten digits', fontSize: 20, bold: false, italic: false, align: 'left', color: '#1c2530' } as LessonObject;
  const set = (change: object): LessonObject => ({ ...label, ...change }) as LessonObject;
  const page: Page = { id: 'p1', size: [612, 792], background: null, objects: [] };
  const grip = (object: LessonObject) => gripOf(object, page, measureText);

  it('is the middle of the box of a rectangle, an ellipse, a line and a picture', async () => {
    const { shape, line } = await oneOfEach();
    for (const object of [shape, { ...shape, shape: 'ellipse' } as LessonObject, line, picture]) {
      const box = boundsOf(object, page, measureText)!;
      expect(grip(object), objectKind(object)).toEqual([box.left + box.width / 2, box.top + box.height / 2]);
    }
  });

  it('is the middle of the words of a text box, wherever in the box they are set, and not the middle of the box', () => {
    expect(grip(label)).toEqual([150, 212.5]);
    expect(grip(set({ align: 'center' }))).toEqual([250, 212.5]);
    expect(grip(set({ align: 'right' }))).toEqual([350, 212.5]);
    expect(grip(set({ text: 'Ten digits\nTwo' }))).toEqual([150, 225]);
  });

  it('is turned with the object, about what the object turns about', () => {
    // A quarter turn about the box's corner takes the words down its left side.
    const [x, y] = grip(set({ rotation: 90 }))!;
    expect([x, y].map((each) => Math.round(each * 1e6) / 1e6)).toEqual([87.5, 250]);
  });

  it('is a point well inside a polygon, where the middle of its box is on its edge or outside it', () => {
    // The middle of the triangle's box, (140, 135), is on its long side. This is 37.5 points from every side.
    expect(grip(triangle)).toEqual([102.5, 153.75]);
  });

  it('is nothing for ink, which is not picked up while teaching', async () => {
    const { ink } = await oneOfEach();
    expect(grip(ink)).toBeNull();
  });

  it('is nothing for a kind from a newer build', () => {
    expect(grip(star)).toBeNull();
  });
});

describe('how an object is resized by dragging', () => {
  it('is by its box for a rectangle or an ellipse, by its ends for a line, and by its width for a text box', async () => {
    const { text, shape, line } = await oneOfEach();
    expect(resizingOf(shape)).toEqual({ by: 'box', smallest: 1 });
    expect(resizingOf({ ...shape, shape: 'ellipse' } as LessonObject)).toEqual({ by: 'box', smallest: 1 });
    expect(resizingOf(line)).toEqual({ by: 'ends' });
    expect(resizingOf(text)).toEqual({ by: 'width', smallest: 10 });
  });

  it('is not at all for ink, or for a kind from a newer build', async () => {
    const { ink } = await oneOfEach();
    expect(resizingOf(ink)).toBeNull();
    expect(resizingOf(star)).toBeNull();
  });
});

describe('a picture', () => {
  const page = { id: 'p1', size: [612, 792] as [number, number], background: null, objects: [picture] };
  const noText = (): never => {
    throw new Error('A picture has no text to measure.');
  };

  it('is called a picture, and has a kind of its own for its icon', () => {
    expect(objectName(picture)).toBe('Picture');
    expect(objectKind(picture)).toBe('image');
  });

  it('is where its corner is, and is moved to a hundredth of a point, as a rectangle is', () => {
    expect(positionOf(picture)).toEqual([40, 60]);
    expect(movePatch(picture, 1.234, -2.345)).toEqual({ x: 41.23, y: 57.66 });
  });

  it('covers the box its place and size say', () => {
    expect(boundsOf(picture, page, noText)).toEqual({ left: 40, top: 60, width: 200, height: 150 });
    expect(frameOf(picture)).toEqual({ x: 40, y: 60, width: 200, height: 150 });
  });

  it('can be a button, is dragged while teaching unless it is locked, and can be copied', () => {
    expect(canHaveTapAction(picture)).toBe(true);
    expect(canMoveInClass(picture)).toBe(true);
    expect(canMoveInClass({ ...picture, locked: true })).toBe(false);
    expect(canBeCopied(picture)).toBe(true);
  });

  it('is turned about its top-left corner by a saved angle, as a rectangle is, with its middle left where it was', () => {
    expect(rotationOf(picture)).toBe(0);
    expect(angleOf(picture)).toBe(0);
    expect(spineOf(picture)).toBeNull();
    expect(middleOf(picture, page, noText)).toEqual([140, 135]);

    const patch = turnPatchOf(picture, 90, page, noText)!;
    expect(patch).toEqual({ x: 215, y: 35, rotation: 90 });
    const turned = { ...picture, ...patch } as LessonObject;
    expect(angleOf(turned)).toBe(90);
    expect(middleOf(turned, page, noText)).toEqual([140, 135]);
    // On its side, it covers a box as tall as it was wide.
    expect(boundsOf(turned, page, noText)).toEqual({ left: 65, top: 35, width: 150, height: 200 });
    // Turned back, it carries no angle at all.
    expect(turnPatchOf(turned, -90, page, noText)).toEqual({ x: 40, y: 60, rotation: undefined });
  });

  it('is resized by its corners', () => {
    expect(resizingOf(picture)).toEqual({ by: 'corners', smallest: 1 });
  });

  it('takes a box as it is given, and is never less than a point across or down', () => {
    expect(fitPatch(picture, { x: 12.5, y: 20, width: 300, height: 80 })).toEqual({ x: 12.5, y: 20, width: 300, height: 80 });
    expect(fitPatch(picture, { x: 12.5 })).toEqual({ x: 12.5 });
    expect(fitPatch(picture, { width: 0.2, height: -4 })).toEqual({ width: 1, height: 1 });
  });

  it('keeps its proportions when only its width or only its height is given: the other follows', () => {
    expect(fitPatch(picture, { width: 100 })).toEqual({ width: 100, height: 75 });
    expect(fitPatch(picture, { height: 300 })).toEqual({ width: 400, height: 300 });
    expect(fitPatch(picture, { width: 33 })).toEqual({ width: 33, height: 24.75 });
    // Neither side is made less than a point.
    expect(fitPatch(picture, { width: 0 })).toEqual({ width: 1.33, height: 1 });
    expect(fitPatch(picture, { height: 0.5 })).toEqual({ width: 1.33, height: 1 });
  });

  it('is flipped by a field that says it is drawn mirrored, which it carries only while it is', () => {
    expect(canBeFlipped(picture)).toBe(true);
    expect(mirroredAcross(picture as ImageObject)).toEqual([]);
    expect(flipPatch(picture, 'horizontal')).toEqual({ flipHorizontal: true });
    expect(flipPatch(picture, 'vertical')).toEqual({ flipVertical: true });

    const across = { ...picture, flipHorizontal: true } as LessonObject;
    expect(mirroredAcross(across as ImageObject)).toEqual(['horizontal']);
    // Flipped back, it carries no field at all, as it did before it was ever flipped.
    expect(flipPatch(across, 'horizontal')).toEqual({ flipHorizontal: undefined });
    // Each way is said by itself: one flipped both ways carries both.
    expect(flipPatch(across, 'vertical')).toEqual({ flipVertical: true });
    expect(mirroredAcross({ ...across, flipVertical: true } as ImageObject)).toEqual(['horizontal', 'vertical']);
    // A file may say false, which is read as it means.
    expect(mirroredAcross({ ...picture, flipHorizontal: false, flipVertical: false } as ImageObject)).toEqual([]);
    expect(flipPatch({ ...picture, flipVertical: false } as LessonObject, 'vertical')).toEqual({ flipVertical: true });
  });

  it('is asked of any object, and only a picture is ever mirrored, whatever fields another kind carries', async () => {
    const { text, shape, line, ink } = await oneOfEach();
    for (const object of [text, shape, line, ink, star]) {
      expect(mirroredAcross(object), object.type).toEqual([]);
      // A field this build keeps and does not read on that kind, or one a newer build wrote on a kind of its own.
      expect(mirroredAcross({ ...object, flipHorizontal: true, flipVertical: true } as LessonObject), object.type).toEqual([]);
    }
  });

  it('is flipped as it is seen when it is turned: mirrored in its own box and turned the other way by as much, about its middle', () => {
    const turned = { ...picture, ...turnPatchOf(picture, 90, page, noText)! } as LessonObject;
    // On its side it covers 65 to 215 across and 35 to 235 down. Mirrored left to right, it is on its other side in the same place.
    const flipped = { ...turned, ...flipPatch(turned, 'horizontal')! } as LessonObject;
    expect(flipped).toMatchObject({ x: 65, y: 235, rotation: 270, flipHorizontal: true });
    expect(middleOf(flipped, page, noText)).toEqual([140, 135]);
    expect(boundsOf(flipped, page, noText)).toEqual(boundsOf(turned, page, noText));
    expect({ ...flipped, ...flipPatch(flipped, 'horizontal')! }).toEqual(turned);

    // Top to bottom is the same turn the other way, and the other field.
    expect(flipPatch(turned, 'vertical')).toEqual({ x: 65, y: 235, rotation: 270, flipVertical: true });
  });

  it('keeps its corner and its angle when it is upside down, where turning it the other way is no turn at all', () => {
    const upsideDown = { ...picture, ...turnPatchOf(picture, 180, page, noText)! } as LessonObject;
    expect(flipPatch(upsideDown, 'horizontal')).toEqual({ flipHorizontal: true });
  });

  it('is where it was, and as it was, after two flips the same way, at any angle', () => {
    for (const angle of [0, 20, 45, 90, 123.45, 180, 211.37, 270, 359.99]) {
      const turned = (angle === 0 ? picture : { ...picture, ...turnPatchOf(picture, angle, page, noText)! }) as LessonObject;
      for (const way of ['horizontal', 'vertical'] as const) {
        const once = { ...turned, ...flipPatch(turned, way)! } as LessonObject;
        // Its middle stays, to within the hundredth of a point its corner is saved to.
        const [wasX, wasY] = middleOf(turned, page, noText)!;
        const [x, y] = middleOf(once, page, noText)!;
        expect(Math.max(Math.abs(x - wasX), Math.abs(y - wasY)), `${angle} ${way}`).toBeLessThanOrEqual(0.005 + 1e-9);
        const twice = { ...once, ...flipPatch(once, way)! } as LessonObject;
        expect(JSON.stringify(twice), `${angle} ${way}`).toBe(JSON.stringify(turned));
      }
    }
  });

  it('is exactly back after two flips at the angles whose sines are a half, whatever hundredths its place and size are on', () => {
    // Half of a size in hundredths can put the corner on half a hundredth, where a rounding there and a rounding back need not agree.
    const awkward = { ...picture, x: 243.64, y: 320.75, width: 34.21, height: 42.31, rotation: 30 } as LessonObject;
    const twice = { ...awkward, ...flipPatch(awkward, 'vertical')! } as LessonObject;
    expect({ ...twice, ...flipPatch(twice, 'vertical')! }).toEqual(awkward);

    // The same numbers every run: a small generator of its own, not the clock's.
    let seed = 20261215;
    const next = (): number => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const hundredths = (from: number, to: number): number => Math.round((from + next() * (to - from)) * 100) / 100;
    for (const angle of [30, 150, 210, 330, 45, 60, 89.99, 90, 123.45, 270, 0.01, 359.99]) {
      for (let round = 0; round < 500; round++) {
        const turned = { ...picture, x: hundredths(0, 600), y: hundredths(0, 700), width: hundredths(5, 300), height: hundredths(5, 300), rotation: angle } as LessonObject;
        const way = round % 2 === 0 ? 'horizontal' : 'vertical';
        const once = { ...turned, ...flipPatch(turned, way)! } as LessonObject;
        const [wasX, wasY] = middleOf(turned, page, noText)!;
        const [x, y] = middleOf(once, page, noText)!;
        expect(Math.max(Math.abs(x - wasX), Math.abs(y - wasY)), `${JSON.stringify(turned)} ${way}`).toBeLessThanOrEqual(0.005 + 1e-9);
        // And back, and there and back four times more: it is where it began every time.
        let now = once;
        for (let flips = 1; flips < 10; flips++) {
          now = { ...now, ...flipPatch(now, way)! } as LessonObject;
          if (flips % 2 === 1) expect(JSON.stringify(now), `${JSON.stringify(turned)} ${way} after ${flips + 1} flips`).toBe(JSON.stringify(turned));
        }
      }
    }
  });

  it('carries no angle after a flip that leaves it upright, as nothing upright does', () => {
    // An angle a file may hold that is a hair from upright: the other way round, on the hundredths, is no angle at all.
    for (const rotation of [0.004, 359.997]) {
      const patch = flipPatch({ ...picture, x: 100, y: 100, width: 50, height: 40, rotation } as LessonObject, 'horizontal')!;
      expect(patch, String(rotation)).toEqual({ x: 100, y: 100, rotation: undefined, flipHorizontal: true });
      expect('rotation' in patch && patch.rotation === undefined, String(rotation)).toBe(true);
    }
  });

  it('is never put at a nought with a minus sign, which is not what is saved', () => {
    // Turned 30 degrees and two hundredths tall, its corner goes a hundredth to the left: from 0.006, to nothing.
    const patch = flipPatch({ ...picture, x: 0.006, y: 0.004, width: 0.02, height: 0.02, rotation: 30 } as LessonObject, 'horizontal') as { x: number; y: number };
    expect(Object.is(patch.x, 0)).toBe(true);
    const back = flipPatch({ ...picture, x: 0.004, y: 0.006, width: 0.02, height: 0.02, rotation: 330 } as LessonObject, 'horizontal') as { x: number; y: number };
    expect(Object.is(back.y, 0)).toBe(true);
  });

  it('is turned half-way round by a flip each way, which is what the two mirrorings together come to', () => {
    const turned = { ...picture, ...turnPatchOf(picture, 30, page, noText)! } as LessonObject;
    const across = { ...turned, ...flipPatch(turned, 'horizontal')! } as LessonObject;
    const both = { ...across, ...flipPatch(across, 'vertical')! } as LessonObject;
    // Its box is where it began, at the angle it began at: only the picture in it is the other way up.
    expect(both).toEqual({ ...turned, flipHorizontal: true, flipVertical: true });
  });
});

describe('a polygon', () => {
  const page = { id: 'p1', size: [612, 792] as [number, number], background: null, objects: [triangle] };
  const noText = (): never => {
    throw new Error('A polygon has no text to measure.');
  };
  const pointsOf = (object: LessonObject): number[][] => (object as unknown as { points: number[][] }).points;

  it('is called a polygon, and has a kind of its own for its icon', () => {
    expect(objectName(triangle)).toBe('Polygon');
    expect(objectKind(triangle)).toBe('polygon');
  });

  it('is where the top-left of the box around its corners is, and is moved corner by corner, to a hundredth of a point', () => {
    expect(positionOf(triangle)).toEqual([40, 60]);
    expect(movePatch(triangle, 1.234, -2.345)).toEqual({ points: [[41.23, 57.66], [241.23, 207.66], [41.23, 207.66]] });
  });

  it('covers the box around its corners, without the half of its outline that lies outside that, as a rectangle does', () => {
    expect(boundsOf(triangle, page, noText)).toEqual({ left: 40, top: 60, width: 200, height: 150 });
  });

  it('can be a button, is dragged while teaching unless it is locked, and can be copied', () => {
    expect(canHaveTapAction(triangle)).toBe(true);
    expect(canMoveInClass(triangle)).toBe(true);
    expect(canMoveInClass({ ...triangle, locked: true })).toBe(false);
    expect(canBeCopied(triangle)).toBe(true);
  });

  it('is turned about the middle of the box around its corners, by a saved angle and nothing else, as ink is', () => {
    expect(rotationOf(triangle)).toBe(0);
    expect(angleOf(triangle)).toBe(0);
    expect(spineOf(triangle)).toBeNull();
    expect(middleOf(triangle, page, noText)).toEqual([140, 135]);

    const patch = turnPatchOf(triangle, 90, page, noText)!;
    expect(patch).toEqual({ rotation: 90 });
    const turned = { ...triangle, ...patch } as LessonObject;
    expect(angleOf(turned)).toBe(90);
    expect(middleOf(turned, page, noText)).toEqual([140, 135]);
    // On its side, it covers a box as tall as it was wide.
    expect(boundsOf(turned, page, noText)).toEqual({ left: 65, top: 35, width: 150, height: 200 });
    // Turned back, it carries no angle at all.
    expect(turnPatchOf(turned, -90, page, noText)).toEqual({ rotation: undefined });
  });

  it('is never worn by turning: a hundred turns of 3.7 degrees and back leave every corner where it was', () => {
    let turned = triangle;
    for (let turn = 0; turn < 100; turn++) turned = { ...turned, ...turnPatchOf(turned, 3.7, page, noText)! } as LessonObject;
    expect(rotationOf(turned)).toBe(10);
    for (let turn = 0; turn < 100; turn++) turned = { ...turned, ...turnPatchOf(turned, -3.7, page, noText)! } as LessonObject;
    expect(turned).toEqual({ ...triangle, rotation: undefined });
  });

  it('is flipped by mirroring its corners in the box around them, and twice is exactly back', () => {
    expect(canBeFlipped(triangle)).toBe(true);
    const across = flipPatch(triangle, 'horizontal')!;
    expect(across).toEqual({ points: [[240, 60], [40, 210], [240, 210]] });
    expect(flipPatch({ ...triangle, ...across } as LessonObject, 'horizontal')).toEqual({ points: pointsOf(triangle) });
    const down = flipPatch(triangle, 'vertical')!;
    expect(down).toEqual({ points: [[40, 210], [240, 60], [40, 60]] });
    expect(flipPatch({ ...triangle, ...down } as LessonObject, 'vertical')).toEqual({ points: pointsOf(triangle) });
  });

  it('is exactly back after two flips whatever hundredths its corners are on', () => {
    const odd = { ...triangle, points: [[40.01, 60.37], [240.02, 210.98], [39.99, 107.55], [77.77, 150.05]] } as LessonObject;
    for (const way of ['horizontal', 'vertical'] as const) {
      const once = { ...odd, ...flipPatch(odd, way)! } as LessonObject;
      expect(pointsOf(once)).not.toEqual(pointsOf(odd));
      expect(flipPatch(once, way)).toEqual({ points: pointsOf(odd) });
    }
  });

  it('is flipped as it is seen when it is turned: mirrored in its own box and turned the other way by as much', () => {
    const turned = { ...triangle, rotation: 30 } as LessonObject;
    const flipped = { ...turned, ...flipPatch(turned, 'horizontal')! } as LessonObject;
    expect(flipped).toMatchObject({ points: [[240, 60], [40, 210], [240, 210]], rotation: 330 });
    expect(middleOf(flipped, page, noText)).toEqual([140, 135]);
    expect({ ...flipped, ...flipPatch(flipped, 'horizontal')! }).toEqual(turned);
  });

  it('is placed and sized by the box around its corners, as a rectangle is by its own', () => {
    expect(frameOf(triangle)).toEqual({ x: 40, y: 60, width: 200, height: 150 });
    expect(resizingOf(triangle)).toEqual({ by: 'box', smallest: 1 });
  });

  it('is fitted to a box by having its corners spread through it, each as far along as it was', () => {
    expect(fitPatch(triangle, { x: 10, y: 20, width: 400, height: 75 })).toEqual({ points: [[10, 20], [410, 95], [10, 95]] });
    expect(fitPatch(triangle, { width: 100 })).toEqual({ points: [[40, 60], [140, 210], [40, 210]] });
    expect(fitPatch(triangle, { height: 33.33 })).toEqual({ points: [[40, 60], [240, 93.33], [40, 93.33]] });
    const inside = { ...triangle, points: [[40, 60], [240, 210], [40, 210], [90, 172.5]] } as LessonObject;
    expect(fitPatch(inside, { width: 20, height: 300 })).toEqual({ points: [[40, 60], [60, 360], [40, 360], [45, 285]] });
  });

  it('is moved, corner for corner, when only its place is given', () => {
    expect(fitPatch(triangle, { x: 50.5 })).toEqual({ points: [[50.5, 60], [250.5, 210], [50.5, 210]] });
    expect(fitPatch(triangle, { x: 0, y: 0 })).toEqual({ points: [[0, 0], [200, 150], [0, 150]] });
  });

  it('is never less than a point across or down', () => {
    expect(fitPatch(triangle, { width: 0.2, height: -4 })).toEqual({ points: [[40, 60], [41, 61], [40, 61]] });
  });

  it('is left as it is, with the very corners it had, by a box it already fills', () => {
    expect(fitPatch(triangle, { x: 40, y: 60, width: 200, height: 150 })).toEqual({});
    expect(fitPatch(triangle, { width: 200 })).toEqual({});
  });

  it('with every corner in one line across or down has no width or height to be given, and keeps the other', () => {
    const upright = { ...triangle, points: [[40, 60], [40, 100], [40, 200]] } as LessonObject;
    expect(fitPatch(upright, { width: 50 })).toEqual({});
    expect(fitPatch(upright, { width: 50, height: 70 })).toEqual({ points: [[40, 60], [40, 80], [40, 130]] });
  });

  it('that is turned is placed by the top-left corner of its box as that is drawn, which a new size leaves where it is', () => {
    const turned = { ...triangle, rotation: 90 } as LessonObject;
    // On its side about 140, 135, the corner that was top-left is at the top-right.
    expect(frameOf(turned)).toEqual({ x: 215, y: 35, width: 200, height: 150 });
    const narrower = { ...turned, ...fitPatch(turned, { width: 100 })! } as LessonObject;
    expect(pointsOf(narrower)).toEqual([[90, 10], [190, 160], [90, 160]]);
    expect(frameOf(narrower)).toEqual({ x: 215, y: 35, width: 100, height: 150 });
    // Typing the place it shows changes nothing, and another place moves it there.
    expect(fitPatch(turned, { x: 215, y: 35 })).toEqual({});
    expect(frameOf({ ...turned, ...fitPatch(turned, { x: 300 })! } as LessonObject)).toEqual({ x: 300, y: 35, width: 200, height: 150 });
  });

  it('has its size on the hundredths, as its corners are, without the stray digits a subtraction leaves', () => {
    // 40.4 less 10.1 is 30.299999999999997 as the sum is done.
    const odd = { ...triangle, points: [[10.1, 5], [40.4, 5.7], [20, 45.4]] } as LessonObject;
    expect(frameOf(odd)).toEqual({ x: 10.1, y: 5, width: 30.3, height: 40.4 });
    expect(frameOf({ ...odd, rotation: 180 } as LessonObject)).toEqual({ x: 40.4, y: 45.4, width: 30.3, height: 40.4 });
    // The size it shows, typed back, is nothing to do.
    expect(fitPatch(odd, { width: 30.3 })).toEqual({});
    expect(fitPatch(odd, { width: 30.3, height: 40.4 })).toEqual({});
    expect(fitPatch(odd, { x: 20.1, width: 30.3 })).toEqual({ points: [[20.1, 5], [50.4, 5.7], [30, 45.4]] });
  });

  it('that is turned to a slant shows its place to a hundredth of a point', () => {
    const slanted = { ...triangle, rotation: 30 } as LessonObject;
    const frame = frameOf(slanted)!;
    expect(frame).toEqual({ x: 90.9, y: 20.05, width: 200, height: 150 });
    expect(fitPatch(slanted, { x: frame.x, y: frame.y })).toEqual({});
  });
});
