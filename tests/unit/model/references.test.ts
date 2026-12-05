import { describe, expect, it } from 'vitest';
import { validateObject } from '../../../src/format';
import type { LessonObject, ShapeObject } from '../../../src/format';
import { copiesOf } from '../../../src/model';
import { sampleLesson } from '../../helpers/sample';

/** Makes everything inside a value impossible to alter, so that any attempt to throws. */
function deepFreeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const inner of Object.values(value)) deepFreeze(inner);
  return value;
}

/** The sample page's objects: a hidden text box `o1`, a button `o2` that shows it, a stroke of ink `o3`, and class ink `k1`. */
const objects = (): LessonObject[] => deepFreeze(sampleLesson().pages[0]!.objects);

/** Gives out `c1`, `c2` and so on. */
function counter(): () => string {
  let last = 0;
  return () => `c${++last}`;
}

describe('copiesOf', () => {
  it('gives each copy a fresh id, in the order given, and is otherwise the same object', () => {
    const originals = objects();
    const copies = copiesOf(originals, counter());

    expect(copies.map((copy) => copy.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect(copies[0]).toEqual({ ...originals[0], id: 'c1' });
    expect(copies[2]).toEqual({ ...originals[2], id: 'c3' });
    for (const copy of copies) expect(validateObject(copy)).toMatchObject({ ok: true });
    // The originals are frozen: had a copy been made by altering one, this would have thrown.
    expect(originals.map((original) => original.id)).toEqual(['o1', 'o2', 'o3', 'k1']);
  });

  it('points a link between two of the copies at the copy, not the original', () => {
    const [, button] = copiesOf(objects(), counter());
    expect(button!.onTap).toEqual({ toggle: ['c1'] });
  });

  it('leaves out a link to anything that was not copied', () => {
    const [text, button] = objects() as [LessonObject, ShapeObject, LessonObject];
    const reaching: ShapeObject = { ...button, onTap: { toggle: ['o9', 'o1', 'o3'] } };
    const [, copy] = copiesOf([text, reaching], counter());
    expect(copy!.onTap).toEqual({ toggle: ['c1'] });
  });

  it('gives a copy no action at all when none of what it showed was copied with it', () => {
    const [, button] = objects();
    const [copy] = copiesOf([button!], counter());
    expect(copy).not.toHaveProperty('onTap');
    expect(copy).toMatchObject({ id: 'c1', label: 'Reveal' });
  });

  it('carries over fields this version does not know, and keeps every field in its place', () => {
    const [text, button] = objects() as [LessonObject, ShapeObject, LessonObject];
    const newer = { ...button, sparkle: 3, onTap: { toggle: ['o1'], after: 'fade' } } as ShapeObject;
    const [, copy] = copiesOf([text, newer], counter());
    expect(copy).toMatchObject({ sparkle: 3, onTap: { toggle: ['c1'], after: 'fade' } });
    expect(Object.keys(copy!)).toEqual(Object.keys(newer));
  });
});
