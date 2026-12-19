import { describe, expect, it } from 'vitest';
import type { InkObject, Lesson } from '../../../src/format';
import { LessonDocument, blankLesson, edit } from '../../../src/model';
import type { Rubbed } from '../../../src/model';

/**
 * A rub that cuts many strokes must not look through the whole lesson once
 * for each of them: in a lesson that carries weeks of class ink that is a
 * freeze when the eraser lifts. Every look through the lesson, for the ids
 * in use or for the buttons that show a stroke, asks each page for its
 * objects, so what is counted here is how often a page the rub never
 * touches is asked for them.
 */
describe('what a rub of the eraser costs', () => {
  /** A lesson whose first page has upright lines of class ink side by side, 10 apart, and a few pages more. */
  function lined(strokes: number): Lesson {
    const { lesson } = blankLesson();
    const ink = Array.from({ length: strokes }, (_, index): InkObject => {
      const x = 10 + index * 10;
      return { id: `k${index + 1}`, type: 'ink', layer: 'class', z: index, color: '#1c2530', width: 3, points: [[x, 100, 0.5], [x, 200, 0.5]] };
    });
    const [first] = lesson.pages;
    lesson.pages = [{ ...first!, size: [2000, 792], objects: ink }, { ...first!, id: 'p2' }, { ...first!, id: 'p3' }];
    return lesson;
  }

  /** How many times the lesson's last page is asked for its objects while a rub straight across so many strokes of the first is made into a step, done, undone and done again. */
  function looks(cut: number): number {
    const lesson = lined(80);
    const doc = new LessonDocument({ lesson, assets: new Map() });
    const page = lesson.pages[0]!;
    const rubbed: Rubbed = edit.rubbedBy(page, new Map(), [0, 150], [cut * 10 + 4, 150], 4, false);
    expect(rubbed.size).toBe(cut);

    const other = lesson.pages[2]!;
    const objects = other.objects;
    let asked = 0;
    Object.defineProperty(other, 'objects', {
      get: () => {
        asked += 1;
        return objects;
      },
    });
    const command = edit.rubOut(page, rubbed, (prefix) => doc.newId(prefix))!;
    doc.execute(command);
    doc.undo();
    doc.redo();
    // Each stroke is left as two.
    expect(lesson.pages[0]!.objects).toHaveLength(80 + cut);
    expect(lesson.pages[2]).toBe(other);
    return asked;
  }

  it('is the same number of looks through the lesson however many strokes it cut', () => {
    const few = looks(3);
    expect(looks(60)).toBe(few);
    // And few of them: not one for each object on the page.
    expect(few).toBeGreaterThan(0);
    expect(few).toBeLessThan(10);
  });
});
