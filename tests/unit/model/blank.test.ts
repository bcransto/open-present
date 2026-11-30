import { describe, expect, it } from 'vitest';
import { readLessonFile, validateLesson, validatePage, writeLessonFile } from '../../../src/format';
import { LessonDocument, addPage, blankLesson, blankPage } from '../../../src/model';

describe('blankPage', () => {
  it('is US Letter, upright or on its side', () => {
    expect(blankPage('p1', 'portrait').size).toEqual([612, 792]);
    expect(blankPage('p1', 'landscape').size).toEqual([792, 612]);
  });

  it('is empty and valid', () => {
    const page = blankPage('p7', 'landscape');
    expect(page).toEqual({ id: 'p7', size: [792, 612], background: null, objects: [], classInk: [] });
    expect(validatePage(page)).toMatchObject({ ok: true });
  });

  it('shares nothing with the page before it', () => {
    const first = blankPage('p1', 'portrait');
    const second = blankPage('p2', 'portrait');
    expect(second.size).not.toBe(first.size);
    expect(second.objects).not.toBe(first.objects);
    expect(second.classInk).not.toBe(first.classInk);
  });
});

describe('blankLesson', () => {
  it('is a valid lesson with one portrait page', () => {
    const { lesson, assets } = blankLesson();
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
    expect(lesson.pages).toEqual([blankPage('p1', 'portrait')]);
    expect(lesson.title).toBe('Untitled Lesson');
    expect(assets.size).toBe(0);
  });

  it('takes a title', () => {
    expect(blankLesson('Waves').lesson.title).toBe('Waves');
  });

  it('survives a save and reopen', () => {
    const file = blankLesson();
    expect(readLessonFile(writeLessonFile(file)).lesson).toEqual(file.lesson);
  });

  it('takes more blank pages through the document', () => {
    const doc = new LessonDocument(blankLesson());
    doc.execute(addPage(blankPage(doc.newId('p'), 'landscape')));
    doc.execute(addPage(blankPage(doc.newId('p'), 'portrait'), 1));
    expect(doc.lesson.pages.map((page) => page.id)).toEqual(['p1', 'p3', 'p2']);
    expect(validateLesson(doc.lesson)).toMatchObject({ ok: true });
  });
});
