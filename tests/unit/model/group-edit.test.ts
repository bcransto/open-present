import { describe, expect, it } from 'vitest';
import { parseClip, serializeClip } from '../../../src/format';
import type { AssetMap, LessonObject, Page } from '../../../src/format';
import { LessonDocument, edit, updateObject } from '../../../src/model';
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
