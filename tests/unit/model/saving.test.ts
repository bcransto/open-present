import { describe, expect, it } from 'vitest';
import { LessonDocument, fileNameFor, setTitle, titleFromFileName } from '../../../src/model';
import { sampleLesson } from '../../helpers/sample';

function openSample(options?: { readOnly?: boolean; unsaved?: boolean }): LessonDocument {
  return new LessonDocument({ lesson: sampleLesson(), assets: new Map() }, options);
}

describe('fileNameFor', () => {
  it('adds the lesson extension', () => {
    expect(fileNameFor('Energy Transfer')).toBe('Energy Transfer.op');
  });

  it('replaces characters a file name cannot hold', () => {
    expect(fileNameFor('Unit 3/4: Waves?')).toBe('Unit 3-4- Waves-.op');
    expect(fileNameFor('a\\b*c"d<e>f|g')).toBe('a-b-c-d-e-f-g.op');
  });

  it('never gives a hidden or empty file name', () => {
    expect(fileNameFor('')).toBe('Untitled Lesson.op');
    expect(fileNameFor('   ')).toBe('Untitled Lesson.op');
    expect(fileNameFor('.notes')).toBe('notes.op');
  });

  it('gives a name that reads back as the same title', () => {
    for (const title of ['Energy Transfer', 'Unit 3.2 notes', 'Énergie — 能量']) {
      expect(titleFromFileName(fileNameFor(title))).toBe(title);
    }
  });
});

describe('a lesson that starts out unsaved', () => {
  it('is dirty from the start, as a lesson just made from a PDF is', () => {
    expect(openSample({ unsaved: true }).isDirty).toBe(true);
    expect(openSample().isDirty).toBe(false);
  });

  it('stays dirty however much is undone', () => {
    const doc = openSample({ unsaved: true });
    doc.execute(setTitle('One'));
    doc.undo();
    expect(doc.isDirty).toBe(true);
  });

  it('is clean once saved, and tracks changes from there', () => {
    const doc = openSample({ unsaved: true });
    doc.markSaved();
    expect(doc.isDirty).toBe(false);

    doc.execute(setTitle('One'));
    expect(doc.isDirty).toBe(true);
    doc.undo();
    expect(doc.isDirty).toBe(false);
  });
});

describe('retitle', () => {
  it('sets the title without adding a step to undo', () => {
    const doc = openSample();
    doc.retitle('Heat');
    expect(doc.lesson.title).toBe('Heat');
    expect(doc.canUndo).toBe(false);
    expect(doc.isDirty).toBe(false);
  });

  it('tells listeners only when the title changes', () => {
    const doc = openSample();
    let calls = 0;
    doc.subscribe(() => calls++);
    doc.retitle('Energy Transfer');
    expect(calls).toBe(0);
    doc.retitle('Heat');
    expect(calls).toBe(1);
  });

  it('leaves a read-only lesson alone', () => {
    const doc = openSample({ readOnly: true });
    doc.retitle('Heat');
    expect(doc.lesson.title).toBe('Energy Transfer');
  });
});
