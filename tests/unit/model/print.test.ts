import { describe, expect, it } from 'vitest';
import type { Lesson, LessonObject, Page } from '../../../src/format';
import { AS_CLASS_STARTS, LessonDocument, PRINTED_AS_USUAL, edit, sheetsToPrint } from '../../../src/model';
import type { ClassSoFar, PrintChoices } from '../../../src/model';
import { allObjectsLessonFile } from '../../helpers/all-objects';
import { deepFreeze, measureText } from '../../helpers/editing';

/**
 * What is printed: which pages, and each as what. The lesson is the one that
 * holds one of everything. Its first page, a portrait one, has class ink
 * (`k1`, `k2`), a shape drawn in class (`o19`), an answer that starts hidden
 * (`o6`) and the button that shows it (`o5`). Its second is landscape and
 * holds nothing from a class.
 */

/** The lesson after a class: an ellipse and a button dragged while teaching, on the first page. Frozen, so that any attempt to alter it throws. */
async function taught(): Promise<Lesson> {
  const doc = new LessonDocument(await allObjectsLessonFile());
  doc.execute(edit.moveInClass(doc.lesson.pages[0]!, ['o7'], -30, 5, measureText)!);
  doc.execute(edit.moveInClass(doc.lesson.pages[0]!, ['o5'], 10, 20, measureText)!);
  deepFreeze(doc.lesson);
  return doc.lesson;
}

/** A class in which a tap has shown the answer that starts hidden, and another has hidden the ellipse and the line. */
const tapped: ClassSoFar = { shown: new Map([['o6', true], ['o7', false], ['o8', false]]), trail: [] };

const choosing = (choices: Partial<PrintChoices>): PrintChoices => ({ ...PRINTED_AS_USUAL, ...choices });
const ids = (page: Page): string[] => page.objects.map((object) => object.id);
const byId = (page: Page, id: string): LessonObject => page.objects.find((object) => object.id === id)!;

describe('what is printed unless something else is chosen', () => {
  it('is every page, as prepared, with what starts hidden left out', () => {
    expect(PRINTED_AS_USUAL).toEqual({ pages: 'all', as: 'prepared', classInk: true, showHidden: false });
  });
});

describe('which pages are printed', () => {
  it('is every page of the lesson, in its order', async () => {
    const lesson = await taught();
    const sheets = sheetsToPrint(lesson, choosing({ pages: 'all' }), { pageIndex: 1, class: AS_CLASS_STARTS });
    expect(sheets.map((sheet) => sheet.page.id)).toEqual(['p1', 'p2']);
  });

  it('is the page in view alone, when that is chosen', async () => {
    const lesson = await taught();
    const sheets = sheetsToPrint(lesson, choosing({ pages: 'this' }), { pageIndex: 1, class: AS_CLASS_STARTS });
    expect(sheets.map((sheet) => sheet.page.id)).toEqual(['p2']);
  });

  it('is one sheet for a lesson of one page, either way', async () => {
    const lesson = await taught();
    const one: Lesson = { ...lesson, pages: [lesson.pages[1]!] };
    for (const pages of ['all', 'this'] as const) {
      expect(sheetsToPrint(one, choosing({ pages }), { pageIndex: 0, class: AS_CLASS_STARTS })).toHaveLength(1);
    }
  });
});

describe('the paper a sheet is printed on', () => {
  it('is its own page’s size, in points, whatever the other pages are', async () => {
    const lesson = await taught();
    const sheets = sheetsToPrint(lesson, PRINTED_AS_USUAL, { pageIndex: 0, class: AS_CLASS_STARTS });
    expect(sheets.map((sheet) => sheet.paper)).toEqual([[612, 792], [792, 612]]);
  });
});

describe('a page printed as prepared', () => {
  it('is the page as Reset Page would leave it: nothing made in class on it, and nothing moved', async () => {
    const lesson = await taught();
    const [first, second] = sheetsToPrint(lesson, PRINTED_AS_USUAL, { pageIndex: 0, class: AS_CLASS_STARTS });

    // The same lesson, reset: what a reset leaves is the one saying of how a page starts.
    const reset = new LessonDocument({ lesson: structuredClone(lesson), assets: new Map() });
    reset.execute(edit.resetLesson(reset.lesson)!);
    expect(first!.page).toEqual(reset.lesson.pages[0]);
    expect(second!.page).toEqual(reset.lesson.pages[1]);

    expect(ids(first!.page)).not.toContain('k1');
    expect(ids(first!.page)).not.toContain('o19');
    expect(byId(first!.page, 'o7')).not.toHaveProperty('movedInClass');
  });

  it('is the very page, when a class has left nothing on it', async () => {
    const lesson = await taught();
    const [, second] = sheetsToPrint(lesson, PRINTED_AS_USUAL, { pageIndex: 0, class: AS_CLASS_STARTS });
    expect(second!.page).toBe(lesson.pages[1]);
  });

  it('leaves out what starts hidden and shows what starts shown, whatever taps have done in this class', async () => {
    const lesson = await taught();
    for (const now of [AS_CLASS_STARTS, tapped]) {
      const [first] = sheetsToPrint(lesson, PRINTED_AS_USUAL, { pageIndex: 0, class: now });
      expect([...first!.hidden]).toEqual(['o6']);
    }
  });

  it('shows what starts hidden too, for an answer key, when that is chosen', async () => {
    const lesson = await taught();
    const [first] = sheetsToPrint(lesson, choosing({ showHidden: true }), { pageIndex: 0, class: tapped });
    expect([...first!.hidden]).toEqual([]);
    expect(ids(first!.page)).toContain('o6');
  });

  it('has no class ink whatever is chosen of class ink, which is a choice of the other way of printing', async () => {
    const lesson = await taught();
    for (const classInk of [true, false]) {
      const [first] = sheetsToPrint(lesson, choosing({ as: 'prepared', classInk }), { pageIndex: 0, class: AS_CLASS_STARTS });
      expect(ids(first!.page).filter((id) => id.startsWith('k'))).toEqual([]);
    }
  });
});

describe('a page printed as it stands now', () => {
  it('is the very page, with its class ink, what was made in class and what was moved', async () => {
    const lesson = await taught();
    const [first] = sheetsToPrint(lesson, choosing({ as: 'now' }), { pageIndex: 0, class: AS_CLASS_STARTS });
    expect(first!.page).toBe(lesson.pages[0]);
    expect(byId(first!.page, 'o7').movedInClass).toEqual([-30, 5]);
  });

  it('leaves out what is not showing now: what starts hidden unless a tap has shown it, and what a tap has hidden', async () => {
    const lesson = await taught();
    const starting = sheetsToPrint(lesson, choosing({ as: 'now' }), { pageIndex: 0, class: AS_CLASS_STARTS });
    expect([...starting[0]!.hidden]).toEqual(['o6']);
    const after = sheetsToPrint(lesson, choosing({ as: 'now' }), { pageIndex: 0, class: tapped });
    expect([...after[0]!.hidden].sort()).toEqual(['o7', 'o8']);
  });

  it('shows everything on the page when hidden objects are to be shown: what no tap has shown yet, and what a tap has hidden', async () => {
    const lesson = await taught();
    const [first] = sheetsToPrint(lesson, choosing({ as: 'now', showHidden: true }), { pageIndex: 0, class: tapped });
    expect([...first!.hidden]).toEqual([]);
  });

  it('is without its class ink when that is not wanted, and keeps everything else of the class', async () => {
    const lesson = await taught();
    const [first, second] = sheetsToPrint(lesson, choosing({ as: 'now', classInk: false }), { pageIndex: 0, class: AS_CLASS_STARTS });
    expect(ids(first!.page)).toEqual(ids(lesson.pages[0]!).filter((id) => id !== 'k1' && id !== 'k2'));
    // The shape drawn in class is no ink, and what was dragged is still where it was dragged to.
    expect(ids(first!.page)).toContain('o19');
    expect(byId(first!.page, 'o7')).toBe(byId(lesson.pages[0]!, 'o7'));
    // A page with no class ink is the very page.
    expect(second!.page).toBe(lesson.pages[1]);
  });
});
