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

/** Gives out `c1`, `c2` and so on for objects, and `n1`, `n2` and so on for groups. */
function counters(): (kind: 'o' | 'g') => string {
  const last = { o: 0, g: 0 };
  return (kind) => `${kind === 'o' ? 'c' : 'n'}${++last[kind]}`;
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

  it('gives the copies of a group a group of their own, and leaves the originals in theirs', () => {
    const [text, button, stroke] = objects() as [LessonObject, LessonObject, LessonObject];
    const grouped = deepFreeze([{ ...text, group: 'g1' }, button, { ...stroke, group: 'g1' }]);
    const copies = copiesOf(grouped, counters());

    expect(copies.map((copy) => [copy.id, copy.group])).toEqual([['c1', 'n1'], ['c2', undefined], ['c3', 'n1']]);
    expect(copies[1]).not.toHaveProperty('group');
    expect(grouped.map((original) => original.group)).toEqual(['g1', undefined, 'g1']);
    for (const copy of copies) expect(validateObject(copy)).toMatchObject({ ok: true });
  });

  it('gives each group among the copies its own, in the order the groups are first met', () => {
    const [text, button, stroke] = objects() as [LessonObject, LessonObject, LessonObject];
    const grouped = deepFreeze([
      { ...text, group: 'b' },
      { ...button, group: 'a' },
      { ...stroke, group: 'b' },
      { ...button, id: 'o8', group: 'a' },
    ]);
    expect(copiesOf(grouped, counters()).map((copy) => copy.group)).toEqual(['n1', 'n2', 'n1', 'n2']);
  });

  it('puts a member copied without the rest of its group in no group, and asks for no id for one', () => {
    const [text, button] = objects() as [LessonObject, LessonObject];
    const asked: string[] = [];
    const next = counters();
    const copies = copiesOf(deepFreeze([{ ...text, group: 'g1' }, button]), (kind) => {
      asked.push(kind);
      return next(kind);
    });
    expect(copies[0]).not.toHaveProperty('group');
    expect(asked).toEqual(['o', 'o']);
  });

  it('asks for every object’s id before any group’s, and keeps the group where it was among a copy’s fields', () => {
    const [text, , stroke] = objects() as [LessonObject, LessonObject, LessonObject];
    const { id, ...rest } = text;
    // The group is the second of its fields, as it would be in an object that had it from the start.
    const first = { id, group: 'g1', ...rest } as LessonObject;
    const asked: string[] = [];
    const next = counters();
    const copies = copiesOf(deepFreeze([first, { ...stroke, group: 'g1' }]), (kind) => {
      asked.push(kind);
      return next(kind);
    });
    expect(asked).toEqual(['o', 'o', 'g']);
    expect(Object.keys(copies[0]!)).toEqual(Object.keys(first));
  });
});
