import { describe, expect, it } from 'vitest';
import { parseClip, serializeClip } from '../../../src/format';
import type { InkObject, AssetMap, LessonObject, Page, TextObject } from '../../../src/format';
import { LessonDocument, addObject, edit, textStyleOf, updateObject } from '../../../src/model';
import type { IdPrefix } from '../../../src/model';
import { allObjectsLessonFile } from '../../helpers/all-objects';
import { measureText, run } from '../../helpers/editing';

/** No files: none of the objects these tests copy needs one. */
const noFiles: AssetMap = new Map();

/**
 * Groups, through the editing actions, on a lesson with no screen. Each test
 * opens the lesson that holds one of everything and puts some of its first
 * page in groups, as the file would hold them:
 *
 *   g1: the button `o5`, its hidden answer `o6` and the stroke of ink `o10`
 *   g2: the ellipse `o7` and the line `o8`
 */
async function open(): Promise<{ doc: LessonDocument; page: () => Page; second: () => Page; newId: (kind: IdPrefix) => string; asked: string[] }> {
  const file = await allObjectsLessonFile();
  const groups: Record<string, string> = { o5: 'g1', o6: 'g1', o10: 'g1', o7: 'g2', o8: 'g2' };
  for (const object of file.lesson.pages[0]!.objects) {
    const group = groups[object.id];
    if (group) object.group = group;
  }
  const doc = new LessonDocument(file);
  const asked: string[] = [];
  const newId = (kind: IdPrefix): string => {
    const id = doc.newId(kind);
    asked.push(id);
    return id;
  };
  return { doc, page: () => doc.lesson.pages[0]!, second: () => doc.lesson.pages[1]!, newId, asked };
}

const byId = <T extends LessonObject = LessonObject>(page: Page, id: string): T =>
  page.objects.find((object) => object.id === id) as T;

/** Which group each of these objects is in, in the order asked: `undefined` for none. */
const groupsOf = (page: Page, ...ids: string[]): Array<string | undefined> => ids.map((id) => byId(page, id).group);

describe('grouping', () => {
  it('gives two or more objects one group, as one step that undo takes back', async () => {
    const { doc, page } = await open();
    run(doc, edit.groupObjects(page(), ['o2', 'o3', 'o4'], () => doc.newId('g')));

    expect(doc.undoLabel).toBe('Group');
    expect(groupsOf(page(), 'o2', 'o3', 'o4')).toEqual(['g3', 'g3', 'g3']);
    // Nothing else about them changes, and nothing else on the page does.
    expect(byId(page(), 'o2')).toMatchObject({ layer: 'middle', z: 0, x: 100, y: 122 });
    expect(groupsOf(page(), 'o1', 'o5', 'o7')).toEqual([undefined, 'g1', 'g2']);
    doc.undo();
    expect(byId(page(), 'o2')).not.toHaveProperty('group');
    expect(doc.canUndo).toBe(false);
  });

  it('groups objects on different layers, each staying in its own', async () => {
    const { doc, page } = await open();
    run(doc, edit.groupObjects(page(), ['o1', 'o2', 'o12'], () => doc.newId('g')));
    expect(['o1', 'o2', 'o12'].map((id) => [byId(page(), id).layer, byId(page(), id).group])).toEqual([
      ['base', 'g3'],
      ['middle', 'g3'],
      ['upper', 'g3'],
    ]);
  });

  it('makes one group of things already in groups, with every member of each', async () => {
    const { doc, page } = await open();
    // One member of each group is named, and an object in neither.
    run(doc, edit.groupObjects(page(), ['o5', 'o8', 'o2'], () => doc.newId('g')));
    expect(groupsOf(page(), 'o2', 'o5', 'o6', 'o10', 'o7', 'o8')).toEqual(['g3', 'g3', 'g3', 'g3', 'g3', 'g3']);
  });

  it('leaves nothing behind as the only one of an old group: a member it cannot take loses that group in the same step', async () => {
    const { doc, page } = await open();
    // A kind of object from a newer build, in the group of the ellipse and the line, as that build might leave it.
    doc.execute(addObject('p1', { id: 'o50', type: 'star', layer: 'middle', z: 9, group: 'g2' }));

    run(doc, edit.groupObjects(page(), ['o7', 'o2'], () => doc.newId('g')));
    expect(groupsOf(page(), 'o2', 'o7', 'o8')).toEqual(['g3', 'g3', 'g3']);
    expect(byId(page(), 'o50')).not.toHaveProperty('group');
    expect(doc.undoLabel).toBe('Group');
    doc.undo();
    expect(groupsOf(page(), 'o7', 'o8', 'o50')).toEqual(['g2', 'g2', 'g2']);
    expect(byId(page(), 'o2')).not.toHaveProperty('group');
  });

  it('leaves two it cannot take in the group they were in', async () => {
    const { doc, page } = await open();
    for (const id of ['o50', 'o51']) doc.execute(addObject('p1', { id, type: 'star', layer: 'middle', z: 9, group: 'g2' }));
    run(doc, edit.groupObjects(page(), ['o7', 'o2'], () => doc.newId('g')));
    expect(groupsOf(page(), 'o50', 'o51')).toEqual(['g2', 'g2']);
  });

  it('takes a locked object into a group, which moves nothing', async () => {
    const { doc, page } = await open();
    doc.execute(updateObject('p1', 'o3', { locked: true }));
    run(doc, edit.groupObjects(page(), ['o2', 'o3'], () => doc.newId('g')));
    expect(byId(page(), 'o3')).toMatchObject({ locked: true, group: 'g3' });
  });

  it('has nothing to do for one object, for what is one group already, or for class ink, and takes no id', async () => {
    const { doc, page } = await open();
    const newId = (): string => {
      throw new Error('No id should have been asked for.');
    };
    expect(edit.groupObjects(page(), ['o2'], newId)).toBeNull();
    expect(edit.groupObjects(page(), [], newId)).toBeNull();
    expect(edit.groupObjects(page(), ['o5', 'o6', 'o10'], newId)).toBeNull();
    expect(edit.groupObjects(page(), ['o5'], newId)).toBeNull();
    expect(edit.groupObjects(page(), ['o2', 'k1', 'k2', 'o99'], newId)).toBeNull();
    expect(doc.newId('g')).toBe('g3');
  });
});

describe('ungrouping', () => {
  it('takes every member out of the group of any object named, as one step that undo takes back', async () => {
    const { doc, page } = await open();
    run(doc, edit.ungroupObjects(page(), ['o6']));

    expect(doc.undoLabel).toBe('Ungroup');
    for (const id of ['o5', 'o6', 'o10']) expect(byId(page(), id)).not.toHaveProperty('group');
    expect(groupsOf(page(), 'o7', 'o8')).toEqual(['g2', 'g2']);
    doc.undo();
    expect(groupsOf(page(), 'o5', 'o6', 'o10')).toEqual(['g1', 'g1', 'g1']);
  });

  it('ungroups every group named at once, and leaves alone what is in none', async () => {
    const { doc, page } = await open();
    run(doc, edit.ungroupObjects(page(), ['o5', 'o7', 'o2']));
    expect(page().objects.some((object) => 'group' in object)).toBe(false);
    doc.undo();
    expect(doc.canUndo).toBe(false);
  });

  it('puts an object back exactly as it was before it was grouped, field for field', async () => {
    const { doc, page } = await open();
    const before = JSON.stringify(byId(page(), 'o2'));
    doc.execute(edit.groupObjects(page(), ['o2', 'o3'], () => doc.newId('g'))!);
    doc.execute(edit.ungroupObjects(page(), ['o2'])!);
    expect(JSON.stringify(byId(page(), 'o2'))).toBe(before);
  });

  it('has nothing to do for objects in no group, or not on the page', async () => {
    const { page } = await open();
    expect(edit.ungroupObjects(page(), ['o2', 'o3', 'k1', 'o99'])).toBeNull();
    expect(edit.ungroupObjects(page(), [])).toBeNull();
  });
});

describe('a group that loses members', () => {
  it('is still a group while two are left', async () => {
    const { doc, page } = await open();
    run(doc, edit.deleteObjects(page(), ['o6']));
    expect(groupsOf(page(), 'o5', 'o10')).toEqual(['g1', 'g1']);
  });

  it('is no group once one is left: deleting the rest takes the group off the last, in the same step', async () => {
    const { doc, page } = await open();
    run(doc, edit.deleteObjects(page(), ['o5', 'o10']));

    expect(byId(page(), 'o6')).not.toHaveProperty('group');
    expect(doc.undoLabel).toBe('Delete');
    doc.undo();
    expect(groupsOf(page(), 'o5', 'o6', 'o10')).toEqual(['g1', 'g1', 'g1']);
    expect(doc.canUndo).toBe(false);
  });

  it('is no group when the one left is a locked member that a delete passed over', async () => {
    const { doc, page } = await open();
    doc.execute(updateObject('p1', 'o7', { locked: true }));
    run(doc, edit.deleteObjects(page(), ['o7', 'o8']));
    expect(byId(page(), 'o7')).toMatchObject({ locked: true });
    expect(byId(page(), 'o7')).not.toHaveProperty('group');
  });

  it('is no group after a cut that leaves one, and what was cut is pasted back as a group of its own', async () => {
    const { doc, page, newId } = await open();
    const cut = edit.cutObjects(page(), ['o5', 'o10'], noFiles)!;
    run(doc, cut.command);
    expect(byId(page(), 'o6')).not.toHaveProperty('group');
    expect(doc.undoLabel).toBe('Cut');

    const read = parseClip(serializeClip(cut.clip));
    if (!read.ok) throw new Error(`The clip did not come back: ${read.why}.`);
    run(doc, edit.pasteObjects(page(), read.clip, newId, measureText));
    expect(groupsOf(page(), 'o20', 'o21')).toEqual(['g3', 'g3']);
    expect(byId(page(), 'o6')).not.toHaveProperty('group');
  });

  it('is no group when the eraser takes all of all but one, as one step called Erase', async () => {
    const { doc, page, newId } = await open();
    doc.execute(edit.deleteObjects(page(), ['o6'])!);
    run(doc, edit.rubOut(page(), new Map([['o10', []], ['k1', []]]), newId));
    expect(byId(page(), 'o5')).not.toHaveProperty('group');
    expect(doc.undoLabel).toBe('Erase');
  });

  it('has both parts of a stroke that the eraser cuts in two in the stroke’s group', async () => {
    const { doc, page, newId } = await open();
    const points = byId<InkObject>(page(), 'o10').points;
    const [first, last] = [points[0], points.at(-1)];
    run(doc, edit.rubOut(page(), new Map([['o10', [[first!, [110, 640, 0.5]], [[480, 640, 0.5], last!]]]]), newId));
    expect(groupsOf(page(), 'o10', 'o20')).toEqual(['g1', 'g1']);
    expect(Object.keys(byId(page(), 'o20'))).toEqual(Object.keys(byId(page(), 'o10')));
  });

  it('is no group when a text box in it is left empty and removed', async () => {
    const { doc, page } = await open();
    doc.execute(edit.deleteObjects(page(), ['o10'])!);
    const answer = byId<TextObject>(page(), 'o6');
    run(doc, edit.editText(page(), answer, '', textStyleOf(answer), 0));
    expect(byId(page(), 'o5')).not.toHaveProperty('group');
    expect(doc.undoLabel).toBe('Delete Text');
  });

  it('is no group when resetting the page takes away a member that was drawn in class', async () => {
    const { doc, page } = await open();
    doc.execute(edit.groupObjects(page(), ['o12', 'o19'], () => doc.newId('g'))!);
    run(doc, edit.resetPage(page()));
    expect(byId(page(), 'o12')).not.toHaveProperty('group');
    expect(doc.undoLabel).toBe('Reset Page');
    doc.undo();
    expect(groupsOf(page(), 'o12', 'o19')).toEqual(['g3', 'g3']);
  });

  it('is left alone by a move to another layer, where a member is as much a member as it was', async () => {
    const { doc, page } = await open();
    run(doc, edit.sendToLayer(page(), ['o5'], 'base'));
    expect(groupsOf(page(), 'o5', 'o6', 'o10')).toEqual(['g1', 'g1', 'g1']);
  });
});

describe('copies of a group', () => {
  it('are a new group when pasted, on the page they came from or another, and the original is left in its own', async () => {
    const { doc, page, second, newId, asked } = await open();
    const read = parseClip(serializeClip(edit.copyObjects(page(), ['o5', 'o6', 'o10'], noFiles)!));
    if (!read.ok) throw new Error(`The clip did not come back: ${read.why}.`);

    run(doc, edit.pasteObjects(page(), read.clip, newId, measureText));
    // The lesson's ids ran to o19 and its groups to g2.
    expect(asked).toEqual(['o20', 'o21', 'o22', 'g3']);
    expect(groupsOf(page(), 'o20', 'o21', 'o22')).toEqual(['g3', 'g3', 'g3']);
    expect(groupsOf(page(), 'o5', 'o6', 'o10')).toEqual(['g1', 'g1', 'g1']);

    run(doc, edit.pasteObjects(second(), read.clip, newId, measureText));
    expect(groupsOf(second(), 'o23', 'o24', 'o25')).toEqual(['g4', 'g4', 'g4']);
    expect(doc.undoLabel).toBe('Paste');
  });

  it('are a new group when duplicated, one for each group duplicated', async () => {
    const { doc, page, newId, asked } = await open();
    run(doc, edit.duplicateObjects(page(), ['o5', 'o6', 'o10', 'o7', 'o8', 'o2'], newId, measureText));

    // From the bottom up: the heading o2, the button and answer, the ellipse and line, then the ink on Upper.
    expect(asked).toEqual(['o20', 'o21', 'o22', 'o23', 'o24', 'o25', 'g3', 'g4']);
    expect(groupsOf(page(), 'o20', 'o21', 'o22', 'o23', 'o24', 'o25')).toEqual([undefined, 'g3', 'g3', 'g4', 'g4', 'g3']);
    expect(byId(page(), 'o20')).not.toHaveProperty('group');
    expect(groupsOf(page(), 'o5', 'o6', 'o10', 'o7', 'o8')).toEqual(['g1', 'g1', 'g1', 'g2', 'g2']);
  });

  it('are a new group when dragged off with Option held', async () => {
    const { doc, page, newId } = await open();
    run(doc, edit.dragCopies(page(), ['o7', 'o8'], 30, 40, newId, measureText));
    expect(groupsOf(page(), 'o20', 'o21')).toEqual(['g3', 'g3']);
    expect(groupsOf(page(), 'o7', 'o8')).toEqual(['g2', 'g2']);
  });

  it('put a member copied without the rest of its group in no group', async () => {
    const { doc, page, newId, asked } = await open();
    run(doc, edit.duplicateObjects(page(), ['o5', 'o7'], newId, measureText));
    expect(asked).toEqual(['o20', 'o21']);
    expect(byId(page(), 'o20')).not.toHaveProperty('group');
    expect(byId(page(), 'o21')).not.toHaveProperty('group');
  });

  it('are groups of their own on a duplicated page, which the page they were copied from knows nothing of', async () => {
    const { doc, page, newId, asked } = await open();
    run(doc, edit.duplicatePage(doc.lesson, page(), newId));

    const copy = doc.lesson.pages[1]!;
    expect(asked.slice(-2)).toEqual(['g3', 'g4']);
    const grouped = copy.objects.filter((object) => object.group !== undefined).map((object) => object.group);
    expect(grouped.sort()).toEqual(['g3', 'g3', 'g3', 'g4', 'g4']);
    expect(groupsOf(page(), 'o5', 'o7')).toEqual(['g1', 'g2']);
  });

  it('keep a copy unlocked, as any copy is, and still in the copied group', async () => {
    const { doc, page, newId } = await open();
    doc.execute(updateObject('p1', 'o6', { locked: true }));
    run(doc, edit.duplicateObjects(page(), ['o5', 'o6', 'o10'], newId, measureText));
    expect(byId(page(), 'o21')).toMatchObject({ group: 'g3' });
    expect(byId(page(), 'o21')).not.toHaveProperty('locked');
  });
});
