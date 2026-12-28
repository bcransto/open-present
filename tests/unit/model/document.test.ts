import { describe, expect, it } from 'vitest';
import {
  CommandError,
  LessonDocument,
  addObject,
  edit,
  removeObjects,
  setTitle,
  updateObject,
} from '../../../src/model';
import { sampleLesson } from '../../helpers/sample';

function openSample(options?: { readOnly?: boolean }): LessonDocument {
  return new LessonDocument({ lesson: sampleLesson(), assets: new Map() }, options);
}

describe('undo and redo', () => {
  it('starts with nothing to undo or redo', () => {
    const doc = openSample();
    expect(doc.canUndo).toBe(false);
    expect(doc.canRedo).toBe(false);
    expect(doc.undoLabel).toBeNull();
    expect(doc.redoLabel).toBeNull();
    expect(doc.undo()).toBe(false);
    expect(doc.redo()).toBe(false);
  });

  it('undoes commands latest first and redoes them in the original order', () => {
    const doc = openSample();
    doc.execute(setTitle('One'));
    doc.execute(setTitle('Two'));
    doc.execute(setTitle('Three'));

    expect(doc.undo()).toBe(true);
    expect(doc.lesson.title).toBe('Two');
    expect(doc.undo()).toBe(true);
    expect(doc.lesson.title).toBe('One');

    expect(doc.redo()).toBe(true);
    expect(doc.lesson.title).toBe('Two');
    expect(doc.redo()).toBe(true);
    expect(doc.lesson.title).toBe('Three');
    expect(doc.redo()).toBe(false);
  });

  it('returns the lesson to its opening state when everything is undone', () => {
    const doc = openSample();
    doc.execute(updateObject('p1', 'o1', { x: 400 }, 'Move'));
    doc.execute(removeObjects('p1', ['o1']));
    doc.execute(setTitle('Heat'));
    while (doc.undo());
    expect(doc.lesson).toStrictEqual(sampleLesson());
  });

  it('forgets what could be redone once a new command runs', () => {
    const doc = openSample();
    doc.execute(setTitle('One'));
    doc.undo();
    expect(doc.canRedo).toBe(true);

    doc.execute(setTitle('Two'));
    expect(doc.canRedo).toBe(false);
    expect(doc.redo()).toBe(false);
    expect(doc.lesson.title).toBe('Two');
  });

  it('names the commands that undo and redo would act on', () => {
    const doc = openSample();
    doc.execute(setTitle('One'));
    doc.execute(updateObject('p1', 'o1', { x: 1 }, 'Move'));
    expect(doc.undoLabel).toBe('Move');
    doc.undo();
    expect(doc.undoLabel).toBe('Rename Lesson');
    expect(doc.redoLabel).toBe('Move');
  });

  it('records nothing when a command is refused', () => {
    const doc = openSample();
    expect(() => doc.execute(updateObject('p1', 'o9', { x: 1 }))).toThrow(CommandError);
    expect(doc.canUndo).toBe(false);
    expect(doc.isDirty).toBe(false);
    expect(doc.lesson).toStrictEqual(sampleLesson());
  });
});

describe('unsaved changes', () => {
  it('is clean when opened and dirty after a change', () => {
    const doc = openSample();
    expect(doc.isDirty).toBe(false);
    doc.execute(setTitle('One'));
    expect(doc.isDirty).toBe(true);
  });

  it('marked as not saved has changes that are not saved, whatever is undone, until it is next saved, and says that it has changed', () => {
    const doc = openSample();
    doc.execute(setTitle('One'));
    doc.markSaved();
    let told = 0;
    doc.subscribe(() => (told += 1));
    doc.markUnsaved();
    expect([doc.isDirty, told]).toEqual([true, 1]);
    doc.undo();
    expect(doc.isDirty).toBe(true);
    doc.markSaved();
    expect(doc.isDirty).toBe(false);
  });

  it('saved as it stood when it was written is still changed, if it was changed while the save was under way', () => {
    const doc = openSample();
    doc.execute(setTitle('One'));
    const written = doc.savePoint;
    doc.execute(setTitle('Two'));
    doc.markSaved(written);
    expect(doc.isDirty).toBe(true);
    // Back as it was written, it is as it was saved.
    doc.undo();
    expect(doc.isDirty).toBe(false);
    doc.redo();
    expect(doc.isDirty).toBe(true);
    // And a change undone and another made in its place is not what was saved either.
    doc.undo();
    doc.undo();
    doc.execute(setTitle('Three'));
    expect(doc.isDirty).toBe(true);
  });

  it('saved as it stood when it was written, with nothing changed since, is saved, though it was a lesson that had never been', () => {
    const doc = new LessonDocument({ lesson: sampleLesson(), assets: new Map() }, { unsaved: true });
    expect(doc.isDirty).toBe(true);
    doc.markSaved(doc.savePoint);
    expect(doc.isDirty).toBe(false);
  });

  it('is clean again after saving, and after undoing back to the saved state', () => {
    const doc = openSample();
    doc.execute(setTitle('One'));
    doc.markSaved();
    expect(doc.isDirty).toBe(false);

    doc.execute(setTitle('Two'));
    expect(doc.isDirty).toBe(true);
    doc.undo();
    expect(doc.isDirty).toBe(false);
    doc.undo();
    expect(doc.isDirty).toBe(true);
    doc.redo();
    expect(doc.isDirty).toBe(false);
  });

  it('is clean when a change to a fresh lesson is undone', () => {
    const doc = openSample();
    doc.execute(setTitle('One'));
    doc.undo();
    expect(doc.isDirty).toBe(false);
  });

  it('stays dirty when the saved state can no longer be reached', () => {
    const doc = openSample();
    doc.execute(setTitle('One'));
    doc.markSaved();
    doc.undo();
    doc.execute(setTitle('Two'));
    doc.undo();
    expect(doc.lesson.title).toBe('Energy Transfer');
    expect(doc.isDirty).toBe(true);
  });

  it('tells the same command run twice apart', () => {
    const doc = openSample();
    const nudge = updateObject('p1', 'o1', { z: 9 });
    doc.execute(nudge);
    doc.markSaved();
    doc.execute(nudge);
    expect(doc.isDirty).toBe(true);
  });
});

describe('listeners', () => {
  it('hears about every change, undo, redo and save', () => {
    const doc = openSample();
    let calls = 0;
    doc.subscribe(() => calls++);

    doc.execute(setTitle('One'));
    doc.undo();
    doc.redo();
    doc.markSaved();
    expect(calls).toBe(4);
  });

  it('hears nothing when nothing happened', () => {
    const doc = openSample();
    let calls = 0;
    doc.subscribe(() => calls++);

    doc.undo();
    doc.redo();
    expect(() => doc.execute(updateObject('p1', 'o9', { x: 1 }))).toThrow();
    expect(calls).toBe(0);
  });

  it('stops hearing once unsubscribed', () => {
    const doc = openSample();
    let calls = 0;
    const stop = doc.subscribe(() => calls++);
    doc.execute(setTitle('One'));
    stop();
    doc.execute(setTitle('Two'));
    expect(calls).toBe(1);
  });
});

describe('a read-only lesson', () => {
  it('refuses every change', () => {
    const doc = openSample({ readOnly: true });
    expect(() => doc.execute(setTitle('One'))).toThrow(CommandError);
    expect(doc.lesson.title).toBe('Energy Transfer');
    expect(doc.canUndo).toBe(false);
  });
});

describe('newId', () => {
  it('gives the next number after the highest in use for that prefix', () => {
    const doc = openSample();
    expect(doc.newId('o')).toBe('o4');
    expect(doc.newId('p')).toBe('p2');
    expect(doc.newId('k')).toBe('k2');
  });

  it('gives an id for a group that no group in the lesson has, counting the groups on every page', () => {
    const lesson = sampleLesson();
    expect(new LessonDocument({ lesson: sampleLesson(), assets: new Map() }).newId('g')).toBe('g1');

    Object.assign(lesson.pages[0]!.objects[0]!, { group: 'g4' });
    Object.assign(lesson.pages[0]!.objects[1]!, { group: 'g4' });
    lesson.pages.push({ id: 'p2', size: [612, 792], background: null, objects: [{ ...lesson.pages[0]!.objects[2]!, id: 'o9', group: 'g7' }] });
    const doc = new LessonDocument({ lesson, assets: new Map() });
    expect(doc.newId('g')).toBe('g8');
    expect(doc.newId('g')).toBe('g9');
    // A group's id is not an object's: each kind counts on from its own.
    expect(doc.newId('o')).toBe('o10');
  });

  it('never gives a page the id of a page the lesson had when it was opened, though that page has been deleted since', () => {
    // What was copied before the page went still names it, and a new page with its id would be taken for it.
    const lesson = sampleLesson();
    lesson.pages.push({ id: 'p2', size: [612, 792], background: null, objects: [] }, { id: 'p3', size: [612, 792], background: null, objects: [] });
    const doc = new LessonDocument({ lesson, assets: new Map() });
    doc.execute(edit.deletePage(doc.lesson.pages[2]!));
    expect(doc.newId('p')).toBe('p4');
  });

  it('never gives a page an id that a jump in the opened lesson names, though no page has it', () => {
    // A copy of the app from before jumps leaves such a jump when it deletes the page.
    const lesson = sampleLesson();
    Object.assign(lesson.pages[0]!.objects[0]!, { jump: { to: 'page', page: 'p6' } });
    const doc = new LessonDocument({ lesson, assets: new Map() });
    expect(doc.newId('p')).toBe('p7');
  });

  it('never gives the same id twice, even if the first was not used', () => {
    const doc = openSample();
    expect(doc.newId('o')).toBe('o4');
    expect(doc.newId('o')).toBe('o5');
  });

  it('does not give out the id of a deleted object that undo could bring back', () => {
    const doc = openSample();
    const id = doc.newId('o');
    doc.execute(addObject('p1', { id, type: 'ink', layer: 'upper', z: 1, color: '#000000', width: 2, points: [[0, 0, 0.5]] }));
    doc.execute(removeObjects('p1', [id]));

    const next = doc.newId('o');
    expect(next).not.toBe(id);
    doc.undo();
    expect(doc.lesson.pages[0]!.objects.map((object) => object.id)).toContain(id);
    expect(doc.lesson.pages[0]!.objects.map((object) => object.id)).not.toContain(next);
  });

  it('skips ids that do not follow the pattern', () => {
    const lesson = sampleLesson();
    lesson.pages[0]!.objects[0]!.id = 'title-box';
    lesson.pages[0]!.objects[1]!.id = 'o12';
    const doc = new LessonDocument({ lesson, assets: new Map() });
    expect(doc.newId('o')).toBe('o13');
  });
});
