import { expect } from 'vitest';
import { validateLesson } from '../../src/format';
import type { Page, TextObject } from '../../src/format';
import { edit } from '../../src/model';
import type { Bounds, Command, LessonDocument, Locks, Rubbed, TextMeasurer } from '../../src/model';

/**
 * What the tests of editing actions share: a stand-in for the screen, and a
 * way to run an action that holds it to the rules every action keeps.
 */

/**
 * Where a stand-in for the screen has a box's words, across a box this wide:
 * its longest line, every letter half its font size wide, set to the left,
 * the middle or the right as the box sets its lines. Words too long for the
 * box are taken to fill it.
 */
export function wordsAcross(text: TextObject, boxWidth: number): { left: number; width: number } {
  const longest = Math.max(...text.text.split('\n').map((line) => line.length)) * (text.fontSize / 2);
  const width = Math.min(longest, boxWidth);
  const spare = boxWidth - width;
  return { left: text.align === 'left' ? 0 : text.align === 'center' ? spare / 2 : spare, width };
}

/** Stands in for the screen: every letter is half its font size wide, and a line is 1.25 times it tall. */
export const measureText: TextMeasurer = (text, pageWidth) => {
  const longest = Math.max(...text.text.split('\n').map((line) => line.length)) * (text.fontSize / 2);
  const width = text.autoWidth ? Math.min(longest, pageWidth - text.x) : text.width;
  return { width, height: text.text.split('\n').length * text.fontSize * 1.25, words: wordsAcross(text, width) };
};

/** Makes everything inside a value impossible to alter, so that any attempt to throws. */
export function deepFreeze(value: unknown): void {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const inner of Object.values(value)) deepFreeze(inner);
}

/**
 * Runs an action, checks the lesson is still a valid one, then checks that
 * undo puts back exactly what was there and redo does the action again.
 *
 * Everything inside the lesson is frozen first. An action must put changed
 * copies in place of what it changes, and never alter a page, an object or a
 * stroke that is already there. If one tried, this would throw.
 */
export function run(doc: LessonDocument, command: Command | null): void {
  expect(command, 'the action had something to do').not.toBeNull();
  deepFreeze(doc.lesson.pages);
  const before = structuredClone(doc.lesson);
  const pagesBefore = doc.lesson.pages;
  doc.execute(command!);
  expect(validateLesson(doc.lesson)).toMatchObject({ ok: true });
  const after = structuredClone(doc.lesson);

  expect(doc.undo()).toBe(true);
  expect(doc.lesson).toEqual(before);
  // Undo puts back the very pages there were, so every field is in the order it was in.
  expect(doc.lesson.pages).toBe(pagesBefore);
  expect(JSON.stringify(doc.lesson)).toBe(JSON.stringify(before));
  expect(doc.redo()).toBe(true);
  expect(doc.lesson).toEqual(after);
}

/**
 * What an eraser leaves of a page's strokes once it has been rubbed along a
 * path, from each place to the next, as the Eraser tool rubs from one report
 * of the pointer to the next. One place is an eraser pressed and lifted.
 */
export function rubbedAlong(page: Page, path: ReadonlyArray<readonly [number, number]>, radius: number, permanentToo: boolean, locks: Locks = 'kept'): Rubbed {
  let rubbed: Rubbed = new Map();
  path.forEach((to, index) => {
    rubbed = edit.rubbedBy(page, rubbed, path[index - 1] ?? to, to, radius, permanentToo, locks);
  });
  return rubbed;
}

/** Gives a way to ask a lesson for the id of a new object, as the editing functions that copy are handed one. */
export const ids = (doc: LessonDocument): (() => string) => () => doc.newId('o');

/** A box on the page, by its left and top edges and its size. */
export const box = (left: number, top: number, width: number, height: number): Bounds => ({ left, top, width, height });
