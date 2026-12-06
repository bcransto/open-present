import { expect } from 'vitest';
import { validateLesson } from '../../src/format';
import type { Command, LessonDocument, TextMeasurer } from '../../src/model';

/**
 * What the tests of editing actions share: a stand-in for the screen, and a
 * way to run an action that holds it to the rules every action keeps.
 */

/** Stands in for the screen: every letter is half its font size wide, and a line is 1.25 times it tall. */
export const measureText: TextMeasurer = (text, pageWidth) => {
  const longest = Math.max(...text.text.split('\n').map((line) => line.length)) * (text.fontSize / 2);
  const width = text.autoWidth ? Math.min(longest, pageWidth - text.x) : text.width;
  return { width, height: text.text.split('\n').length * text.fontSize * 1.25 };
};

/** Makes everything inside a value impossible to alter, so that any attempt to throws. */
function deepFreeze(value: unknown): void {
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
