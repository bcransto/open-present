import { describe, expect, it } from 'vitest';
import type { Lesson, Page, TextObject, TextRun } from '../../../src/format';
import { DEFAULT_TEXT_STYLE, LessonDocument, asSaved, cleanText, cleanWords, edit, markedOf, textStyleOf } from '../../../src/model';
import { ids, measureText, run } from '../../helpers/editing';

/**
 * The editing actions that change a text box's words or its marks, run on a
 * lesson with no screen: after each, the marks are still on the letters they
 * were on.
 */

const bold = (start: number, end: number): TextRun => ({ start, end, bold: true });
const italic = (start: number, end: number): TextRun => ({ start, end, italic: true });

const INK = DEFAULT_TEXT_STYLE.color;
const RED = '#c0392b';
const GREEN = '#1e7b34';
const HEAT = 'https://example.com/heat';
const color = (start: number, end: number, value = RED): TextRun => ({ start, end, color: value });

const box = (id: string, words: string, change: Partial<TextObject> = {}): TextObject => ({ id, type: 'text', layer: 'middle', z: Number(id.slice(1)), x: 40, y: 40 * Number(id.slice(1)), width: 300, text: words, ...DEFAULT_TEXT_STYLE, ...change });

function open(...objects: TextObject[]): { doc: LessonDocument; page: () => Page; text: (id: string) => TextObject } {
  const lesson: Lesson = { format: 'openpresent', formatVersion: 2, title: 'Marks', pages: [{ id: 'p1', size: [612, 792], background: null, objects }] };
  const doc = new LessonDocument({ lesson, assets: new Map() });
  const page = (): Page => doc.lesson.pages[0]!;
  return { doc, page, text: (id) => page().objects.find((object) => object.id === id) as TextObject };
}

describe('words tidied for saving, with their marks', () => {
  it('are the words `cleanText` gives, whatever is marked', () => {
    for (const typed of ['Heat rises', 'Heat\n\n', 'a\r\nb\rc\r\n', '\n', '']) expect(cleanWords(typed, []).words, JSON.stringify(typed)).toBe(cleanText(typed));
  });

  it('keep each mark on the letters it was on, where two units that end a line become one', () => {
    //           a \r \n b c
    expect(cleanWords('a\r\nbc', [bold(3, 5)])).toEqual({ words: 'a\nbc', runs: [bold(2, 4)] });
    expect(cleanWords('a\r\nb\r\nc', [bold(0, 1), italic(6, 7)])).toEqual({ words: 'a\nb\nc', runs: [bold(0, 1), italic(4, 5)] });
  });

  it('lose the marks of the empty lines taken off the end', () => {
    expect(cleanWords('Heat\n\n', [bold(2, 6)])).toEqual({ words: 'Heat', runs: [bold(2, 4)] });
    expect(cleanWords('Heat\n', [italic(4, 5)])).toEqual({ words: 'Heat', runs: [] });
  });
});

describe('the marks of every letter of a box', () => {
  it('are its words’ marks with the box’s own laid on every letter', () => {
    expect(markedOf(box('o1', 'Heat rises', { runs: [italic(0, 4)] }))).toEqual([italic(0, 4)]);
    expect(markedOf(box('o1', 'Heat rises', { bold: true, runs: [italic(0, 4)] }))).toEqual([{ start: 0, end: 4, bold: true, italic: true }, bold(4, 10)]);
    expect(markedOf(box('o1', 'Heat', { bold: true, italic: true }))).toEqual([{ start: 0, end: 4, bold: true, italic: true }]);
    expect(markedOf(box('o1', 'Heat'))).toEqual([]);
  });
});

describe('a text box added with marks on its words', () => {
  it('holds them after its other fields, and holds no such field when no word is marked', () => {
    const { doc, page, text } = open();
    run(doc, edit.addText(page(), 'o1', { x: 40, y: 50 }, 'Heat rises', DEFAULT_TEXT_STYLE, undefined, [bold(0, 4)]));
    expect(text('o1').runs).toEqual([bold(0, 4)]);
    expect(Object.keys(text('o1')).at(-1)).toBe('runs');
    run(doc, edit.addText(page(), 'o2', { x: 40, y: 90 }, 'Heat rises', DEFAULT_TEXT_STYLE, undefined, []));
    expect(text('o2')).not.toHaveProperty('runs');
  });
});

describe('a text box whose words are changed with nothing said of their marks, as a step of the command line tool changes them', () => {
  it('keeps each mark on the letters it was on, through words put in, taken out and replaced', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises fast', { runs: [bold(0, 4), italic(11, 15)] }));
    const type = (words: string): void => run(doc, edit.editText(page(), text('o1'), words, textStyleOf(text('o1')), 99));
    type('Heat rises very fast');
    expect(text('o1').runs).toEqual([bold(0, 4), italic(16, 20)]);
    type('Heat very fast');
    expect(text('o1').runs).toEqual([bold(0, 4), italic(10, 14)]);
    // Words put in the middle of a marked word are marked as it is, and so are those put in place of some of it.
    type('Heaaat very fast');
    expect(text('o1').runs).toEqual([bold(0, 6), italic(12, 16)]);
    type('Cold very fast');
    expect(text('o1').runs).toEqual([bold(0, 4), italic(10, 14)]);
  });

  it('loses the marks of words that are taken out, and the field with the last of them', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises', { runs: [bold(5, 10)] }));
    run(doc, edit.editText(page(), text('o1'), 'Heat', textStyleOf(text('o1')), 99));
    expect(text('o1')).not.toHaveProperty('runs');
    doc.undo();
    expect(text('o1').runs).toEqual([bold(5, 10)]);
  });

  it('made bold or italic throughout along with it is so by its own field, and no word says it again', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises', { runs: [bold(0, 4), { start: 5, end: 10, italic: true, underline: true }] }));
    run(doc, edit.editText(page(), text('o1'), 'The Heat rises', { ...textStyleOf(text('o1')), bold: true }, 99));
    expect(text('o1')).toMatchObject({ bold: true, runs: [{ start: 9, end: 14, italic: true, underline: true }] });
    run(doc, edit.editText(page(), text('o1'), 'Heat rises', { ...textStyleOf(text('o1')), bold: false, italic: false }, 99));
    expect(text('o1')).toMatchObject({ bold: false, italic: false, runs: [{ start: 5, end: 10, underline: true }] });
  });

  it('made not bold throughout along with it has no bold word left, though the box itself was not bold: as a whole box made not bold is left', () => {
    // Bold on every letter by a stretch, as the app would not write it but a file may, and bold on one word.
    for (const runs of [[bold(0, 10)], [bold(0, 4), { start: 5, end: 10, italic: true }]]) {
      const restyled = open(box('o1', 'Heat rises', { runs }));
      run(restyled.doc, edit.restyleText(restyled.page(), ['o1'], { bold: false }, measureText));
      const typed = open(box('o1', 'Heat rises', { runs }));
      run(typed.doc, edit.editText(typed.page(), typed.text('o1'), 'Heat rises', textStyleOf(typed.text('o1')), 99, { bold: false }));
      expect(typed.text('o1')).toEqual(restyled.text('o1'));
      expect(typed.text('o1').runs ?? []).toEqual(runs.filter((each) => !each.bold));
    }
  });

  it('is bold throughout by its own field when that is asked of it, whatever its own formatting is said to be', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises', { runs: [bold(0, 4), italic(5, 10)] }));
    run(doc, edit.editText(page(), text('o1'), 'Heat rises fast', textStyleOf(text('o1')), 99, { bold: true }));
    // The words put on the end are italic, as the letter before them is.
    expect(text('o1')).toMatchObject({ bold: true, italic: false, runs: [italic(5, 15)] });
  });

  it('holds the marks on its words before how it is turned, as a box given them by any change does', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises', { rotation: 30, group: 'g1' }), box('o2', 'Cold sinks', { autoWidth: true, rotation: 30 }));
    run(doc, edit.restyleText(page(), ['o1', 'o2'], { underline: true }, measureText));
    expect(Object.keys(text('o1')).slice(-3)).toEqual(['runs', 'rotation', 'group']);
    expect(Object.keys(text('o2')).slice(-3)).toEqual(['autoWidth', 'runs', 'rotation']);
  });

  it('is left as it is when nothing is different, however its marks are written', () => {
    // Written as the app would not: out of order, and bold throughout said by a stretch.
    const written = box('o1', 'Heat rises', { runs: [bold(4, 10), bold(0, 4)] });
    const { page, text } = open(written);
    expect(edit.editText(page(), text('o1'), 'Heat rises', textStyleOf(text('o1')), 99)).toBeNull();
  });
});

describe('a text box left as it was typed, with the marks of its words given', () => {
  it('holds those marks, and its other fields are untouched', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises'));
    run(doc, edit.editText(page(), text('o1'), 'Heat rises', textStyleOf(text('o1')), 99, [bold(0, 4)]));
    expect(text('o1')).toEqual(box('o1', 'Heat rises', { runs: [bold(0, 4)] }));
    expect(doc.undoLabel).toBe('Edit Text');
    run(doc, edit.editText(page(), text('o1'), 'Heat rises', textStyleOf(text('o1')), 99, []));
    expect(text('o1')).toEqual(box('o1', 'Heat rises'));
    expect(text('o1')).not.toHaveProperty('runs');
  });

  it('is not changed when every letter looks as it did, though its marks could be written another way', () => {
    const { page, text } = open(box('o1', 'Heat', { runs: [bold(0, 4)] }), box('o2', 'Heat', { bold: true, runs: [bold(0, 2)] }), box('o3', 'Heat', { runs: [italic(2, 4), italic(0, 2)] }));
    // Each as an editor that was opened on it and left would give it: bold throughout is the box's, and the rest in order.
    expect(edit.editText(page(), text('o1'), 'Heat', { ...textStyleOf(text('o1')), bold: true }, 99, [])).toBeNull();
    expect(edit.editText(page(), text('o2'), 'Heat', textStyleOf(text('o2')), 99, [])).toBeNull();
    expect(edit.editText(page(), text('o3'), 'Heat', { ...textStyleOf(text('o3')), italic: true }, 99, [])).toBeNull();
  });

  it('measures a box that hugs its words again when only their marks changed', () => {
    const { doc, page, text } = open(box('o1', 'Heat', { autoWidth: true, width: 36 }));
    run(doc, edit.editText(page(), text('o1'), 'Heat', textStyleOf(text('o1')), 41.5, [bold(0, 2)]));
    expect(text('o1')).toMatchObject({ width: 41.5, runs: [bold(0, 2)] });
  });
});

describe('how a text box says the marks of every letter of it', () => {
  it('is by its own bold, italic and color for what every letter is, and by its words’ marks for the rest, with no such field when none is left', () => {
    expect(asSaved([{ start: 0, end: 4, bold: true, color: RED }], 4, INK)).toEqual({ bold: true, italic: false, color: RED, runs: undefined });
    expect(asSaved([color(0, 2), italic(2, 4)], 4, INK)).toEqual({ bold: false, italic: false, color: INK, runs: [color(0, 2), italic(2, 4)] });
    expect(asSaved([color(0, 2, INK)], 4, INK)).toEqual({ bold: false, italic: false, color: INK, runs: undefined });
  });
});

describe('a text box left as it was typed, with colors on its words', () => {
  it('holds them on those words, and keeps its own color', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises'));
    run(doc, edit.editText(page(), text('o1'), 'Heat rises', textStyleOf(text('o1')), 99, [color(0, 4), { start: 5, end: 10, bold: true, color: GREEN }]));
    expect(text('o1')).toEqual(box('o1', 'Heat rises', { runs: [color(0, 4), { start: 5, end: 10, bold: true, color: GREEN }] }));
    expect(doc.undoLabel).toBe('Edit Text');
    doc.undo();
    expect(text('o1')).toEqual(box('o1', 'Heat rises'));
    doc.redo();
    expect(text('o1').runs).toEqual([color(0, 4), { start: 5, end: 10, bold: true, color: GREEN }]);
  });

  it('is of the color that every letter of it was given, by its own field, with no word that says it again', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises', { runs: [bold(0, 4)] }));
    run(doc, edit.editText(page(), text('o1'), 'Heat rises', textStyleOf(text('o1')), 99, [{ start: 0, end: 4, bold: true, color: RED }, color(4, 10)]));
    expect(text('o1')).toEqual(box('o1', 'Heat rises', { color: RED, runs: [bold(0, 4)] }));
  });

  it('has no word that is given the color the box has, but for a word that is a web link, which would be the color of a link without it', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises', { runs: [color(0, 4), { start: 5, end: 10, link: HEAT }] }));
    run(doc, edit.editText(page(), text('o1'), 'Heat rises', textStyleOf(text('o1')), 99, [color(0, 4, INK), { start: 5, end: 10, link: HEAT, color: INK }]));
    expect(text('o1')).toEqual(box('o1', 'Heat rises', { runs: [{ start: 5, end: 10, link: HEAT, color: INK }] }));
  });

  it('is not changed when every letter looks as it did, though its color could be written another way', () => {
    // Written as the app would not: a color on every letter, which is the box's to say, and the color of the box said again on a word.
    const { page, text } = open(box('o1', 'Heat', { runs: [color(0, 4)] }), box('o2', 'Heat', { runs: [color(0, 2, '#1C2530')] }));
    expect(edit.editText(page(), text('o1'), 'Heat', textStyleOf(text('o1')), 99, markedOf(text('o1')))).toBeNull();
    expect(edit.editText(page(), text('o2'), 'Heat', textStyleOf(text('o2')), 99, markedOf(text('o2')))).toBeNull();
    // Nor when a word of it is given the color it is drawn in already.
    expect(edit.editText(page(), text('o2'), 'Heat', textStyleOf(text('o2')), 99, [color(0, 4, INK)])).toBeNull();
    // Nor when every letter is given the color of the box, written in small letters where the file has capitals.
    const { page: capitals, text: written } = open(box('o1', 'Heat', { color: '#C0392B' }));
    expect(edit.editText(capitals(), written('o1'), 'Heat', textStyleOf(written('o1')), 99, [color(0, 4, RED)])).toBeNull();
  });

  it('follows its words when they are changed with nothing said of their marks, as every mark does', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises', { runs: [color(5, 10)] }));
    run(doc, edit.editText(page(), text('o1'), 'Heat slowly rises', textStyleOf(text('o1')), 99));
    expect(text('o1').runs).toEqual([color(12, 17)]);
    // Words added after the last colored letter go on in its color.
    run(doc, edit.editText(page(), text('o1'), 'Heat slowly rises up', textStyleOf(text('o1')), 99));
    expect(text('o1').runs).toEqual([color(12, 20)]);
  });
});

describe('a whole text box made bold or italic, or not', () => {
  it('is so by its own field, and that mark is taken off every word of it, with the others left', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises', { runs: [bold(0, 4), { start: 5, end: 10, bold: true, italic: true }] }));
    run(doc, edit.restyleText(page(), ['o1'], { bold: true }, measureText));
    expect(text('o1')).toMatchObject({ bold: true, runs: [italic(5, 10)] });
    run(doc, edit.restyleText(page(), ['o1'], { italic: true }, measureText));
    expect(text('o1')).toMatchObject({ bold: true, italic: true });
    expect(text('o1')).not.toHaveProperty('runs');
  });

  it('made not bold has no bold word left, though the box itself was not bold', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises', { runs: [bold(0, 4)] }));
    run(doc, edit.restyleText(page(), ['o1'], { bold: false }, measureText));
    expect(text('o1')).toEqual(box('o1', 'Heat rises'));
  });

  it('leaves the marks alone, and as they were written, when it is the size, the colour or the setting of lines that changes', () => {
    const written = [bold(4, 10), bold(0, 4)];
    const { doc, page, text } = open(box('o1', 'Heat rises', { runs: written }));
    run(doc, edit.restyleText(page(), ['o1'], { fontSize: 30, color: '#c0392b', align: 'center' }, measureText));
    expect(text('o1').runs).toBe(written);
  });

  it('is nothing to do for a box that is so already with no word marked so', () => {
    const { page } = open(box('o1', 'Heat rises', { bold: true, runs: [italic(0, 4)] }));
    expect(edit.restyleText(page(), ['o1'], { bold: true }, measureText)).toBeNull();
  });
});

describe('a whole text box given a color', () => {
  const link = (start: number, end: number, more: Partial<TextRun> = {}): TextRun => ({ start, end, link: HEAT, ...more });

  it('is that color by its own field, with the color taken off every word of it and the other marks left', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises fast', { runs: [color(0, 4), { start: 5, end: 10, bold: true, color: GREEN }, link(11, 15, { color: RED })] }));
    run(doc, edit.restyleText(page(), ['o1'], { color: GREEN }, measureText));
    // The linked word is a link's blue again: it has no color of its own, which is how a lesson says so.
    expect(text('o1')).toMatchObject({ color: GREEN, runs: [bold(5, 10), link(11, 15)] });
    expect(doc.undoLabel).toBe('Change Text');
    doc.undo();
    expect(text('o1')).toMatchObject({ color: INK, runs: [color(0, 4), { start: 5, end: 10, bold: true, color: GREEN }, link(11, 15, { color: RED })] });
  });

  it('holds no marks at all when the colors were all its words had', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises', { runs: [color(0, 4)] }));
    run(doc, edit.restyleText(page(), ['o1'], { color: GREEN }, measureText));
    expect(text('o1')).toEqual(box('o1', 'Heat rises', { color: GREEN }));
  });

  it('has its word colors taken off though it is given the color it has', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises', { runs: [color(0, 4)] }), box('o2', 'Heat'));
    run(doc, edit.restyleText(page(), ['o1', 'o2'], { color: INK }, measureText));
    expect(text('o1')).toEqual(box('o1', 'Heat rises'));
    expect(edit.restyleText(page(), ['o1', 'o2'], { color: INK }, measureText)).toBeNull();
  });

  it('is given it after a mark asked for with it, whichever is said first', () => {
    for (const change of [{ bold: true, color: GREEN }, { color: GREEN, bold: true }]) {
      const { doc, page, text } = open(box('o1', 'Heat rises', { runs: [color(0, 10), bold(0, 4)] }));
      run(doc, edit.restyleText(page(), ['o1'], change, measureText));
      expect(text('o1')).toEqual(box('o1', 'Heat rises', { bold: true, color: GREEN }));
    }
  });

  it('is changed the same by words typed again with that color as by the color alone, and follows its words first', () => {
    const colored = (): ReturnType<typeof open> => open(box('o1', 'Heat rises fast', { runs: [color(0, 4), link(11, 15, { color: RED, underline: true })] }));
    const [typed, restyled] = [colored(), colored()];
    run(typed.doc, edit.editText(typed.page(), typed.text('o1'), 'Heat rises fast', textStyleOf(typed.text('o1')), 99, { color: GREEN }));
    run(restyled.doc, edit.restyleText(restyled.page(), ['o1'], { color: GREEN }, measureText));
    expect(typed.text('o1')).toEqual(restyled.text('o1'));
    // With other words, the link is on the letters it was on and no word has a color.
    run(typed.doc, edit.editText(typed.page(), typed.text('o1'), 'The heat rises fast', textStyleOf(typed.text('o1')), 99, { color: RED }));
    expect(typed.text('o1')).toMatchObject({ color: RED, runs: [link(15, 19, { underline: true })] });
  });
});

describe('a whole text box underlined, or not', () => {
  it('has the mark on every letter of it, since a box has no field for it, and has it on none when it is taken off', () => {
    const { doc, page, text } = open(box('o1', 'Heat', { runs: [{ start: 0, end: 2, underline: true }, bold(2, 3)] }), box('o2', 'rises', { autoWidth: true, width: 45 }));
    run(doc, edit.restyleText(page(), ['o1', 'o2'], { underline: true }, measureText));
    expect(text('o1').runs).toEqual([{ start: 0, end: 2, underline: true }, { start: 2, end: 3, bold: true, underline: true }, { start: 3, end: 4, underline: true }]);
    expect(text('o2').runs).toEqual([{ start: 0, end: 5, underline: true }]);
    expect(text('o2')).not.toHaveProperty('underline');
    expect(doc.undoLabel).toBe('Change Text');
    expect(edit.restyleText(page(), ['o1', 'o2'], { underline: true }, measureText)).toBeNull();
    run(doc, edit.restyleText(page(), ['o1', 'o2'], { underline: false }, measureText));
    expect(text('o1').runs).toEqual([bold(2, 3)]);
    expect(text('o2')).not.toHaveProperty('runs');
  });
});

describe('a copy of a text box', () => {
  it('has the marks its words had', () => {
    const { doc, page, text } = open(box('o1', 'Heat rises', { runs: [bold(0, 4), { start: 5, end: 10, shift: 'super' }] }));
    run(doc, edit.duplicateObjects(page(), ['o1'], ids(doc), measureText));
    expect(text('o2').runs).toEqual(text('o1').runs);
  });
});
