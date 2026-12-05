import { describe, expect, it } from 'vitest';
import type { LessonObject } from '../../../src/format';
import { asPrepared } from '../../../src/model';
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
