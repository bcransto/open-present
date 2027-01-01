import type { Lesson, LessonFile, TextMarks, TextObject, TextRun } from '../../src/format';

/**
 * A lesson of text boxes with web links on their words, for the fixture that
 * proves saved links on words still open, still look the same and still go
 * where they went. Every list of marks is as the app writes one.
 *
 * Page 1:
 *   o1   a heading with no link, so that the link color is seen beside it
 *   o2   a link at the very start of the words
 *   o3   a link in the middle
 *   o4   a link at the very end, its address with a path, a query and a
 *        fragment, over plain `http`
 *   o5   a link from one line into the next, across the break
 *   o6   a link up to an emoji, which takes two places in the words, and
 *        another over the emoji and on
 *   o7   a link whose first word is bold, and one that is underlined
 *        besides, which has the one line
 *   o8   two links that touch and open different pages: two entries
 *   o9   a box that opens a link of its own, with a word that opens another
 *   o10  a box that goes to the next page, with a word that opens a link
 *   o11  a link on a letter below the line, and one in a bold box
 *
 * Page 2:
 *   o12  a box that is turned, hugs its words and goes back, with a link on
 *        its words over two lines
 */
export function wordLinksLessonFile(): Promise<LessonFile> {
  const words = { type: 'text', layer: 'middle', x: 60, width: 420, fontSize: 20, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  /** The marks on one stretch of a box's words, found by the words themselves so that the numbers cannot drift from them. */
  const on = (text: string, part: string, marks: TextMarks): TextRun => ({ start: text.indexOf(part), end: text.indexOf(part) + part.length, ...marks });
  const box = (id: string, y: number, text: string, runs: TextRun[] | undefined, more: Partial<TextObject> = {}): TextObject => ({ id, ...words, z: Number(id.slice(1)) - 1, y, text, ...more, ...(runs ? { runs } : {}) });

  const heat = 'https://example.com/heat';
  const light = 'https://example.org/light';
  const sound = 'http://example.org/a/page?of=it#here';

  const start = 'Heat is at the start';
  const middle = 'In the middle is light, and more';
  const end = 'At the very end is sound';
  const lines = 'A link runs from this line\nto the next line, and stops';
  const fire = 'Fire 🔥 burns';
  const marked = 'Bold heat, and underlined light';
  const touching = 'heatlight touch';
  const both = 'The box opens one page and this word another';
  const jumps = 'The box turns the page and this word opens one';
  const water = 'H2O, and a bold box';
  const turned = 'Turned words\nstill open';

  const lesson: Lesson = {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Word Links',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          box('o1', 40, 'Links on words', undefined, { fontSize: 28, bold: true }),
          box('o2', 110, start, [on(start, 'Heat', { link: heat })]),
          box('o3', 160, middle, [on(middle, 'light', { link: light })]),
          box('o4', 210, end, [on(end, 'sound', { link: sound })]),
          box('o5', 260, lines, [on(lines, 'this line\nto the next', { link: heat })]),
          box('o6', 340, fire, [on(fire, 'Fire ', { link: heat }), on(fire, '🔥 burns', { link: light })]),
          box('o7', 390, marked, [on(marked, 'Bold', { bold: true, link: heat }), on(marked, ' heat', { link: heat }), on(marked, 'underlined light', { underline: true, link: light })]),
          box('o8', 440, touching, [on(touching, 'heat', { link: heat }), on(touching, 'light', { link: light })]),
          box('o9', 490, both, [on(both, 'this word', { link: light })], { link: heat }),
          box('o10', 570, jumps, [on(jumps, 'this word', { link: sound })], { jump: { to: 'next' } }),
          box('o11', 650, water, [{ start: 1, end: 2, shift: 'sub', link: heat }, on(water, 'bold', { link: light })], { bold: true }),
        ],
      },
      {
        id: 'p2',
        size: [792, 612],
        background: null,
        objects: [box('o12', 120, turned, [on(turned, 'words\nstill', { link: heat })], { x: 300, width: 160, autoWidth: true, rotation: 30, jump: { to: 'back' } })],
      },
    ],
  };
  return Promise.resolve({ lesson, assets: new Map() });
}
