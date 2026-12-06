import { describe, expect, it } from 'vitest';
import type { LessonObject, Page } from '../../../src/format';
import { canBeGrouped, groupedWith, leftAlone, movedTogetherInClass, toBeGrouped, wholeGroups, selectableOn } from '../../../src/model';

function deepFreeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null) return value;
  Object.freeze(value);
  for (const inner of Object.values(value)) deepFreeze(inner);
  return value;
}

const shape = (id: string, more: object = {}): LessonObject =>
  ({ id, type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 100, y: 100, width: 100, height: 50, fill: '#d6ecf3', stroke: null, strokeWidth: 0, ...more }) as LessonObject;

const ink = (id: string, more: object = {}): LessonObject =>
  ({ id, type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 3, points: [[300, 300, 0.5], [340, 320, 0.5]], ...more }) as LessonObject;

/** An object of a kind this build does not know, as a newer build might write it, in a group there. */
const star = { id: 'o9', type: 'star', layer: 'middle', z: 9, x: 100, y: 100, points: 5, group: 'g2' } as LessonObject;

/**
 * A page with two groups and some objects in neither.
 *
 *   g1: a shape `o1`, a locked shape `o2` and a stroke of permanent ink `o3`
 *   g2: a shape `o4`, a shape on Upper `o5`, and a kind from a newer build `o9`
 *   in no group: a shape `o6`, a shape `o7` that is the only one with its group, and class ink `k1`
 */
const page: Page = deepFreeze({
  id: 'p1',
  size: [612, 792],
  background: null,
  objects: [
    shape('o1', { group: 'g1' }),
    shape('o2', { group: 'g1', locked: true }),
    ink('o3', { group: 'g1' }),
    shape('o4', { group: 'g2' }),
    shape('o5', { group: 'g2', layer: 'upper' }),
    shape('o6'),
    shape('o7', { group: 'g3' }),
    ink('k1', { layer: 'class' }),
    star,
  ],
});

const ids = (objects: readonly LessonObject[]): string[] => objects.map((object) => object.id);

describe('what is grouped with what', () => {
  it('is every object on the page that shares a group with one of those named, in the page’s own order', () => {
    expect(ids(groupedWith(page, ['o3']))).toEqual(['o1', 'o2', 'o3']);
    expect(ids(groupedWith(page, ['o5', 'o1']))).toEqual(['o1', 'o2', 'o3', 'o4', 'o5', 'o9']);
  });

  it('is nothing for objects in no group, and for what is not on the page', () => {
    expect(groupedWith(page, ['o6', 'k1', 'o99'])).toEqual([]);
  });

  it('takes an object that is the only one with its group for one in a group still, so that the field can be taken off it', () => {
    expect(ids(groupedWith(page, ['o7']))).toEqual(['o7']);
  });
});

describe('what a click on the page selects', () => {
  it('is the object and everything grouped with it that can be selected on the page', () => {
    // The locked member is left out, as a click and a box leave any locked object out.
    expect(wholeGroups(page, ['o1'], 'kept')).toEqual(['o1', 'o3']);
    expect(wholeGroups(page, ['o1'], 'ignored')).toEqual(['o1', 'o2', 'o3']);
  });

  it('keeps what was named, in the order it was named, and adds the rest of each group after it', () => {
    expect(wholeGroups(page, ['o6', 'o5', 'o3'], 'kept')).toEqual(['o6', 'o5', 'o3', 'o1', 'o4']);
  });

  it('never adds a kind from a newer build, which is not drawn', () => {
    expect(wholeGroups(page, ['o4'], 'ignored')).toEqual(['o4', 'o5']);
  });

  it('is just what was named when none of it is in a group', () => {
    expect(wholeGroups(page, ['o6'], 'kept')).toEqual(['o6']);
    expect(wholeGroups(page, ['o7'], 'kept')).toEqual(['o7']);
    expect(wholeGroups(page, [], 'kept')).toEqual([]);
  });

  it('adds nothing to everything that can be selected on the page, which Select All selects', () => {
    for (const locks of ['kept', 'ignored'] as const) {
      const all = selectableOn(page, locks);
      expect(wholeGroups(page, all, locks)).toEqual(all);
    }
  });
});

describe('what grouping makes one group of', () => {
  it('is the objects named, when there are two or more', () => {
    expect(ids(toBeGrouped(page, ['o6', 'o7']))).toEqual(['o6', 'o7']);
    expect(toBeGrouped(page, ['o6'])).toEqual([]);
    expect(toBeGrouped(page, [])).toEqual([]);
  });

  it('takes in the whole of any group one of them is in, the locked member too', () => {
    expect(ids(toBeGrouped(page, ['o6', 'o1']))).toEqual(['o1', 'o2', 'o3', 'o6']);
    expect(ids(toBeGrouped(page, ['o1', 'o4']))).toEqual(['o1', 'o2', 'o3', 'o4', 'o5']);
  });

  it('is nothing when they are one group already', () => {
    expect(toBeGrouped(page, ['o1', 'o2', 'o3'])).toEqual([]);
    expect(toBeGrouped(page, ['o1'])).toEqual([]);
  });

  it('leaves out class ink and a kind from a newer build', () => {
    expect(canBeGrouped(page.objects.find((object) => object.id === 'k1')!)).toBe(false);
    expect(canBeGrouped(star)).toBe(false);
    expect(toBeGrouped(page, ['o6', 'k1'])).toEqual([]);
    // The kind from a newer build stays behind, and is then the only one left in the group the others came from.
    const members = toBeGrouped(page, ['o6', 'k1', 'o7', 'o9']);
    expect(ids(members)).toEqual(['o4', 'o5', 'o6', 'o7']);
    expect(ids(leftAlone(page, ids(members)))).toEqual(['o9']);
  });
});

describe('what is left the only one of its group', () => {
  it('is the last member, when the rest of a group of two or three is taken away', () => {
    expect(ids(leftAlone(page, ['o1', 'o3']))).toEqual(['o2']);
    expect(ids(leftAlone(page, ['o4', 'o9']))).toEqual(['o5']);
  });

  it('is the same when the rest are not removed but taken into another group', () => {
    expect(ids(leftAlone(page, ['o4', 'o5']))).toEqual(['o9']);
  });

  it('is nobody while two members are left, or when the whole group goes', () => {
    expect(leftAlone(page, ['o1'])).toEqual([]);
    expect(leftAlone(page, ['o1', 'o2', 'o3'])).toEqual([]);
    expect(leftAlone(page, ['o6'])).toEqual([]);
  });
});

describe('what a drag of one object moves while teaching', () => {
  const byId = (id: string): LessonObject => page.objects.find((object) => object.id === id)!;

  it('is the object and whatever is grouped with it that is moved in class: not a locked member, and not ink', () => {
    expect(ids(movedTogetherInClass(page, byId('o1')))).toEqual(['o1']);
    expect(ids(movedTogetherInClass(page, byId('o4')))).toEqual(['o4', 'o5']);
  });

  it('is the object alone when it is in no group', () => {
    expect(ids(movedTogetherInClass(page, byId('o6')))).toEqual(['o6']);
  });

  it('is nothing for an object that is not moved in class itself', () => {
    expect(movedTogetherInClass(page, byId('o2'))).toEqual([]);
    expect(movedTogetherInClass(page, byId('o3'))).toEqual([]);
  });
});
