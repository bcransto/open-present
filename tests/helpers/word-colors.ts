import type { Lesson, LessonFile, TextMarks, TextObject, TextRun } from '../../src/format';

/**
 * A lesson of text boxes with colors on their words, for the fixture that
 * proves saved colors on words still open and still look the same. Every
 * list of marks is as the app writes one, and every color is one its
 * swatches give.
 *
 * Page 1:
 *   o1   a heading with no colored word, so that the colors are seen beside it
 *   o2   a color at the very start of the words
 *   o3   a color in the middle, and two colors that touch: two entries
 *   o4   a color at the very end
 *   o5   a color from one line into the next, across the break
 *   o6   a color up to an emoji, which takes two places in the words, and
 *        another over the emoji and on
 *   o7   a colored word that is bold, one that is underlined, and a colored
 *        letter below the line
 *   o8   a linked word with a color of its own, which is drawn in that color
 *        and still underlined, beside a linked word with none, which is
 *        drawn as a link is
 *   o9   a box whose whole color was changed: the color is the box's own,
 *        no word has one, and its linked word is a link's color
 *   o10  a box of a color with a word in another, and a linked word that
 *        holds the color of its box as its own, which is how a linked word
 *        is kept from a link's color when every word of a box is colored
 *   o11  a bold box of a color, with a word in the color new boxes start with
 *
 * Page 2:
 *   o12  a box that is turned and hugs its words, with a color on its words
 *        over two lines
 */
export function wordColorsLessonFile(): Promise<LessonFile> {
  const words = { type: 'text', layer: 'middle', x: 60, width: 420, fontSize: 20, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  /** The marks on one stretch of a box's words, found by the words themselves so that the numbers cannot drift from them. */
  const on = (text: string, part: string, marks: TextMarks): TextRun => ({ start: text.indexOf(part), end: text.indexOf(part) + part.length, ...marks });
  const box = (id: string, y: number, text: string, runs: TextRun[] | undefined, more: Partial<TextObject> = {}): TextObject => ({ id, ...words, z: Number(id.slice(1)) - 1, y, text, ...more, ...(runs ? { runs } : {}) });

  const [ink, red, green, blue, purple] = ['#1c2530', '#c0392b', '#1e7b34', '#0b6e8f', '#6b3fa0'];
  const heat = 'https://example.com/heat';

  const start = 'Red is at the start';
  const middle = 'In the middle is green, and redblue touch';
  const end = 'At the very end is purple';
  const lines = 'A color runs from this line\nto the next line, and stops';
  const fire = 'Fire 🔥 burns';
  const marked = 'Bold red, underlined green, and H2O';
  const linked = 'A red link, and a link as links are';
  const whole = 'The whole box was made green, its link too';
  const inBox = 'A blue box with a red word and a blue link';
  const boldBox = 'A bold purple box with an ink word';
  const turned = 'Turned words\nstill in color';

  const lesson: Lesson = {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Word Colors',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          box('o1', 40, 'Colors on words', undefined, { fontSize: 28, bold: true }),
          box('o2', 110, start, [on(start, 'Red', { color: red })]),
          box('o3', 160, middle, [on(middle, 'green', { color: green }), on(middle, 'red', { color: red }), on(middle, 'blue', { color: blue })]),
          box('o4', 210, end, [on(end, 'purple', { color: purple })]),
          box('o5', 260, lines, [on(lines, 'this line\nto the next', { color: red })]),
          box('o6', 340, fire, [on(fire, 'Fire ', { color: red }), on(fire, '🔥 burns', { color: green })]),
          box('o7', 390, marked, [on(marked, 'Bold red', { bold: true, color: red }), on(marked, 'underlined green', { underline: true, color: green }), { start: marked.indexOf('2'), end: marked.indexOf('2') + 1, shift: 'sub', color: blue }]),
          box('o8', 440, linked, [on(linked, 'red link', { link: heat, color: red }), on(linked, 'link as links are', { link: heat })]),
          box('o9', 490, whole, [on(whole, 'link', { link: heat })], { color: green }),
          box('o10', 540, inBox, [on(inBox, 'red word', { color: red }), on(inBox, 'blue link', { link: heat, color: blue })], { color: blue }),
          box('o11', 590, boldBox, [on(boldBox, 'ink word', { color: ink })], { bold: true, color: purple }),
        ],
      },
      {
        id: 'p2',
        size: [792, 612],
        background: null,
        objects: [box('o12', 120, turned, [on(turned, 'words\nstill', { color: red })], { x: 300, width: 160, autoWidth: true, rotation: 30 })],
      },
    ],
  };
  return Promise.resolve({ lesson, assets: new Map() });
}
