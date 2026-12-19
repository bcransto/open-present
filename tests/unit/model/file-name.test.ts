import { describe, expect, it } from 'vitest';
import { LESSON_EXTENSION, fileNameFor, isLessonFileName } from '../../../src/model';

describe('a lesson file, by its name', () => {
  it('ends in .op, in capitals or not, and is not told by anything else in its name', () => {
    expect(LESSON_EXTENSION).toBe('.op');
    for (const name of ['Energy.op', 'Energy.OP', 'Chapter 1.2.op', '.op']) expect(isLessonFileName(name), name).toBe(true);
    for (const name of ['Energy', 'Energy.txt', 'Energy.op.txt', 'op', 'Energy.opx', '']) expect(isLessonFileName(name), name).toBe(false);
  });
});

describe('a name made fit for a file', () => {
  it('has a dash for each character that cannot be seen or that turns the text around, so that no name can pass for another', () => {
    const unseen = {
      'zero-width space': '\u200b',
      'zero-width joiner': '\u200d',
      'soft hyphen': '\u00ad',
      'right-to-left override': '\u202e',
      'left-to-right mark': '\u200e',
      'line separator': '\u2028',
      'paragraph separator': '\u2029',
      'byte order mark': '\ufeff',
    };
    for (const [what, character] of Object.entries(unseen)) expect(fileNameFor(`Energy${character}Transfer`), what).toBe('Energy-Transfer.op');
  });

  it('keeps letters, accents, other scripts and pictures as they are', () => {
    for (const title of ['Énergie cinétique', 'Ενέργεια', 'エネルギー', 'Energy 😀 Transfer', 'Chapter 1.2']) expect(fileNameFor(title)).toBe(`${title}.op`);
  });
});
