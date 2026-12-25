import { describe, expect, it } from 'vitest';
import { CommandError, blankLesson, pageInViewAfter, pageNumbered } from '../../../src/model';

/**
 * Which page is in view after the lesson's pages change. Each row is the
 * pages before, the pages after, the page that was in view, and the page that
 * should be in view now.
 */
describe('pageInViewAfter', () => {
  const rows: Array<[what: string, before: string[], after: string[], inView: string, now: string]> = [
    ['nothing about the pages changed', ['a', 'b', 'c'], ['a', 'b', 'c'], 'b', 'b'],
    ['the page in view was moved later', ['a', 'b', 'c'], ['a', 'c', 'b'], 'b', 'b'],
    ['the page in view was moved earlier', ['a', 'b', 'c'], ['b', 'a', 'c'], 'b', 'b'],
    ['another page was moved', ['a', 'b', 'c'], ['c', 'a', 'b'], 'a', 'a'],
    ['a page was added after the one in view', ['a', 'b'], ['a', 'n', 'b'], 'a', 'n'],
    ['the page in view was duplicated', ['a', 'b'], ['a', 'n', 'b'], 'a', 'n'],
    ['the page in view was deleted from the middle', ['a', 'b', 'c'], ['a', 'c'], 'b', 'c'],
    ['the first page was deleted while in view', ['a', 'b', 'c'], ['b', 'c'], 'a', 'b'],
    ['the last page was deleted while in view', ['a', 'b', 'c'], ['a', 'b'], 'c', 'b'],
    ['another page was deleted', ['a', 'b', 'c'], ['a', 'b'], 'a', 'a'],
    ['a deleted page came back on undo', ['a', 'c'], ['a', 'b', 'c'], 'c', 'b'],
    ['a deleted page came back while a far page was in view', ['a', 'c', 'd'], ['a', 'b', 'c', 'd'], 'd', 'b'],
    ['a new page was taken away again on undo', ['a', 'n', 'b'], ['a', 'b'], 'n', 'b'],
    ['a new last page was taken away again on undo', ['a', 'n'], ['a'], 'n', 'a'],
    ['a move was undone', ['a', 'c', 'b'], ['a', 'b', 'c'], 'b', 'b'],
  ];

  for (const [what, before, after, inView, now] of rows) {
    it(`shows ${now} when ${what}`, () => {
      expect(pageInViewAfter(before, after, inView)).toBe(now);
    });
  }
});

describe('the page a number names, counting from 1', () => {
  // The one rule for a page that is asked for by its number: the app's own page in view, a step, and a picture of a page all ask here.
  it('is that page, and for a number no page has, a refusal that says how many pages there are', () => {
    const lesson = blankLesson().lesson;
    expect(pageNumbered(lesson, 1)).toBe(lesson.pages[0]);
    for (const number of [0, 2, -1, 1.5, Number.NaN]) {
      expect(() => pageNumbered(lesson, number), String(number)).toThrow(new CommandError(`There is no page ${number}. The lesson has 1.`));
    }
  });
});
