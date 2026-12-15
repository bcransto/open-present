import { describe, expect, it } from 'vitest';
import { LESSON_EXTENSION, isLessonFileName } from '../../../src/model';

describe('a lesson file, by its name', () => {
  it('ends in .op, in capitals or not, and is not told by anything else in its name', () => {
    expect(LESSON_EXTENSION).toBe('.op');
    for (const name of ['Energy.op', 'Energy.OP', 'Chapter 1.2.op', '.op']) expect(isLessonFileName(name), name).toBe(true);
    for (const name of ['Energy', 'Energy.txt', 'Energy.op.txt', 'op', 'Energy.opx', '']) expect(isLessonFileName(name), name).toBe(false);
  });
});
