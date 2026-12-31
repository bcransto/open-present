import type { Lesson, LessonFile, TextMarks, TextObject, TextRun } from '../../src/format';

/**
 * A lesson of text boxes with marks on their words, for the fixture that
 * proves saved bold, italic, underlined, lowered and raised words still open
 * and still look the same. Every list of marks is as the app writes one.
 *
 *   o1  a bold box, so every letter is bold, with one word italic besides
 *   o2  a bold word at the very start, an italic one in the middle, an
 *       underlined one at the very end
 *   o3  a letter below the line and one above it
 *   o4  marks together: three at once, and a bold letter above the line
 *   o5  bold from one line into the next, across the break
 *   o6  bold up to an emoji, which takes two places in the words, and
 *       underlined from the emoji on
 *   o7  a mark this version does not know, beside one it does: it is kept
 *   o8  a box that hugs its words, some of them bold, so it is as wide as
 *       they are drawn
 *   o9  centered words on three lines, with letters below and above the line
 *       on each, which stay as far apart as lines without
 */
export function formattedLessonFile(): Promise<LessonFile> {
  const words = { type: 'text', layer: 'middle', x: 60, width: 420, fontSize: 20, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  /** The marks on one stretch of a box's words, found by the words themselves so that the numbers cannot drift from them. */
  const on = (text: string, part: string, marks: TextMarks): TextRun => ({ start: text.indexOf(part), end: text.indexOf(part) + part.length, ...marks });
  const box = (id: string, y: number, text: string, runs: TextRun[], more: Partial<TextObject> = {}): TextObject => ({ id, ...words, z: Number(id.slice(1)) - 1, y, text, ...more, runs });

  const mixed = 'Bold, italic and underlined';
  const water = 'H2O and x2';
  const together = 'All three at once, and E=mc2 too';
  const lines = 'Heat rises\nand cold air sinks';
  const fire = 'Fire 🔥 burns';
  const later = 'A later mark is kept';
  const hugging = 'Hugs its bold words';
  const formulas = 'CO2 and H2O\nx2 + y2 = z2\n10-3 m';

  const lesson: Lesson = {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Formatted',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          box('o1', 40, 'Marked words', [on('Marked words', 'words', { italic: true })], { fontSize: 28, bold: true }),
          box('o2', 110, mixed, [on(mixed, 'Bold', { bold: true }), on(mixed, 'italic', { italic: true }), on(mixed, 'underlined', { underline: true })]),
          box('o3', 160, water, [{ start: 1, end: 2, shift: 'sub' }, { start: 9, end: 10, shift: 'super' }]),
          box('o4', 210, together, [on(together, 'All three', { bold: true, italic: true, underline: true }), { start: together.indexOf('2'), end: together.indexOf('2') + 1, bold: true, shift: 'super' }]),
          box('o5', 260, lines, [on(lines, 'rises\nand', { bold: true })]),
          box('o6', 340, fire, [on(fire, 'Fire ', { bold: true }), on(fire, '🔥 burns', { underline: true })]),
          box('o7', 390, later, [{ ...on(later, 'later', { underline: true }), highlight: '#ffe066' }]),
          box('o8', 440, hugging, [on(hugging, 'bold', { bold: true })], { autoWidth: true, width: 190 }),
          box('o9', 500, formulas, [
            { start: 2, end: 3, shift: 'sub' },
            { start: 9, end: 10, shift: 'sub' },
            { start: 13, end: 14, shift: 'super' },
            { start: 18, end: 19, shift: 'super' },
            { start: 23, end: 24, shift: 'super' },
            { start: 27, end: 29, shift: 'super' },
          ], { align: 'center', italic: true }),
        ],
      },
    ],
  };
  return Promise.resolve({ lesson, assets: new Map() });
}
