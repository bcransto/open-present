import { describe, expect, it } from 'vitest';
import type { LessonObject } from '../../../src/format';
import { asPrepared, isMadeInClass, movedInClassOn } from '../../../src/model';
import { sampleLesson } from '../../helpers/sample';

/** The sample page's hidden text box, `o1`, frozen so that any attempt to alter it throws. */
const text = (): LessonObject => Object.freeze(sampleLesson().pages[0]!.objects[0]!);

describe('an object as it was prepared', () => {
  it('is the object without how far it was moved in class, every other field in its place', () => {
    const moved: LessonObject = Object.freeze({ ...text(), movedInClass: [40, -12] as [number, number], locked: true });
    const prepared = asPrepared(moved);

    expect(prepared).not.toHaveProperty('movedInClass');
    expect(prepared).toEqual({ ...text(), locked: true });
    expect(Object.keys(prepared)).toEqual(Object.keys(moved).filter((key) => key !== 'movedInClass'));
    // The original is frozen: it was not altered to make the other.
    expect(moved.movedInClass).toEqual([40, -12]);
  });

  it('is the very same object when it was never moved', () => {
    const still = text();
    expect(asPrepared(still)).toBe(still);
  });
});

describe('what was made in class', () => {
  it('is whatever is on the class layer, of any kind, and nothing on a layer that is prepared', () => {
    for (const layer of ['base', 'middle', 'upper'] as const) expect(isMadeInClass({ ...text(), layer })).toBe(false);
    expect(isMadeInClass({ ...text(), layer: 'class' })).toBe(true);
    expect(isMadeInClass({ id: 'k1', type: 'ink', layer: 'class', z: 0, color: '#000000', width: 2, points: [[0, 0, 0.5]] })).toBe(true);
  });
});

describe('what on a page has been moved in class', () => {
  const page = () => sampleLesson().pages[0]!;

  it('is nothing on a page as it was prepared', () => {
    expect(movedInClassOn(page())).toEqual([]);
  });

  it('is each object that is shown somewhere else while teaching, in the order they sit on the page', () => {
    const prepared = page();
    const [first, second, third] = prepared.objects;
    const moved = { ...prepared, objects: [{ ...first!, movedInClass: [40, -12] }, second!, { ...third!, movedInClass: [0, 3.5] }, ...prepared.objects.slice(3)] } as typeof prepared;
    expect(movedInClassOn(moved).map((object) => object.id)).toEqual([first!.id, third!.id]);
  });

  it('is not one that was dragged and ended where it began', () => {
    const prepared = page();
    const [first, ...rest] = prepared.objects;
    const back = { ...prepared, objects: [{ ...first!, movedInClass: [0, 0] }, ...rest] } as typeof prepared;
    expect(movedInClassOn(back)).toEqual([]);
  });
});
