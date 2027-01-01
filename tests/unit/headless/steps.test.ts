import { describe, expect, it, vi } from 'vitest';
import { strToU8 } from 'fflate';
import { parseClip, validateLesson, writeLessonFile } from '../../../src/format';
import type { ImageObject, InkObject, Lesson, LessonObject, PolygonObject, ShapeObject, TextObject } from '../../../src/format';
import { afterTaps, describeLesson, runSteps } from '../../../src/headless/steps';
import type { Step, StepContext } from '../../../src/headless/steps';
import { CommandError, LessonDocument, addObject, blankLesson, hiddenOn, readLibraryItem, updateObject } from '../../../src/model';
import type { TextMeasurer } from '../../../src/model';
import { allObjectsLessonFile } from '../../helpers/all-objects';
import { wordsAcross } from '../../helpers/editing';
import { tapsLessonFile } from '../../helpers/taps';

/** Stands in for the screen: every letter is half its font size wide, and a line is 1.25 times it tall. */
const measureText: TextMeasurer = (text) => {
  const width = text.autoWidth ? text.text.length * (text.fontSize / 2) : text.width;
  return { width, height: text.fontSize * 1.25, words: wordsAcross(text, width) };
};

const fresh = (): StepContext => ({ doc: new LessonDocument(blankLesson()), measureText, clipboard: { text: null }, pictures: new Map(), library: null });

/** A question, a button, and an answer that starts hidden and that the button shows. */
const REVEAL: Step[] = [
  { do: 'addText', at: [60, 50], words: 'What is energy measured in?' },
  { do: 'addShape', box: { x: 60, y: 120, width: 120, height: 40 } },
  { do: 'labelShapes', ids: ['o2'], label: 'Reveal' },
  { do: 'addText', at: [220, 128], words: 'The joule', style: { bold: true } },
  { do: 'setStartsHidden', id: 'o3', hidden: true },
  { do: 'setTapTarget', button: 'o2', target: 'o3' },
];

describe('a shape a step draws', () => {
  const shapes = (context: StepContext): ShapeObject[] => context.doc.lesson.pages[0]!.objects as ShapeObject[];

  it('is drawn no further out than a drag draws one: within reach of the page while preparing', () => {
    const context = fresh();
    // The page is 612 by 792. A box that runs on past a page's width or height clear of it, at 1224 across and 1584 down, is cut off there, as a drag is.
    runSteps(context, [{ do: 'addShape', box: { x: 500, y: 700, width: 5000, height: 5000 } }]);
    expect(shapes(context)[0]).toMatchObject({ x: 500, y: 700, width: 724, height: 884 });
    runSteps(context, [{ do: 'addShape', box: { x: -5000, y: -5000, width: 5100, height: 5100 } }]);
    expect(shapes(context)[1]).toMatchObject({ x: -612, y: -792, width: 712, height: 892 });
  });

  it('is drawn on the page alone on the class layer', () => {
    const context = fresh();
    runSteps(context, [{ do: 'addShape', inClass: true, box: { x: 500, y: 700, width: 5000, height: 5000 } }]);
    expect(shapes(context)[0]).toMatchObject({ layer: 'class', x: 500, y: 700, width: 112, height: 92 });
  });

  it('is not drawn at all in a box that is nowhere there is room to draw, and the step says so', () => {
    const context = fresh();
    expect(() => runSteps(context, [{ do: 'addShape', box: { x: 50000, y: 100, width: 120, height: 40 } }])).toThrow('where there is room to draw');
    expect(() => runSteps(context, [{ do: 'addShape', inClass: true, box: { x: 5000, y: 100, width: 120, height: 40 } }])).toThrow('where there is room to draw');
    expect(shapes(context)).toEqual([]);
  });

  it('is as it was given anywhere within that, a line with its far end up and to the left too', () => {
    const context = fresh();
    runSteps(context, [{ do: 'addShape', shape: 'line', box: { x: 300, y: 300, width: -400, height: -100 } }]);
    expect(shapes(context)[0]).toMatchObject({ x: 300, y: 300, width: -400, height: -100 });
  });
});

describe('building a lesson from steps', () => {
  it('makes the objects the app would, and says what each step did', () => {
    const context = fresh();
    const results = runSteps(context, REVEAL);

    expect(results).toEqual([
      { step: 'addText', did: 'Add Text', id: 'o1' },
      { step: 'addShape', did: 'Add Shape', id: 'o2' },
      { step: 'labelShapes', did: 'Change Label' },
      { step: 'addText', did: 'Add Text', id: 'o3' },
      { step: 'setStartsHidden', did: 'Hide at Start' },
      { step: 'setTapTarget', did: 'Change Action' },
    ]);
    const lesson = context.doc.lesson;
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
    const [question, button, answer] = lesson.pages[0]!.objects as [TextObject, ShapeObject, TextObject];
    // New text and shapes get what a new one gets in the app, unless the step says otherwise.
    // A new text box wraps at half the width of its page, and says nothing of hugging its words.
    expect(question).toMatchObject({ x: 60, y: 50, fontSize: 18, bold: false, width: 306 });
    expect(question).not.toHaveProperty('autoWidth');
    expect(button).toMatchObject({ shape: 'rect', fill: '#d6ecf3', label: 'Reveal', onTap: { toggle: ['o3'] } });
    expect(answer).toMatchObject({ bold: true, hidden: true });
  });

  it('lines objects up, undoes a step, and adds a page', () => {
    const context = fresh();
    runSteps(context, REVEAL);
    const results = runSteps(context, [
      { do: 'alignObjects', ids: ['o2', 'o3'], how: 'top' },
      { do: 'labelShapes', ids: ['o2'], label: 'Tap me' },
      { do: 'undo' },
      { do: 'addBlankPage', orientation: 'landscape' },
      { do: 'addText', page: 2, at: [40, 40], words: 'Next' },
    ]);

    expect(results.map((result) => result.did)).toEqual(['Align', 'Change Label', 'Undo Change Label', 'Add Page', 'Add Text']);
    const [first, second] = context.doc.lesson.pages;
    expect((first!.objects[1] as ShapeObject).label).toBe('Reveal');
    expect((first!.objects[2] as TextObject).y).toBe(120);
    expect(second).toMatchObject({ id: 'p2', size: [792, 612] });
    expect(second!.objects.map((object) => object.id)).toEqual(['o4']);
  });

  it('has nothing to do, and uses up no id, for text with nothing to see in it', () => {
    const context = fresh();
    const results = runSteps(context, [
      { do: 'addText', at: [10, 10], words: '   ' },
      { do: 'addText', at: [10, 10], words: 'First' },
      { do: 'undo' },
      { do: 'undo' },
    ]);
    expect(results).toEqual([
      { step: 'addText', did: null },
      { step: 'addText', did: 'Add Text', id: 'o1' },
      { step: 'undo', did: 'Undo Add Text' },
      { step: 'undo', did: null },
    ]);
  });

  it('stops at a step that cannot be done, says which and why, and keeps the steps before it', () => {
    const context = fresh();
    const attempt = (steps: Step[]) => () => runSteps(context, steps);

    expect(attempt([{ do: 'addText', at: [10, 10], words: 'Kept' }, { do: 'setStartsHidden', id: 'o7', hidden: true }])).toThrow(
      new CommandError('Step 2 (setStartsHidden) could not be done. There is no object "o7" on this page.'),
    );
    expect(context.doc.lesson.pages[0]!.objects).toHaveLength(1);

    expect(attempt([{ do: 'setTapTarget', button: 'o1', target: 'o9' }])).toThrow('There is no object "o9" on this page.');
    expect(attempt([{ do: 'addText', page: 3, at: [0, 0], words: 'Nowhere' }])).toThrow('There is no page 3. The lesson has 1.');
    expect(attempt([{ do: 'addShape', box: { x: 0, y: 0, width: -5, height: 10 } }])).toThrow('Step 1 (addShape) could not be done.');
    expect(attempt([{ do: 'paint' } as unknown as Step])).toThrow('Step 1 (paint) is not a step this tool knows.');
  });
});

describe('a step for each thing a person can do in the app', () => {
  /** The reveal lesson: a question `o1`, a button `o2`, and its hidden answer `o3`. */
  const built = (): StepContext => {
    const context = fresh();
    runSteps(context, REVEAL);
    return context;
  };
  const objects = (context: StepContext, page = 1): LessonObject[] => context.doc.lesson.pages[page - 1]!.objects;
  const object = <T extends LessonObject>(context: StepContext, id: string): T => objects(context).find((each) => each.id === id) as T;
  const did = (context: StepContext, steps: Step[]): Array<string | null> => runSteps(context, steps).map((result) => result.did);

  it('keeps a typed text box on the page as the app does, and does not make one a click could not', () => {
    const context = fresh();
    runSteps(context, [{ do: 'addText', at: [700, 60], words: 'Off the side' }]);
    // A blank page is 612 across. The box is where a click at the very edge would have put it.
    expect(object<TextObject>(context, 'o1')).toMatchObject({ x: 602, y: 60, width: 10 });
  });

  it('tidies typed words as the app does: one kind of line break, and no empty lines at the end', () => {
    const context = fresh();
    runSteps(context, [{ do: 'addText', at: [10, 10], words: 'Hello\r\nthere\n\n' }]);
    expect(object<TextObject>(context, 'o1').text).toBe('Hello\nthere');
  });

  it('changes the words in a text box, as typing in it does', () => {
    const context = built();
    runSteps(context, [{ do: 'setFitsWidth', id: 'o1', fits: true }, { do: 'setFitsWidth', id: 'o3', fits: true }]);
    expect(
      did(context, [
        { do: 'editText', id: 'o1', words: 'What is power measured in?\n' },
        { do: 'editText', id: 'o3', words: 'The watt', style: { italic: true } },
        { do: 'editText', id: 'o1', words: 'What is power measured in?' },
      ]),
    ).toEqual(['Edit Text', 'Edit Text', null]);
    // A box that hugs its words is measured again.
    expect(object<TextObject>(context, 'o1')).toMatchObject({ text: 'What is power measured in?', width: 26 * 9 });
    // The box keeps the formatting it had, but for what the step changes.
    expect(object<TextObject>(context, 'o3')).toMatchObject({ text: 'The watt', bold: true, italic: true, width: 8 * 9 });
  });

  it('removes a text box left with nothing to see in it, and refuses to type in anything else', () => {
    const context = built();
    expect(did(context, [{ do: 'editText', id: 'o3', words: '  ' }])).toEqual(['Delete Text']);
    expect(objects(context).map((each) => each.id)).toEqual(['o1', 'o2']);
    expect(() => runSteps(context, [{ do: 'editText', id: 'o2', words: 'No' }])).toThrow('"o2" is not a text box.');
  });

  it('refuses to type in a text box that is locked, as a press on one in the app finds no box, unless locks are ignored', () => {
    const context = built();
    runSteps(context, [{ do: 'setLocked', ids: ['o3'], locked: true }]);
    const refusal = 'Step 1 (editText) could not be done. "o3" is locked, so it cannot be typed in.';
    expect(() => runSteps(context, [{ do: 'editText', id: 'o3', words: 'The watt' }])).toThrow(refusal);
    expect(() => runSteps(context, [{ do: 'editText', id: 'o3', words: 'The joule', style: { italic: true } }])).toThrow(refusal);
    expect(() => runSteps(context, [{ do: 'editText', id: 'o3', words: '  ' }])).toThrow(refusal);
    expect(object<TextObject>(context, 'o3')).toMatchObject({ text: 'The joule', italic: false, locked: true });

    expect(did(context, [{ do: 'editText', id: 'o3', words: 'The watt', locks: 'ignored' }])).toEqual(['Edit Text']);
    expect(object<TextObject>(context, 'o3')).toMatchObject({ text: 'The watt', locked: true });
    expect(did(context, [{ do: 'editText', id: 'o3', words: '  ', locks: 'ignored' }])).toEqual(['Delete Text']);
    expect(objects(context).map((each) => each.id)).toEqual(['o1', 'o2']);
  });

  it('says in a description which words of a text box have a color of their own, and moves the colors with a change of the words', () => {
    const context = built();
    // A step colors no words: the lesson is given them as a file may hold them.
    context.doc.execute(updateObject('p1', 'o1', { text: 'Read this page now', runs: [{ start: 5, end: 9, bold: true, color: '#c0392b' }, { start: 9, end: 14, color: '#c0392b' }, { start: 15, end: 18, link: 'https://example.com/heat', color: '#1e7b34' }] }));
    const colorsOf = () => describeLesson(context.doc.lesson, measureText).pages[0]!.objects.find((each) => each.id === 'o1')!.wordColors;
    // Nothing is listed for a box with none, or for what is no text box.
    expect(describeLesson(context.doc.lesson, measureText).pages[0]!.objects.filter((each) => each.id !== 'o1').map((each) => each.wordColors)).toEqual([[], []]);
    // One entry for each color, with its words, though bold parts the first in two.
    expect(colorsOf()).toEqual([{ words: 'this page', color: '#c0392b' }, { words: 'now', color: '#1e7b34' }]);
    // Words typed after colored ones take their color, and the others keep theirs.
    runSteps(context, [{ do: 'editText', id: 'o1', words: 'Read this pages now' }]);
    expect(colorsOf()).toEqual([{ words: 'this pages', color: '#c0392b' }, { words: 'now', color: '#1e7b34' }]);
    // A color given to the whole box is the box's, and no word has one.
    runSteps(context, [{ do: 'restyleText', ids: ['o1'], style: { color: '#1e7b34' } }]);
    expect(colorsOf()).toEqual([]);
  });

  it('moves the web links on words with a change of the words, by the rule typing goes by, and a description says which words open what', () => {
    const context = built();
    const heat = 'https://example.com/heat';
    const light = 'https://example.org/light';
    // A step sets no link on words: the lesson is given one as a file may hold it.
    context.doc.execute(updateObject('p1', 'o1', { text: 'Read this page now', runs: [{ start: 5, end: 9, bold: true, link: heat }, { start: 9, end: 14, link: heat }, { start: 15, end: 18, link: light }] }));
    const linksOf = () => describeLesson(context.doc.lesson, measureText).pages[0]!.objects.find((each) => each.id === 'o1')!.wordLinks;
    // Nothing is listed for a box with none, or for what is no text box.
    expect(describeLesson(context.doc.lesson, measureText).pages[0]!.objects.filter((each) => each.id !== 'o1').map((each) => each.wordLinks)).toEqual([[], []]);
    // One entry for each link, with its words, though bold parts the first in two.
    expect(linksOf()).toEqual([{ words: 'this page', opens: heat }, { words: 'now', opens: light }]);
    // Words put inside a link are part of it.
    runSteps(context, [{ do: 'editText', id: 'o1', words: 'Read this whole page now' }]);
    expect(linksOf()).toEqual([{ words: 'this whole page', opens: heat }, { words: 'now', opens: light }]);
    // Words put before a link's first letter or after its last are not.
    runSteps(context, [{ do: 'editText', id: 'o1', words: 'Read all this whole page now' }]);
    runSteps(context, [{ do: 'editText', id: 'o1', words: 'Read all this whole page now, please' }]);
    expect(linksOf()).toEqual([{ words: 'this whole page', opens: heat }, { words: 'now', opens: light }]);
    // A link whose words are all taken away is gone.
    runSteps(context, [{ do: 'editText', id: 'o1', words: 'Read all now, please' }]);
    expect(linksOf()).toEqual([{ words: 'now', opens: light }]);
    expect(object<TextObject>(context, 'o1').runs).toEqual([{ start: 9, end: 12, link: light }]);
  });

  it('underlines the whole of a text box, bold and italic being the box’s own, and keeps the marks on words through a change of them', () => {
    const context = built();
    const words = object<TextObject>(context, 'o1').text;
    expect(did(context, [{ do: 'restyleText', ids: ['o1'], style: { underline: true } }])).toEqual(['Change Text']);
    expect(object<TextObject>(context, 'o1').runs).toEqual([{ start: 0, end: words.length, underline: true }]);
    expect(did(context, [{ do: 'restyleText', ids: ['o1'], style: { underline: true } }])).toEqual([null]);
    // Words put before the others are underlined as the first letter is, and the rest are underlined still.
    runSteps(context, [{ do: 'editText', id: 'o1', words: `So: ${words}` }]);
    expect(object<TextObject>(context, 'o1').runs).toEqual([{ start: 0, end: words.length + 4, underline: true }]);
    // What a description of the lesson says of it, so that the marks are not invisible to whoever reads one.
    expect(describeLesson(context.doc.lesson, measureText).pages[0]!.objects.map((each) => each.marksOnWords)).toEqual([['underline'], [], []]);
    expect(did(context, [{ do: 'restyleText', ids: ['o1'], style: { underline: false } }])).toEqual(['Change Text']);
    expect(object<TextObject>(context, 'o1')).not.toHaveProperty('runs');
  });

  it('makes a whole text box bold or not as it changes its words, by the rule that restyling it goes by', () => {
    const marked = (): StepContext => {
      const context = built();
      // Bold on one word and italic on every letter, each said by the words and not by the box.
      context.doc.execute(updateObject(context.doc.lesson.pages[0]!.id, 'o1', { text: 'Heat rises', runs: [{ start: 0, end: 4, bold: true, italic: true }, { start: 4, end: 10, italic: true }] }));
      return context;
    };
    for (const style of [{ bold: false }, { italic: false }, { bold: true }, { bold: false, italic: false }]) {
      const [typed, restyled] = [marked(), marked()];
      runSteps(typed, [{ do: 'editText', id: 'o1', words: 'Heat rises', style }]);
      runSteps(restyled, [{ do: 'restyleText', ids: ['o1'], style }]);
      expect(object<TextObject>(typed, 'o1'), JSON.stringify(style)).toEqual(object<TextObject>(restyled, 'o1'));
    }
    // A color is the whole box's in both too, and no word keeps one of its own.
    const colored = (): StepContext => {
      const context = built();
      context.doc.execute(updateObject(context.doc.lesson.pages[0]!.id, 'o1', { text: 'Heat rises', runs: [{ start: 0, end: 4, color: '#c0392b' }, { start: 5, end: 10, bold: true, color: '#1e7b34' }] }));
      return context;
    };
    for (const style of [{ color: '#1e7b34' }, { color: '#1e7b34', bold: false }, { color: object<TextObject>(built(), 'o1').color }]) {
      const [typed, restyled] = [colored(), colored()];
      runSteps(typed, [{ do: 'editText', id: 'o1', words: 'Heat rises', style }]);
      runSteps(restyled, [{ do: 'restyleText', ids: ['o1'], style }]);
      expect(object<TextObject>(typed, 'o1'), JSON.stringify(style)).toEqual(object<TextObject>(restyled, 'o1'));
      expect((object<TextObject>(typed, 'o1').runs ?? []).some((run) => run.color !== undefined), JSON.stringify(style)).toBe(false);
    }
    // With nothing said of them, the marks on its words stay.
    const typed = marked();
    runSteps(typed, [{ do: 'editText', id: 'o1', words: 'Heat rises fast', style: { fontSize: 30 } }]);
    expect(object<TextObject>(typed, 'o1')).toMatchObject({ bold: false, italic: true, fontSize: 30, runs: [{ start: 0, end: 4, bold: true }] });
  });

  it('refuses bold, italic or underlining that is not true or false, in a step that makes a text box or changes one, and changes nothing', () => {
    const context = built();
    const before = JSON.stringify(context.doc.lesson);
    for (const [mark, given] of [['bold', 'yes'], ['italic', 0], ['underline', 1], ['bold', null]] as const) {
      const style = { [mark]: given } as object;
      const steps: Step[] = [{ do: 'restyleText', ids: ['o1'], style }, ...(mark === 'underline' ? [] : ([{ do: 'editText', id: 'o1', words: 'Heat', style }, { do: 'addText', at: [9, 9], words: 'Heat', style }] as Step[]))];
      for (const step of steps) expect(() => runSteps(context, [step]), `${step.do} ${mark}`).toThrow(`${mark} must be true or false.`);
    }
    expect(JSON.stringify(context.doc.lesson)).toBe(before);
  });

  it('changes the formatting of text boxes, and measures again the ones that hug their words', () => {
    const context = built();
    // The question is told to hug its words. The answer wraps at the width it was given when new.
    runSteps(context, [{ do: 'setFitsWidth', id: 'o1', fits: true }]);
    // A shape among them is passed over, as it is when the text controls are used on a mixed selection.
    expect(did(context, [{ do: 'restyleText', ids: ['o1', 'o2', 'o3'], style: { fontSize: 24 } }])).toEqual(['Change Text']);
    expect(object<TextObject>(context, 'o1')).toMatchObject({ fontSize: 24, width: 27 * 12 });
    expect(object<TextObject>(context, 'o3')).toMatchObject({ fontSize: 24, bold: true, width: 306 });
    expect(did(context, [{ do: 'restyleText', ids: ['o1'], style: { fontSize: 24 } }])).toEqual([null]);
  });

  it('sets whether a text box hugs its words, and does nothing when it already does as it is told', () => {
    const context = built();
    // A new box wraps, so there is nothing to do to make it wrap.
    expect(did(context, [{ do: 'setFitsWidth', id: 'o1', fits: false }])).toEqual([null]);
    expect(did(context, [{ do: 'setFitsWidth', id: 'o1', fits: true }])).toEqual(['Change Width']);
    expect(object<TextObject>(context, 'o1').autoWidth).toBe(true);
    expect(did(context, [{ do: 'setFitsWidth', id: 'o1', fits: true }])).toEqual([null]);
    expect(did(context, [{ do: 'setFitsWidth', id: 'o1', fits: false }])).toEqual(['Change Width']);
    expect(object<TextObject>(context, 'o1')).not.toHaveProperty('autoWidth');
    expect(() => runSteps(context, [{ do: 'setFitsWidth', id: 'o2', fits: true }])).toThrow('"o2" is not a text box.');
  });

  it('changes the kind and look of shapes', () => {
    const context = built();
    expect(did(context, [{ do: 'restyleShapes', ids: ['o2'], style: { shape: 'ellipse', fill: null, strokeWidth: 3 } }])).toEqual(['Change Shape']);
    expect(object<ShapeObject>(context, 'o2')).toMatchObject({ shape: 'ellipse', fill: null, stroke: '#0b6e8f', strokeWidth: 3, label: 'Reveal' });
    expect(() => runSteps(context, [{ do: 'restyleShapes', ids: ['o2'], style: { shape: 'star' as 'rect' } }])).toThrow(
      'shape must be one of: rect, ellipse, line',
    );
  });

  it('draws ink as the pen does: on the page, to a hundredth, one point for each place', () => {
    const context = built();
    const results = runSteps(context, [
      { do: 'drawStroke', points: [[10, 10], [20.123, 20.456], [20.123, 20.456], [700, 30]] },
      { do: 'drawStroke', ink: 'class', pen: { color: '#c0392b', width: 6 }, points: [[5, 5, 0.8]] },
    ]);
    expect(results).toEqual([
      { step: 'drawStroke', did: 'Draw', id: 'o4' },
      { step: 'drawStroke', did: 'Draw', id: 'k1' },
    ]);
    expect(object<InkObject>(context, 'o4')).toEqual({
      id: 'o4',
      type: 'ink',
      layer: 'upper',
      z: 0,
      color: '#1c2530',
      width: 3,
      points: [[10, 10, 0.5], [20.12, 20.46, 0.5], [612, 30, 0.5]],
    });
    // Class ink is an ink object on the class layer, and keeps its own kind of id.
    expect(object<InkObject>(context, 'k1')).toEqual({ id: 'k1', type: 'ink', layer: 'class', z: 0, color: '#c0392b', width: 6, points: [[5, 5, 0.8]] });
    expect(() => runSteps(context, [{ do: 'drawStroke', points: [] }])).toThrow('points must be a list with at least one point');
    expect(() => runSteps(context, [{ do: 'drawStroke', ink: 'magic' as 'class', points: [[1, 1]] }])).toThrow(
      'ink must be one of: permanent, class.',
    );
  });

  it('rubs ink out along a path, of both kinds or only of class ink, and takes only what the eraser touches', () => {
    const context = built();
    runSteps(context, [
      { do: 'drawStroke', points: [[10, 10], [110, 10]] },
      { do: 'drawStroke', ink: 'class', points: [[10, 40], [110, 40]] },
      { do: 'drawStroke', ink: 'class', points: [[200, 5], [200, 6]] },
    ]);
    // Down across both lines with the small eraser, as while teaching: only the class ink is cut, and what is left beyond the cut is a stroke of its own.
    expect(runSteps(context, [{ do: 'rubOut', path: [[60, 0], [60, 60]], size: 4, inClass: true }])).toEqual([{ step: 'rubOut', did: 'Erase', ids: ['k3'] }]);
    expect(object<InkObject>(context, 'k1').points).toEqual([[10, 40, 0.5], [54.5, 40, 0.5]]);
    expect(object<InkObject>(context, 'k3')).toEqual({ ...object<InkObject>(context, 'k1'), id: 'k3', points: [[65.5, 40, 0.5], [110, 40, 0.5]] });
    expect(object<InkObject>(context, 'o4').points).toEqual([[10, 10, 0.5], [110, 10, 0.5]]);
    // The same again as while preparing takes the permanent ink too, and has nothing more to take from the class ink.
    expect(runSteps(context, [{ do: 'rubOut', path: [[60, 0], [60, 60]], size: 4 }])).toEqual([{ step: 'rubOut', did: 'Erase', ids: ['o5'] }]);
    expect(objects(context).map((each) => each.id)).toEqual(['o1', 'o2', 'o3', 'o4', 'o5', 'k1', 'k3', 'k2']);
    // One place is an eraser pressed and lifted. It is the middle size unless the step says, and what has nothing left is gone.
    expect(runSteps(context, [{ do: 'rubOut', path: [[210, 5]] }])).toEqual([{ step: 'rubOut', did: 'Erase', ids: [] }]);
    expect(objects(context).map((each) => each.id)).toEqual(['o1', 'o2', 'o3', 'o4', 'o5', 'k1', 'k3']);
    // What the eraser takes can end exactly at one of a stroke's points, and the rest of the stroke is left.
    runSteps(context, [{ do: 'drawStroke', ink: 'class', points: [[300, 500], [311.5, 500], [500, 500]] }]);
    expect(runSteps(context, [{ do: 'rubOut', path: [[300, 500]], size: 10 }])).toEqual([{ step: 'rubOut', did: 'Erase', ids: [] }]);
    expect(object<InkObject>(context, 'k4').points).toEqual([[311.5, 500, 0.5], [500, 500, 0.5]]);
    // It takes only ink: straight through the question, the button and its answer.
    expect(runSteps(context, [{ do: 'rubOut', path: [[60, 100], [60, 400]], size: 24 }])).toEqual([{ step: 'rubOut', did: null, ids: [] }]);

    expect(() => runSteps(context, [{ do: 'rubOut', path: [[60, 0]], size: 7 }])).toThrow('size must be one of the eraser’s sizes: 4 (Small), 10 (Medium), 24 (Large).');
    for (const path of [[], [[60]], [[60, 0], [1, 2, 3]], [['60', 0]], 'across'] as unknown as Array<Array<[number, number]>>) {
      expect(() => runSteps(context, [{ do: 'rubOut', path }])).toThrow('path must be a list with at least one place, each as [x, y].');
    }

    // Clearing the class ink takes only the ink on the class layer.
    runSteps(context, [{ do: 'addShape', inClass: true, box: { x: 300, y: 300, width: 40, height: 40 } }]);
    expect(did(context, [{ do: 'wipeClassInk' }, { do: 'wipeClassInk' }])).toEqual(['Clear Class Ink', null]);
    expect(objects(context).map((each) => each.id)).toEqual(['o1', 'o2', 'o3', 'o4', 'o5', 'o6']);
  });

  it('moves objects together, as a drag does, and no further than a drag could', () => {
    const context = built();
    expect(did(context, [{ do: 'moveObjects', ids: ['o1', 'o2'], by: [10.004, -5] }])).toEqual(['Move']);
    expect(object<TextObject>(context, 'o1')).toMatchObject({ x: 70, y: 45 });
    expect(object<ShapeObject>(context, 'o2')).toMatchObject({ x: 70, y: 115 });

    // Both may leave the page, and neither may go more than a page clear of it, so both stop when the first is.
    runSteps(context, [{ do: 'moveObjects', ids: ['o1', 'o2'], by: [-5000, -5000] }]);
    // The button, 120 wide, is a page's width clear to the left first. The words, a line 22.5 deep, are a page's height clear above first.
    expect(object<TextObject>(context, 'o1')).toMatchObject({ x: -732, y: -814.5 });
    expect(object<ShapeObject>(context, 'o2')).toMatchObject({ x: -732, y: -744.5 });
    expect(did(context, [{ do: 'moveObjects', ids: ['o1', 'o2'], by: [-5, -5] }])).toEqual([null]);
  });

  it('moves objects in class, as a drag while teaching does, and leaves their own place alone', () => {
    const context = built();
    expect(did(context, [{ do: 'moveInClass', ids: ['o1', 'o2'], by: [10.004, -5] }])).toEqual(['Move']);
    expect(object<TextObject>(context, 'o1')).toMatchObject({ x: 60, y: 50, movedInClass: [10, -5] });
    expect(object<ShapeObject>(context, 'o2')).toMatchObject({ x: 60, y: 120, movedInClass: [10, -5] });

    // No further than a drag while teaching goes: it is 120 wide from 60, and its middle is left thirty points in from the page's edge.
    runSteps(context, [{ do: 'moveInClass', ids: ['o2'], by: [-500, 0] }]);
    expect(object(context, 'o2').movedInClass).toEqual([-90, -5]);
    expect(did(context, [{ do: 'moveInClass', ids: ['o2'], by: [-5, 0] }])).toEqual([null]);
    // Back to where it was prepared, it carries no field at all.
    runSteps(context, [{ do: 'moveInClass', ids: ['o2'], by: [90, 5] }]);
    expect(object(context, 'o2')).not.toHaveProperty('movedInClass');
  });

  it('refuses to move in class an object that is locked, or ink, which a drag while teaching does not pick up', () => {
    const context = built();
    runSteps(context, [
      { do: 'drawStroke', points: [[10, 10], [20, 20]] },
      { do: 'setLocked', ids: ['o2'], locked: true },
    ]);
    const before = JSON.stringify(context.doc.lesson);
    expect(() => runSteps(context, [{ do: 'moveInClass', ids: ['o1', 'o2'], by: [5, 5] }])).toThrow('"o2" is locked, so it cannot be moved.');
    expect(() => runSteps(context, [{ do: 'moveInClass', ids: ['o4'], by: [5, 5] }])).toThrow(
      '"o4" is ink, which is not moved while teaching.',
    );
    expect(JSON.stringify(context.doc.lesson)).toBe(before);
  });

  it('resets a page: what was moved in class goes back, and the class layer is emptied', () => {
    const context = built();
    runSteps(context, [
      { do: 'moveInClass', ids: ['o2'], by: [30, 40] },
      { do: 'drawStroke', ink: 'class', points: [[10, 10], [20, 20]] },
      { do: 'addShape', inClass: true, box: { x: 300, y: 300, width: 40, height: 40 } },
    ]);
    expect(did(context, [{ do: 'resetPage' }, { do: 'resetPage' }])).toEqual(['Reset Page', null]);
    expect(objects(context).some((each) => 'movedInClass' in each)).toBe(false);
    expect(objects(context).map((each) => each.id)).toEqual(['o1', 'o2', 'o3']);
    expect(did(context, [{ do: 'undo' }])).toEqual(['Undo Reset Page']);
    expect(object(context, 'o2').movedInClass).toEqual([30, 40]);
    expect(objects(context).map((each) => `${each.id} ${each.layer}`)).toEqual(['o1 middle', 'o2 middle', 'o3 middle', 'k1 class', 'o4 class']);
  });

  it('resets a lesson: every page is reset, as one step, and a second reset does nothing', () => {
    const context = built();
    runSteps(context, [
      { do: 'moveInClass', ids: ['o2'], by: [30, 40] },
      { do: 'addBlankPage' },
      { do: 'drawStroke', page: 2, ink: 'class', points: [[10, 10], [20, 20]] },
      { do: 'addShape', page: 2, inClass: true, box: { x: 300, y: 300, width: 40, height: 40 } },
    ]);
    expect(objects(context, 2)).toHaveLength(2);
    expect(did(context, [{ do: 'resetLesson' }, { do: 'resetLesson' }])).toEqual(['Reset Lesson', null]);
    expect(objects(context).some((each) => 'movedInClass' in each)).toBe(false);
    expect(objects(context, 2)).toEqual([]);
    expect(did(context, [{ do: 'undo' }])).toEqual(['Undo Reset Lesson']);
    expect(object(context, 'o2').movedInClass).toEqual([30, 40]);
    expect(objects(context, 2)).toHaveLength(2);
  });

  it('draws a shape in class, on the class layer, and moves it there for real as a drag while teaching does', () => {
    const context = built();
    const results = runSteps(context, [
      { do: 'addShape', inClass: true, shape: 'ellipse', box: { x: 300, y: 300, width: 40, height: 30 } },
      { do: 'moveInClass', ids: ['o4'], by: [10, -20] },
    ]);
    expect(results).toEqual([
      { step: 'addShape', did: 'Add Shape', id: 'o4' },
      { step: 'moveInClass', did: 'Move' },
    ]);
    expect(object<ShapeObject>(context, 'o4')).toMatchObject({ layer: 'class', z: 0, shape: 'ellipse', x: 310, y: 280 });
    expect(object(context, 'o4')).not.toHaveProperty('movedInClass');
  });

  it('keeps what was made in class by moving it down to a prepared layer, and moves nothing onto the class layer', () => {
    const context = built();
    runSteps(context, [
      { do: 'drawStroke', ink: 'class', points: [[10, 10], [20, 20]] },
      { do: 'drawStroke', ink: 'class', points: [[30, 10], [40, 20]] },
      { do: 'addShape', inClass: true, box: { x: 300, y: 300, width: 40, height: 40 } },
    ]);
    const layerOf = (id: string): string => object(context, id).layer;
    expect(did(context, [{ do: 'restackObjects', ids: ['k1', 'k2'], layer: 'upper', index: 0 }])).toEqual(['Reorder']);
    expect(did(context, [{ do: 'sendToLayer', ids: ['o4'], layer: 'base' }])).toEqual(['Change Layer']);
    expect([layerOf('k1'), layerOf('k2'), layerOf('o4')]).toEqual(['upper', 'upper', 'base']);

    const refusal = 'Nothing is moved onto the class layer: it holds only what is made while teaching.';
    expect(() => runSteps(context, [{ do: 'sendToLayer', ids: ['o1'], layer: 'class' as 'upper' }])).toThrow(refusal);
    expect(() => runSteps(context, [{ do: 'restackObjects', ids: ['o1'], layer: 'class' as 'upper', index: 0 }])).toThrow(refusal);
    expect(layerOf('o1')).toBe('middle');
  });

  it('refuses a step about one stroke of class ink, unless it rubs it out or keeps it, as the app offers no other', () => {
    const context = built();
    runSteps(context, [{ do: 'drawStroke', ink: 'class', points: [[10, 10], [20, 20]] }]);
    const before = JSON.stringify(context.doc.lesson);
    const refused: Step[] = [
      { do: 'moveObjects', ids: ['k1'], by: [5, 5] },
      { do: 'alignObjects', ids: ['o1', 'k1'], how: 'left' },
      { do: 'distributeObjects', ids: ['o1', 'o2', 'k1'], axis: 'vertical' },
      { do: 'centreOnPage', ids: ['o1', 'k1'], axis: 'horizontal' },
      { do: 'shiftObjects', ids: ['k1'], shift: 'back' },
      { do: 'deleteObjects', ids: ['k1'] },
      { do: 'setLocked', ids: ['k1'], locked: true },
      { do: 'setStartsHidden', id: 'k1', hidden: true },
      { do: 'setTapTarget', button: 'o2', target: 'k1' },
    ];
    for (const step of refused) {
      expect(() => runSteps(context, [step]), step.do).toThrow('"k1" is class ink, which is only erased, cleared or kept.');
    }
    expect(JSON.stringify(context.doc.lesson)).toBe(before);
  });

  it('centres objects on the page as one block', () => {
    const context = built();
    const page = context.doc.lesson.pages[0]!;
    const apart = object<ShapeObject>(context, 'o3').x - object<ShapeObject>(context, 'o2').x;
    expect(did(context, [{ do: 'centreOnPage', ids: ['o2', 'o3'], axis: 'horizontal' }])).toEqual(['Center on Page']);
    const described = describeLesson(context.doc.lesson, measureText).pages[0]!.objects;
    const [button, answer] = ['o2', 'o3'].map((id) => described.find((each) => each.id === id)!.box!);
    const left = Math.min(button!.left, answer!.left);
    const right = Math.max(button!.left + button!.width, answer!.left + answer!.width);
    expect((left + right) / 2).toBeCloseTo(page.size[0] / 2, 2);
    expect(object<ShapeObject>(context, 'o3').x - object<ShapeObject>(context, 'o2').x).toBeCloseTo(apart, 2);
    // There already, so there is nothing to do.
    expect(did(context, [{ do: 'centreOnPage', ids: ['o2', 'o3'], axis: 'horizontal' }])).toEqual([null]);
    expect(() => runSteps(context, [{ do: 'centreOnPage', ids: ['o2'], axis: 'diagonal' as 'vertical' }])).toThrow(
      'axis must be one of: horizontal, vertical.',
    );
  });

  it('spaces objects out evenly', () => {
    const context = built();
    expect(did(context, [{ do: 'distributeObjects', ids: ['o1', 'o2', 'o3'], axis: 'vertical' }])).toEqual(['Distribute']);
    // The question ends at 72.5 and the answer starts at 128. The button, 40 tall, sits evenly between.
    expect(object<ShapeObject>(context, 'o2').y).toBe(80.25);
    expect(() => runSteps(context, [{ do: 'distributeObjects', ids: ['o1', 'o2', 'o3'], axis: 'diagonal' as 'vertical' }])).toThrow(
      'axis must be one of: horizontal, vertical.',
    );
  });

  it('sets the numbers typed to place and size an object, where its kind has them', () => {
    const context = built();
    expect(
      did(context, [
        { do: 'setFrameField', id: 'o2', field: 'width', value: 200 },
        { do: 'setFrameField', id: 'o2', field: 'x', value: 12 },
        { do: 'setFrameField', id: 'o1', field: 'width', value: 5 },
      ]),
    ).toEqual(['Resize', 'Move', 'Resize']);
    expect(object<ShapeObject>(context, 'o2')).toMatchObject({ x: 12, width: 200 });
    // A typed width is one the box wraps at, and it is never narrower than 10 points.
    expect(object<TextObject>(context, 'o1')).toMatchObject({ width: 10 });
    expect(object<TextObject>(context, 'o1')).not.toHaveProperty('autoWidth');

    expect(() => runSteps(context, [{ do: 'setFrameField', id: 'o1', field: 'height', value: 50 }])).toThrow('"o1" has no height to set.');
    runSteps(context, [{ do: 'drawStroke', points: [[10, 10], [20, 20]] }]);
    expect(() => runSteps(context, [{ do: 'setFrameField', id: 'o4', field: 'x', value: 50 }])).toThrow('"o4" has no x to set.');
    expect(() => runSteps(context, [{ do: 'setFrameField', id: 'o2', field: 'depth' as 'x', value: 1 }])).toThrow(
      'field must be one of: x, y, width, height.',
    );
  });

  it('resizes an object by a handle, as dragging it does, and no further than a drag could', () => {
    const context = built();
    expect(
      did(context, [
        { do: 'resizeObject', id: 'o2', handle: 'bottom-right', to: [240, 200] },
        { do: 'resizeObject', id: 'o2', handle: 'top-left', to: [30, 100], keepProportions: true },
        { do: 'resizeObject', id: 'o1', handle: 'right', to: [200, 0] },
        // Left where it is, there is nothing to do.
        { do: 'resizeObject', id: 'o1', handle: 'right', to: [200, 0] },
      ]),
    ).toEqual(['Resize', 'Resize', 'Resize', null]);
    // The button grew to 180 by 80, and then by a quarter both ways from its bottom-right corner.
    expect(object<ShapeObject>(context, 'o2')).toMatchObject({ x: 15, y: 100, width: 225, height: 100 });
    // A dragged width is one the box wraps at, as a typed one is.
    expect(object<TextObject>(context, 'o1')).toMatchObject({ x: 60, width: 140 });
    expect(object<TextObject>(context, 'o1')).not.toHaveProperty('autoWidth');

    // The handle stops a page's width clear of the page, which is 1224 across, and a point short of the side opposite.
    runSteps(context, [{ do: 'resizeObject', id: 'o2', handle: 'right', to: [5000, 0] }]);
    expect(object<ShapeObject>(context, 'o2')).toMatchObject({ x: 15, width: 1209 });
    runSteps(context, [{ do: 'resizeObject', id: 'o2', handle: 'right', to: [-5000, 0] }]);
    expect(object<ShapeObject>(context, 'o2')).toMatchObject({ x: 15, width: 1 });
  });

  it('refuses a handle the object does not have, and to resize ink at all', () => {
    const context = built();
    runSteps(context, [
      { do: 'drawStroke', points: [[10, 10], [20, 20]] },
      { do: 'addShape', shape: 'line', box: { x: 300, y: 300, width: 100, height: 50 } },
    ]);
    const refusals: Array<[Step, string]> = [
      [{ do: 'resizeObject', id: 'o2', handle: 'end', to: [1, 1] }, '"o2" has no end handle. It has: top-left, top, top-right, right, bottom-right, bottom, bottom-left, left.'],
      [{ do: 'resizeObject', id: 'o5', handle: 'top', to: [1, 1] }, '"o5" has no top handle. It has: start, end.'],
      [{ do: 'resizeObject', id: 'o1', handle: 'bottom', to: [1, 1] }, '"o1" has no bottom handle. It has: left, right.'],
      [{ do: 'resizeObject', id: 'o4', handle: 'right', to: [1, 1] }, '"o4" is ink, which is not resized by dragging.'],
      [{ do: 'resizeObject', id: 'o2', handle: 'middle' as 'top', to: [1, 1] }, 'handle must be one of: top-left, top, top-right, right, bottom-right, bottom, bottom-left, left, start, end.'],
      [{ do: 'resizeObject', id: 'o9', handle: 'top', to: [1, 1] }, 'There is no object "o9" on this page.'],
    ];
    const before = JSON.stringify(context.doc.lesson);
    for (const [step, message] of refusals) expect(() => runSteps(context, [step]), message).toThrow(message);
    expect(JSON.stringify(context.doc.lesson)).toBe(before);
  });

  it('reorders objects and moves them between layers', () => {
    const context = built();
    const stack = (): string[] => objects(context).map((each) => `${each.id} ${each.layer} ${each.z}`);
    expect(stack()).toEqual(['o1 middle 0', 'o2 middle 1', 'o3 middle 2']);

    expect(did(context, [{ do: 'shiftObjects', ids: ['o1'], shift: 'front' }])).toEqual(['Reorder']);
    expect(stack()).toEqual(['o1 middle 2', 'o2 middle 0', 'o3 middle 1']);

    expect(did(context, [{ do: 'sendToLayer', ids: ['o2'], layer: 'base' }])).toEqual(['Change Layer']);
    expect(stack()).toEqual(['o1 middle 1', 'o2 base 0', 'o3 middle 0']);

    // As dropping a row in the layers panel does: second from the top of Middle.
    expect(did(context, [{ do: 'restackObjects', ids: ['o2'], layer: 'middle', index: 1 }])).toEqual(['Reorder']);
    expect(stack()).toEqual(['o1 middle 2', 'o2 middle 1', 'o3 middle 0']);

    expect(() => runSteps(context, [{ do: 'sendToLayer', ids: ['o2'], layer: 'top' as 'upper' }])).toThrow(
      'layer must be one of: base, middle, upper.',
    );
    expect(() => runSteps(context, [{ do: 'shiftObjects', ids: ['o2'], shift: 'up' as 'front' }])).toThrow(
      'shift must be one of: front, forward, backward, back.',
    );
  });

  it('deletes objects, and takes back and puts back a step', () => {
    const context = built();
    expect(did(context, [{ do: 'deleteObjects', ids: ['o3'] }, { do: 'undo' }, { do: 'redo' }, { do: 'redo' }])).toEqual([
      'Delete',
      'Undo Delete',
      'Redo Delete',
      null,
    ]);
    expect(objects(context).map((each) => each.id)).toEqual(['o1', 'o2']);
  });

  it('copies and pastes, as ⌘C and ⌘V do: beside the original on its own page, and in the same place on another', () => {
    const context = built();
    const results = runSteps(context, [
      { do: 'copyObjects', ids: ['o3', 'o2'] },
      { do: 'pasteObjects' },
      { do: 'addBlankPage' },
      { do: 'pasteObjects', page: 2 },
      { do: 'pasteObjects', page: 2 },
    ]);

    expect(results).toEqual([
      { step: 'copyObjects', did: 'Copy' },
      { step: 'pasteObjects', did: 'Paste', ids: ['o4', 'o5'] },
      { step: 'addBlankPage', did: 'Add Page', id: 'p2' },
      { step: 'pasteObjects', did: 'Paste', ids: ['o6', 'o7'] },
      { step: 'pasteObjects', did: 'Paste', ids: ['o8', 'o9'] },
    ]);
    // The button was at 60, 120 and its answer at 220, 128. Each pasted button shows the answer pasted with it.
    expect(object<ShapeObject>(context, 'o4')).toMatchObject({ x: 70, y: 130, label: 'Reveal', onTap: { toggle: ['o5'] } });
    expect(object<TextObject>(context, 'o5')).toMatchObject({ x: 230, y: 138, hidden: true });
    const [first, second, third, fourth] = objects(context, 2) as [ShapeObject, TextObject, ShapeObject, TextObject];
    expect(first).toMatchObject({ id: 'o6', x: 60, y: 120, onTap: { toggle: ['o7'] } });
    expect(second).toMatchObject({ id: 'o7', x: 220, y: 128 });
    expect(third).toMatchObject({ id: 'o8', x: 70, y: 130, onTap: { toggle: ['o9'] } });
    expect(fourth).toMatchObject({ id: 'o9', x: 230, y: 138 });
    expect(validateLesson(context.doc.lesson)).toMatchObject({ ok: true });
  });

  it('keeps what was copied as the text of a clip, which is what the app puts on the clipboard', () => {
    const context = built();
    expect(context.clipboard.text).toBeNull();
    runSteps(context, [{ do: 'copyObjects', ids: ['o2'] }]);
    const read = parseClip(context.clipboard.text!);
    expect(read.ok && read.clip.lesson.pages[0]!.objects.map((each) => each.id)).toEqual(['o2']);
  });

  it('cuts, as ⌘X does, and pastes back where it was cut from, as one step each', () => {
    const context = built();
    expect(runSteps(context, [{ do: 'cutObjects', ids: ['o2', 'o3'] }, { do: 'pasteObjects' }, { do: 'undo' }, { do: 'undo' }, { do: 'redo' }])).toEqual([
      { step: 'cutObjects', did: 'Cut' },
      { step: 'pasteObjects', did: 'Paste', ids: ['o4', 'o5'] },
      { step: 'undo', did: 'Undo Paste' },
      { step: 'undo', did: 'Undo Cut' },
      { step: 'redo', did: 'Redo Cut' },
    ]);
    expect(objects(context).map((each) => each.id)).toEqual(['o1']);
    runSteps(context, [{ do: 'pasteObjects' }]);
    expect(object<ShapeObject>(context, 'o6')).toMatchObject({ x: 60, y: 120, onTap: { toggle: ['o7'] } });
  });

  it('duplicates objects, as ⌘D does, without touching what was copied', () => {
    const context = built();
    const results = runSteps(context, [
      { do: 'copyObjects', ids: ['o1'] },
      { do: 'duplicateObjects', ids: ['o2', 'o3'] },
      { do: 'pasteObjects' },
    ]);
    expect(results.slice(1)).toEqual([
      { step: 'duplicateObjects', did: 'Duplicate', ids: ['o4', 'o5'] },
      { step: 'pasteObjects', did: 'Paste', ids: ['o6'] },
    ]);
    expect(object<ShapeObject>(context, 'o4')).toMatchObject({ x: 70, y: 130, onTap: { toggle: ['o5'] } });
    expect(object<TextObject>(context, 'o6')).toMatchObject({ text: 'What is energy measured in?', x: 70, y: 60 });
  });

  it('drags copies of objects, as a drag with Option held does, and no further than a drag could', () => {
    const context = built();
    const results = runSteps(context, [
      { do: 'setLocked', ids: ['o3'], locked: true },
      { do: 'dragCopies', ids: ['o2', 'o3'], by: [25.004, -40] },
      { do: 'undo' },
      { do: 'redo' },
      { do: 'dragCopies', ids: ['o2'], by: [0, 0] },
    ]);
    expect(results.slice(1)).toEqual([
      { step: 'dragCopies', did: 'Duplicate', ids: ['o4', 'o5'] },
      { step: 'undo', did: 'Undo Duplicate' },
      { step: 'redo', did: 'Redo Duplicate' },
      { step: 'dragCopies', did: null, ids: [] },
    ]);
    expect(object<ShapeObject>(context, 'o4')).toMatchObject({ x: 85, y: 80, onTap: { toggle: ['o5'] } });
    // A locked object is copied like any other, and the copy is not locked.
    expect(object(context, 'o5')).not.toHaveProperty('locked');
    expect(object<ShapeObject>(context, 'o2')).toMatchObject({ x: 60, y: 120 });

    // Neither copy may go more than a page clear of the page, so both stop where the first is, as a move does.
    runSteps(context, [{ do: 'dragCopies', ids: ['o1', 'o2'], by: [-5000, -5000] }]);
    expect(object<TextObject>(context, 'o6')).toMatchObject({ x: -732, y: -814.5 });
    expect(object<ShapeObject>(context, 'o7')).toMatchObject({ x: -732, y: -744.5 });
  });

  it('groups objects and ungroups them, each as one step, and says which group each object is in', () => {
    const context = fresh();
    runSteps(context, REVEAL);
    const results = runSteps(context, [
      { do: 'groupObjects', ids: ['o2', 'o3'] },
      // Naming one member of a group and another object makes one group of all three.
      { do: 'groupObjects', ids: ['o1', 'o3'] },
      { do: 'undo' },
      { do: 'groupObjects', ids: ['o2', 'o3'] },
      { do: 'groupObjects', ids: ['o1'] },
    ]);
    expect(results).toEqual([
      { step: 'groupObjects', did: 'Group' },
      { step: 'groupObjects', did: 'Group' },
      { step: 'undo', did: 'Undo Group' },
      { step: 'groupObjects', did: null },
      { step: 'groupObjects', did: null },
    ]);
    const groups = (): Array<string | null> => describeLesson(context.doc.lesson, measureText).pages[0]!.objects.map((object) => object.group);
    expect(groups()).toEqual([null, 'g1', 'g1']);

    expect(runSteps(context, [{ do: 'ungroupObjects', ids: ['o3'] }, { do: 'ungroupObjects', ids: ['o3'] }])).toEqual([
      { step: 'ungroupObjects', did: 'Ungroup' },
      { step: 'ungroupObjects', did: null },
    ]);
    expect(groups()).toEqual([null, null, null]);
    expect(context.doc.lesson.pages[0]!.objects.some((object) => 'group' in object)).toBe(false);
  });

  it('refuses to group what is not on the page, class ink, or a kind of object from a newer version', () => {
    const context = fresh();
    runSteps(context, [...REVEAL, { do: 'drawStroke', ink: 'class', points: [[10, 10], [20, 20]] }]);
    context.doc.execute(addObject('p1', { id: 'o9', type: 'star', layer: 'middle', z: 9 }));
    const refusals: Array<[Step, string]> = [
      [{ do: 'groupObjects', ids: ['o1', 'o7'] }, 'There is no object "o7" on this page.'],
      [{ do: 'groupObjects', ids: ['o1', 'k1'] }, '"k1" is class ink, which is only erased, cleared or kept.'],
      [{ do: 'groupObjects', ids: ['o1', 'o9'] }, '"o9" is star, a kind of object this version cannot group.'],
      [{ do: 'ungroupObjects', ids: ['o7'] }, 'There is no object "o7" on this page.'],
    ];
    for (const [step, why] of refusals) expect(() => runSteps(context, [step]), step.do).toThrow(why);
  });

  it('says which objects a copy of a group made, and not the id of the group they were given', () => {
    const context = fresh();
    runSteps(context, REVEAL);
    for (const id of ['o2', 'o3']) context.doc.execute(updateObject('p1', id, { group: 'g1' }));

    const results = runSteps(context, [
      { do: 'duplicateObjects', ids: ['o2', 'o3'] },
      { do: 'copyObjects', ids: ['o2', 'o3'] },
      { do: 'pasteObjects' },
      { do: 'dragCopies', ids: ['o2', 'o3'], by: [0, 200] },
    ]);
    expect(results.map((result) => result.ids)).toEqual([['o4', 'o5'], undefined, ['o6', 'o7'], ['o8', 'o9']]);
    const groups = context.doc.lesson.pages[0]!.objects.map((object) => [object.id, object.group]);
    expect(groups).toEqual([
      ['o1', undefined], ['o2', 'g1'], ['o3', 'g1'], ['o4', 'g2'], ['o5', 'g2'], ['o6', 'g3'], ['o7', 'g3'], ['o8', 'g4'], ['o9', 'g4'],
    ]);
  });

  it('refuses to paste before anything is copied, to copy what cannot be copied, and to cut what is locked', () => {
    const context = built();
    expect(() => runSteps(context, [{ do: 'pasteObjects' }])).toThrow('Nothing has been copied or cut by the steps before this one.');

    runSteps(context, [
      { do: 'drawStroke', ink: 'class', points: [[10, 10], [20, 20]] },
      { do: 'setLocked', ids: ['o2'], locked: true },
    ]);
    context.doc.execute(addObject('p1', { id: 'o30', type: 'sticker', layer: 'middle', z: 9 }));
    const refusals: Array<[Step, string]> = [
      [{ do: 'copyObjects', ids: ['o1', 'k1'] }, '"k1" is class ink, which is only erased, cleared or kept.'],
      [{ do: 'cutObjects', ids: ['k1'] }, '"k1" is class ink, which is only erased, cleared or kept.'],
      [{ do: 'duplicateObjects', ids: ['k1'] }, '"k1" is class ink, which is only erased, cleared or kept.'],
      [{ do: 'dragCopies', ids: ['k1'], by: [5, 5] }, '"k1" is class ink, which is only erased, cleared or kept.'],
      [{ do: 'copyObjects', ids: ['o30'] }, '"o30" is sticker, a kind of object this version cannot copy.'],
      [{ do: 'cutObjects', ids: ['o1', 'o30'] }, '"o30" is sticker, a kind of object this version cannot copy.'],
      [{ do: 'duplicateObjects', ids: ['o30'] }, '"o30" is sticker, a kind of object this version cannot copy.'],
      [{ do: 'dragCopies', ids: ['o30'], by: [5, 5] }, '"o30" is sticker, a kind of object this version cannot copy.'],
      [{ do: 'cutObjects', ids: ['o1', 'o2'] }, '"o2" is locked, so it cannot be cut.'],
      [{ do: 'copyObjects', ids: ['o9'] }, 'There is no object "o9" on this page.'],
      [{ do: 'cutObjects', ids: ['o9'] }, 'There is no object "o9" on this page.'],
      [{ do: 'duplicateObjects', ids: ['o1', 'o9'] }, 'There is no object "o9" on this page.'],
      [{ do: 'dragCopies', ids: ['o1', 'o9'], by: [5, 5] }, 'There is no object "o9" on this page.'],
    ];
    const before = JSON.stringify(context.doc.lesson);
    for (const [step, message] of refusals) expect(() => runSteps(context, [step]), step.do).toThrow(message);
    expect(JSON.stringify(context.doc.lesson)).toBe(before);
    // None of them put anything on the clipboard.
    expect(context.clipboard.text).toBeNull();
    // A locked object is copied and duplicated like any other, and the copy is not locked.
    expect(runSteps(context, [{ do: 'copyObjects', ids: ['o2'] }, { do: 'duplicateObjects', ids: ['o2'] }]).map((result) => result.did)).toEqual(['Copy', 'Duplicate']);
    expect(objects(context).at(-1)).not.toHaveProperty('locked');
  });

  it('locks and unlocks objects, which can still be restyled while locked', () => {
    const context = built();
    expect(did(context, [{ do: 'setLocked', ids: ['o1', 'o2'], locked: true }, { do: 'setLocked', ids: ['o1'], locked: true }])).toEqual(['Lock', null]);
    expect(objects(context).map((each) => each.locked)).toEqual([true, true, undefined]);
    expect(did(context, [{ do: 'labelShapes', ids: ['o2'], label: 'Tap me' }])).toEqual(['Change Label']);

    expect(did(context, [{ do: 'setLocked', ids: ['o1', 'o2'], locked: false }])).toEqual(['Unlock']);
    expect(objects(context).every((each) => !('locked' in each))).toBe(true);
    expect(did(context, [{ do: 'moveObjects', ids: ['o1'], by: [5, 5] }])).toEqual(['Move']);
  });

  it('refuses to move, size, reorder, delete or rub out an object that is locked, and says which', () => {
    const context = built();
    runSteps(context, [
      { do: 'drawStroke', points: [[10, 10], [20, 20]] },
      { do: 'setLocked', ids: ['o2', 'o4'], locked: true },
    ]);
    const refusals: Array<[Step, string]> = [
      [{ do: 'moveObjects', ids: ['o1', 'o2'], by: [5, 5] }, '"o2" is locked, so it cannot be moved.'],
      [{ do: 'alignObjects', ids: ['o1', 'o2'], how: 'left' }, '"o2" is locked, so it cannot be moved.'],
      [{ do: 'distributeObjects', ids: ['o1', 'o2', 'o3'], axis: 'vertical' }, '"o2" is locked, so it cannot be moved.'],
      [{ do: 'centreOnPage', ids: ['o1', 'o2'], axis: 'horizontal' }, '"o2" is locked, so it cannot be moved.'],
      [{ do: 'setFrameField', id: 'o2', field: 'x', value: 5 }, '"o2" is locked, so it cannot be moved.'],
      [{ do: 'setFrameField', id: 'o2', field: 'width', value: 50 }, '"o2" is locked, so it cannot be resized.'],
      [{ do: 'resizeObject', id: 'o2', handle: 'right', to: [300, 0] }, '"o2" is locked, so it cannot be resized.'],
      [{ do: 'sendToLayer', ids: ['o2'], layer: 'base' }, '"o2" is locked, so it cannot be moved to another layer.'],
      [{ do: 'shiftObjects', ids: ['o1', 'o2'], shift: 'front' }, '"o2" is locked, so it cannot be reordered.'],
      [{ do: 'restackObjects', ids: ['o1', 'o2'], layer: 'base', index: 0 }, '"o2" is locked, so it cannot be reordered.'],
      [{ do: 'deleteObjects', ids: ['o2'] }, '"o2" is locked, so it cannot be deleted.'],
      [{ do: 'rubOut', path: [[15, 0], [15, 30]] }, '"o4" is locked, so it cannot be erased.'],
    ];
    const before = JSON.stringify(context.doc.lesson);
    for (const [step, message] of refusals) expect(() => runSteps(context, [step]), step.do).toThrow(message);
    expect(JSON.stringify(context.doc.lesson)).toBe(before);
  });

  describe('with locks ignored, as Ignore Locks has them in the app', () => {
    /** The reveal lesson with a line `o4` and a stroke of ink `o5`, and then these objects locked. */
    const withLocked = (ids: string[]): StepContext => {
      const context = built();
      runSteps(context, [
        { do: 'addShape', shape: 'line', box: { x: 300, y: 300, width: 100, height: 50 } },
        { do: 'drawStroke', points: [[400, 500], [450, 540]] },
        ...(ids.length > 0 ? [{ do: 'setLocked', ids, locked: true } as const] : []),
      ]);
      return context;
    };
    // Each step, and what it leaves locked: the objects it names that are still on the page.
    const cases: Array<[step: Step, locked: string[], stillThere?: string[]]> = [
      [{ do: 'moveObjects', ids: ['o1', 'o2'], by: [5, 5] }, ['o2']],
      [{ do: 'alignObjects', ids: ['o1', 'o2'], how: 'top' }, ['o2']],
      [{ do: 'distributeObjects', ids: ['o1', 'o2', 'o4'], axis: 'vertical' }, ['o2']],
      [{ do: 'centreOnPage', ids: ['o1', 'o2'], axis: 'vertical' }, ['o2']],
      [{ do: 'setFrameField', id: 'o2', field: 'x', value: 5 }, ['o2']],
      [{ do: 'setFrameField', id: 'o2', field: 'width', value: 50 }, ['o2']],
      [{ do: 'resizeObject', id: 'o2', handle: 'right', to: [300, 0] }, ['o2']],
      [{ do: 'turnObject', id: 'o2', by: 30 }, ['o2']],
      [{ do: 'setAngle', id: 'o2', angle: 30 }, ['o2']],
      [{ do: 'flipObject', id: 'o4', across: 'horizontal' }, ['o4']],
      [{ do: 'sendToLayer', ids: ['o2'], layer: 'base' }, ['o2']],
      [{ do: 'shiftObjects', ids: ['o2'], shift: 'front' }, ['o2']],
      [{ do: 'restackObjects', ids: ['o1', 'o2'], layer: 'base', index: 0 }, ['o1', 'o2']],
      [{ do: 'deleteObjects', ids: ['o2'] }, ['o2'], []],
      [{ do: 'cutObjects', ids: ['o1', 'o2'] }, ['o2'], []],
      [{ do: 'rubOut', path: [[400, 500], [450, 540]] }, ['o5'], []],
      [{ do: 'editText', id: 'o3', words: '  ' }, ['o3'], []],
    ];

    for (const [step, locked, stillThere = locked] of cases) {
      it(`${step.do}${step.do === 'setFrameField' ? ` of ${step.field}` : ''} does to a locked object what it does to any other, and leaves it locked`, () => {
        // Kept, as they are unless a step says otherwise, the locks refuse it.
        const kept = withLocked(locked);
        const before = JSON.stringify(kept.doc.lesson);
        expect(() => runSteps(kept, [step])).toThrow(' is locked, so it cannot be ');
        expect(() => runSteps(kept, [{ ...step, locks: 'kept' } as Step])).toThrow(' is locked, so it cannot be ');
        expect(JSON.stringify(kept.doc.lesson)).toBe(before);

        // Ignored, the step does what it would have done had the objects been unlocked, then locked again.
        const ignored = withLocked(locked);
        const [result] = runSteps(ignored, [{ ...step, locks: 'ignored' } as Step]);
        expect(result!.did).not.toBeNull();
        const unlocked = withLocked([]);
        runSteps(unlocked, [step, ...(stillThere.length > 0 ? [{ do: 'setLocked', ids: stillThere, locked: true } as const] : [])]);
        // The same lesson, field for field. The order of an object's fields can differ, since it was locked first here.
        expect(ignored.doc.lesson).toEqual(unlocked.doc.lesson);
      });
    }

    it('refuses a word for locks that is neither kept nor ignored', () => {
      const context = withLocked(['o2']);
      expect(() => runSteps(context, [{ do: 'moveObjects', ids: ['o2'], by: [5, 5], locks: 'off' as 'ignored' }])).toThrow(
        'Step 1 (moveObjects) could not be done. locks must be one of: kept, ignored.',
      );
    });

    it('never moves a locked object in class: locks always hold while teaching, as in the app', () => {
      const context = withLocked(['o2']);
      const before = JSON.stringify(context.doc.lesson);
      expect(() => runSteps(context, [{ do: 'moveInClass', ids: ['o2'], by: [5, 5], locks: 'ignored' } as Step])).toThrow(
        'Step 1 (moveInClass) could not be done. Locks always hold while teaching: a move in class cannot ignore them.',
      );
      expect(JSON.stringify(context.doc.lesson)).toBe(before);
    });
  });

  it('duplicates, moves, resizes and deletes pages', () => {
    const context = built();
    const results = runSteps(context, [
      { do: 'duplicatePage', page: 1 },
      { do: 'movePage', page: 2, to: 1 },
      { do: 'movePage', page: 1, to: 1 },
      { do: 'addBlankPage', orientation: 'landscape' },
      { do: 'setPageSize', page: 3, size: [960, 540] },
      { do: 'deletePage', page: 2 },
    ]);
    expect(results).toEqual([
      { step: 'duplicatePage', did: 'Duplicate Page', id: 'p2' },
      { step: 'movePage', did: 'Move Page' },
      { step: 'movePage', did: null },
      { step: 'addBlankPage', did: 'Add Page', id: 'p3' },
      { step: 'setPageSize', did: 'Change Page Size' },
      { step: 'deletePage', did: 'Delete Page' },
    ]);

    // The copy went first, the original was deleted, and the new page is last.
    const [copy, wide] = context.doc.lesson.pages;
    expect(context.doc.lesson.pages.map((page) => page.id)).toEqual(['p2', 'p3']);
    expect(copy!.objects.map((each) => each.id)).toEqual(['o4', 'o5', 'o6']);
    // The copied button shows the copied answer.
    expect(copy!.objects[1]!.onTap).toEqual({ toggle: ['o6'] });
    expect(wide!.size).toEqual([960, 540]);
  });

  it('refuses a page step that does not say which page, or asks for what a page cannot be', () => {
    const context = built();
    const attempt = (step: Step) => () => runSteps(context, [step]);
    expect(attempt({ do: 'deletePage' } as Step)).toThrow('Say which page, with "page".');
    expect(attempt({ do: 'duplicatePage', page: 4 })).toThrow('There is no page 4. The lesson has 1.');
    expect(attempt({ do: 'deletePage', page: 1 })).toThrow('A lesson needs at least one page.');
    expect(attempt({ do: 'movePage', page: 1, to: 2 })).toThrow('A page can be moved to a place from 1 to 1.');
    expect(attempt({ do: 'movePage', page: 1, to: 0 })).toThrow('A page can be moved to a place from 1 to 1.');
    expect(attempt({ do: 'setPageSize', page: 1, size: [10, 540] })).toThrow('A page can be from 72 to 3600 points each way.');
    expect(attempt({ do: 'addBlankPage', orientation: 'sideways' as 'portrait' })).toThrow(
      'Step 1 (addBlankPage) could not be done. orientation must be one of: portrait, landscape.',
    );
    expect(context.doc.lesson.pages).toHaveLength(1);
  });

  it('refuses a look with a name in it that the look does not have, so nothing misspelt is saved', () => {
    const context = built();
    const attempt = (step: Step) => () => runSteps(context, [step]);
    const text = 'style has no "colour". It has: fontSize, bold, italic, align, color.';
    expect(attempt({ do: 'addText', at: [0, 0], words: 'Hi', style: { colour: '#c0392b' } as object })).toThrow(text);
    expect(attempt({ do: 'editText', id: 'o1', words: 'Hi', style: { colour: '#c0392b' } as object })).toThrow(text);
    // The step that restyles whole boxes can underline them too, which is not a field of a box's own formatting.
    expect(attempt({ do: 'restyleText', ids: ['o1'], style: { colour: '#c0392b' } as object })).toThrow('style has no "colour". It has: fontSize, bold, italic, align, color, underline.');
    expect(attempt({ do: 'restyleShapes', ids: ['o2'], style: { outline: null } as object })).toThrow(
      'style has no "outline". It has: shape, fill, stroke, strokeWidth.',
    );
    // A new shape's kind is given beside its look, not in it.
    expect(attempt({ do: 'addShape', box: { x: 0, y: 0, width: 9, height: 9 }, style: { shape: 'line' } as object })).toThrow(
      'style has no "shape". It has: fill, stroke, strokeWidth.',
    );
    expect(attempt({ do: 'drawStroke', pen: { colour: '#c0392b' } as object, points: [[1, 1]] })).toThrow(
      'pen has no "colour". It has: color, width.',
    );
    expect(objects(context)).toHaveLength(3);
  });

  it('refuses text of a size or a colour the app never gives, whichever step asks, and says what it gives', () => {
    const context = built();
    const attempt = (step: Step) => () => runSteps(context, [step]);
    const sizes = 'could not be done. fontSize must be a whole number from 4 to 400, which are the sizes the app makes text.';
    expect(attempt({ do: 'addText', at: [0, 0], words: 'Hi', style: { fontSize: 500 } })).toThrow(`Step 1 (addText) ${sizes}`);
    expect(attempt({ do: 'editText', id: 'o1', words: 'Hi', style: { fontSize: 17.6 } })).toThrow(`Step 1 (editText) ${sizes}`);
    expect(attempt({ do: 'restyleText', ids: ['o1'], style: { fontSize: 3 } })).toThrow(`Step 1 (restyleText) ${sizes}`);
    const colours = 'color must be a color as the app gives one: # and six hex digits in small letters, such as #c0392b.';
    expect(attempt({ do: 'addText', at: [0, 0], words: 'Hi', style: { color: '#C0392B' } })).toThrow(colours);
    expect(attempt({ do: 'editText', id: 'o1', words: 'Hi', style: { color: '#c0392b80' } })).toThrow(colours);
    expect(attempt({ do: 'restyleText', ids: ['o1'], style: { color: '#C0392B' } })).toThrow(colours);
    // A look that is refused changes nothing, even where no text box is named to change.
    expect(attempt({ do: 'restyleText', ids: ['o2'], style: { fontSize: 500 } })).toThrow(sizes);
    expect(objects(context)).toHaveLength(3);
    expect(object<TextObject>(context, 'o1')).toMatchObject({ text: 'What is energy measured in?', fontSize: 18, color: '#1c2530' });
    // The smallest and the largest the app gives are taken.
    expect(did(context, [{ do: 'restyleText', ids: ['o1'], style: { fontSize: 4 } }, { do: 'restyleText', ids: ['o1'], style: { fontSize: 400 } }])).toEqual([
      'Change Text',
      'Change Text',
    ]);
  });

  it('refuses a fill, an outline or an outline\'s width the app never gives, for a shape and for a polygon', () => {
    const context = built();
    const attempt = (step: Step) => () => runSteps(context, [step]);
    const box = { x: 0, y: 0, width: 50, height: 50 };
    const widths = 'could not be done. strokeWidth must be from 0 to 40 in halves of a point, which are the widths the app makes an outline.';
    expect(attempt({ do: 'addShape', box, style: { strokeWidth: 99 } })).toThrow(`Step 1 (addShape) ${widths}`);
    expect(attempt({ do: 'restyleShapes', ids: ['o2'], style: { strokeWidth: 1.3 } })).toThrow(`Step 1 (restyleShapes) ${widths}`);
    expect(attempt({ do: 'addPolygon', sides: 5, box, style: { strokeWidth: 40.5 } })).toThrow(`Step 1 (addPolygon) ${widths}`);
    const colour = 'must be a color as the app gives one: # and six hex digits in small letters, such as #c0392b, or null for none.';
    expect(attempt({ do: 'addShape', box, style: { fill: '#FDF0C4' } })).toThrow(`fill ${colour}`);
    expect(attempt({ do: 'restyleShapes', ids: ['o2'], style: { stroke: '#0b6e8f80' } })).toThrow(`stroke ${colour}`);
    expect(attempt({ do: 'addPolygon', sides: 5, box, style: { fill: '#fdf0c480' } })).toThrow(`fill ${colour}`);
    expect(objects(context)).toHaveLength(3);
    expect(object<ShapeObject>(context, 'o2')).toMatchObject({ fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 });
    // No outline, and the widest the app gives, are taken.
    expect(did(context, [{ do: 'restyleShapes', ids: ['o2'], style: { strokeWidth: 0 } }, { do: 'restyleShapes', ids: ['o2'], style: { strokeWidth: 40 } }])).toEqual([
      'Change Shape',
      'Change Shape',
    ]);
  });

  it('refuses a label with a line break in it, which the app\'s label field cannot hold', () => {
    const context = built();
    expect(() => runSteps(context, [{ do: 'labelShapes', ids: ['o2'], label: 'Tap\nme' }])).toThrow(
      'Step 1 (labelShapes) could not be done. label must be on one line: the app gives a label no line break.',
    );
    expect(object<ShapeObject>(context, 'o2').label).toBe('Reveal');
  });

  it('refuses ink in a colour or of a width the pen is not offered in, and says which it is', () => {
    const context = built();
    const attempt = (pen: object) => () => runSteps(context, [{ do: 'drawStroke', pen, points: [[1, 1], [20, 20]] }]);
    expect(attempt({ color: '#123456' })).toThrow(
      "Step 1 (drawStroke) could not be done. color must be one of the pen's colors: #1c2530 (Black), #c0392b (Red), #0b6e8f (Blue), #1e7b34 (Green).",
    );
    expect(attempt({ width: 77 })).toThrow("Step 1 (drawStroke) could not be done. width must be one of the pen's widths: 1.5 (Fine), 3 (Medium), 6 (Thick), 14 (Marker).");
    // The highlighter's yellow is the highlighter's, and no colour of the pen.
    expect(attempt({ color: '#ffd60a80' })).toThrow("color must be one of the pen's colors");
    expect(objects(context)).toHaveLength(3);
  });

  it('draws with the highlighter when a stroke says so, in the highlighter’s own colours and widths and no others', () => {
    const context = built();
    const points: Array<[number, number]> = [[1, 1], [20, 20]];
    // With nothing said of its look, it is the highlighter every lesson starts with.
    expect(runSteps(context, [{ do: 'drawStroke', tool: 'highlighter', points }])).toEqual([{ step: 'drawStroke', did: 'Draw', id: 'o4' }]);
    expect(object<InkObject>(context, 'o4')).toEqual({ id: 'o4', type: 'ink', layer: 'upper', z: 0, color: '#ffd60a80', width: 20, points: [[1, 1, 0.5], [20, 20, 0.5]] });
    // In class it is class ink, as the pen's is.
    runSteps(context, [{ do: 'drawStroke', tool: 'highlighter', ink: 'class', pen: { color: '#ff6fb580', width: 14 }, points }]);
    expect(object<InkObject>(context, 'k1')).toMatchObject({ layer: 'class', color: '#ff6fb580', width: 14 });
    // Naming the pen is the same as naming neither.
    runSteps(context, [{ do: 'drawStroke', tool: 'pen', points }]);
    expect(object<InkObject>(context, 'o5')).toMatchObject({ color: '#1c2530', width: 3 });

    const attempt = (step: object) => () => runSteps(context, [{ do: 'drawStroke', points, ...step } as Step]);
    expect(attempt({ tool: 'highlighter', pen: { color: '#1c2530' } })).toThrow(
      "Step 1 (drawStroke) could not be done. color must be one of the highlighter's colors: #ffd60a80 (Yellow), #5fd35f80 (Green), #ff6fb580 (Pink), #4fb3ff80 (Blue).",
    );
    expect(attempt({ tool: 'highlighter', pen: { width: 3 } })).toThrow("width must be one of the highlighter's widths: 14 (Narrow), 20 (Medium), 28 (Wide).");
    expect(attempt({ tool: 'brush' })).toThrow('Step 1 (drawStroke) could not be done. tool must be one of: pen, highlighter.');
    expect(objects(context)).toHaveLength(6);
  });

  it('refuses a look that is not a set of names and values, in words', () => {
    const attempt = (step: object) => () => runSteps(fresh(), [step as Step]);
    expect(attempt({ do: 'addText', at: [10, 10], words: 'Joules', style: 5 })).toThrow(
      'Step 1 (addText) could not be done. style must be in braces, with any of: fontSize, bold, italic, align, color.',
    );
    expect(attempt({ do: 'drawStroke', pen: true, points: [[1, 1], [20, 20]] })).toThrow('Step 1 (drawStroke) could not be done. pen must be in braces, with any of: color, width.');
    expect(attempt({ do: 'addShape', box: { x: 10, y: 10, width: 50, height: 50 }, style: ['#c0392b'] })).toThrow(
      'Step 1 (addShape) could not be done. style must be in braces, with any of: fill, stroke, strokeWidth.',
    );
    expect(attempt({ do: 'addText', at: [10, 10], words: 'Joules', style: null })).toThrow('style must be in braces');
  });

  it('works on shapes and ink a lesson already holds in looks the app never gives, and leaves them as they are', () => {
    const lesson = blankLesson();
    const shape: ShapeObject = { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', fill: '#FDF0C480', stroke: '#0B6E8F', strokeWidth: 77.3, x: 40, y: 40, width: 100, height: 60 };
    const ink: InkObject = { id: 'o2', type: 'ink', layer: 'upper', z: 0, color: '#123456', width: 2.2, points: [[300, 300, 0.5], [320, 330, 0.5]] };
    lesson.lesson.pages[0]!.objects.push(shape, ink);
    const context: StepContext = { ...fresh(), doc: new LessonDocument(lesson) };
    expect(did(context, [
      { do: 'restyleShapes', ids: ['o1'], style: { shape: 'ellipse' } },
      { do: 'labelShapes', ids: ['o1'], label: 'Kept' },
      { do: 'moveObjects', ids: ['o1', 'o2'], by: [10, 0] },
    ])).toEqual(['Change Shape', 'Change Label', 'Move']);
    expect(object<ShapeObject>(context, 'o1')).toEqual({ ...shape, shape: 'ellipse', label: 'Kept', x: 50 });
    expect(object<InkObject>(context, 'o2')).toMatchObject({ color: '#123456', width: 2.2 });
  });

  it('works on text a lesson already holds at a size and in a colour the app never gives, and leaves them as they are', () => {
    const lesson = blankLesson();
    const held: TextObject = { id: 'o1', type: 'text', layer: 'middle', z: 0, x: 40, y: 40, width: 300, text: 'Huge', fontSize: 500.5, bold: false, italic: false, align: 'left', color: '#C0392B80' };
    lesson.lesson.pages[0]!.objects.push(held);
    const context: StepContext = { ...fresh(), doc: new LessonDocument(lesson) };
    expect(did(context, [
      { do: 'editText', id: 'o1', words: 'Still huge' },
      { do: 'restyleText', ids: ['o1'], style: { bold: true } },
      { do: 'moveObjects', ids: ['o1'], by: [10, 0] },
    ])).toEqual(['Edit Text', 'Change Text', 'Move']);
    expect(object<TextObject>(context, 'o1')).toEqual({ ...held, x: 50, text: 'Still huge', bold: true });
  });

  it('refuses an object that is not on the page, whichever step names it', () => {
    const context = built();
    const missing = 'There is no object "o9" on this page.';
    const steps: Step[] = [
      { do: 'labelShapes', ids: ['o2', 'o9'], label: 'No' },
      { do: 'alignObjects', ids: ['o1', 'o9'], how: 'left' },
      { do: 'restyleText', ids: ['o9'], style: { bold: true } },
      { do: 'restyleShapes', ids: ['o9'], style: { fill: null } },
      { do: 'moveObjects', ids: ['o1', 'o9'], by: [1, 1] },
      { do: 'distributeObjects', ids: ['o1', 'o2', 'o9'], axis: 'vertical' },
      { do: 'restackObjects', ids: ['o9'], layer: 'upper', index: 0 },
      { do: 'sendToLayer', ids: ['o9'], layer: 'upper' },
      { do: 'shiftObjects', ids: ['o9'], shift: 'front' },
      { do: 'deleteObjects', ids: ['o1', 'o9'] },
      { do: 'setLocked', ids: ['o1', 'o9'], locked: true },
      { do: 'moveInClass', ids: ['o1', 'o9'], by: [1, 1] },
    ];
    for (const step of steps) expect(() => runSteps(context, [step]), step.do).toThrow(missing);
    // Nothing was changed on the way to finding out.
    expect(objects(context).map((each) => each.id)).toEqual(['o1', 'o2', 'o3']);
    expect(() => runSteps(context, [{ do: 'alignObjects', ids: ['o1', 'o2'], how: 'tidy' as 'left' }])).toThrow(
      'how must be one of: left, center, right, top, middle, bottom.',
    );
  });
});

/** What is showing once objects have been tapped. */
const shownAfterTaps = (lesson: Lesson, ids: readonly string[]) => afterTaps(lesson, ids).shown;

describe('what is showing while teaching, after buttons are tapped', () => {
  it('shows what a tapped button shows, and hides it again on a second tap', () => {
    const context = fresh();
    runSteps(context, REVEAL);
    const { lesson } = context.doc;
    const page = lesson.pages[0]!;

    expect([...hiddenOn(page, shownAfterTaps(lesson, []))]).toEqual(['o3']);
    expect([...hiddenOn(page, shownAfterTaps(lesson, ['o2']))]).toEqual([]);
    expect([...hiddenOn(page, shownAfterTaps(lesson, ['o2', 'o2']))]).toEqual(['o3']);
  });

  it('refuses a tap on what is not there, or would do nothing', () => {
    const context = fresh();
    runSteps(context, REVEAL);
    const { lesson } = context.doc;
    expect(() => shownAfterTaps(lesson, ['o9'])).toThrow(new CommandError('There is no object "o9" in this lesson.'));
    expect(() => shownAfterTaps(lesson, ['o1'])).toThrow(new CommandError('"o1" does nothing when it is tapped: it shows and hides nothing, goes to no page and opens no web link.'));

    // A button that is itself hidden cannot be tapped until something has shown it.
    runSteps(context, [{ do: 'setTapTarget', button: 'o3', target: 'o1' }]);
    expect(() => shownAfterTaps(lesson, ['o3'])).toThrow(new CommandError('"o3" is hidden at that point, so it cannot be tapped.'));
    expect([...hiddenOn(lesson.pages[0]!, shownAfterTaps(lesson, ['o2', 'o3']))]).toEqual(['o1']);
  });

  it('follows a tap that goes to a page, and back again, and says where the taps end', async () => {
    const { lesson } = await tapsLessonFile();
    expect(afterTaps(lesson, [])).toMatchObject({ page: null, opens: [] });
    expect(afterTaps(lesson, ['o4'])).toMatchObject({ page: 2, opens: [] });
    // To page 2 and back to where the teacher was, which is the menu.
    expect(afterTaps(lesson, ['o5', 'o12'])).toMatchObject({ page: 1 });
    // What a button showed stays shown across a jump.
    const there = afterTaps(lesson, ['o2', 'o6']);
    expect(there.page).toBe(2);
    expect([...hiddenOn(lesson.pages[0]!, there.shown)]).toEqual([]);
    // What holds both a list to show and hide and a jump shows and hides, and goes nowhere.
    expect(afterTaps(lesson, ['o11']).page).toBeNull();
  });

  it('refuses a tap that has nowhere to go', async () => {
    const { lesson } = await tapsLessonFile();
    const nowhere = (id: string): CommandError =>
      new CommandError(`A tap on "${id}" has nowhere to go at that point: there is no such page, or it is the page "${id}" is on, or no tap has gone to a page yet for it to go back from.`);
    expect(() => afterTaps(lesson, ['o10'])).toThrow(nowhere('o10'));
    expect(() => afterTaps(lesson, ['o12'])).toThrow(nowhere('o12'));
    expect(() => afterTaps(lesson, ['o9'])).toThrow(nowhere('o9'));
  });

  it('reports the address a tap would open, and fetches nothing', async () => {
    const { lesson } = await tapsLessonFile();
    const fetched = vi.spyOn(globalThis, 'fetch');
    expect(afterTaps(lesson, ['o7', 'o4', 'o8'])).toMatchObject({ page: 2, opens: ['https://example.com/', 'http://example.org/a/page?of=it#here'] });
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });

  it('refuses to make a button of ink, or to have an object show or hide itself, as the app offers neither', () => {
    const context = fresh();
    runSteps(context, [...REVEAL, { do: 'drawStroke', points: [[10, 10], [20, 20]] }]);
    const before = JSON.stringify(context.doc.lesson);
    const refusals: Array<[Step, string]> = [
      [{ do: 'setTapTarget', button: 'o4', target: 'o1' }, '"o4" is ink, which takes no tap, so it cannot be a button.'],
      [{ do: 'setTapTarget', button: 'o2', target: 'o2' }, '"o2" cannot show or hide itself.'],
    ];
    for (const [step, message] of refusals) expect(() => runSteps(context, [step]), message).toThrow(message);
    expect(JSON.stringify(context.doc.lesson)).toBe(before);
    // Ink can still be what a button shows.
    expect(runSteps(context, [{ do: 'setTapTarget', button: 'o2', target: 'o4' }])[0]!.did).toBe('Change Action');
  });
});

describe('a jump and a web link, from steps', () => {
  /** The question, the button and its answer, with a second and a third page. */
  const threePages = (): StepContext => {
    const context = fresh();
    runSteps(context, [...REVEAL, { do: 'addBlankPage' }, { do: 'addBlankPage' }, { do: 'drawStroke', points: [[10, 10], [40, 40]] }]);
    return context;
  };
  const object = (context: StepContext, id: string): LessonObject => context.doc.lesson.pages[0]!.objects.find((each) => each.id === id)!;

  it('makes a tap go to a place, or to a page chosen by its number and kept by its id', () => {
    const context = threePages();
    expect(runSteps(context, [{ do: 'setJump', id: 'o1', to: 'next' }, { do: 'setJump', id: 'o3', to: 'page', toPage: 3 }])).toEqual([
      { step: 'setJump', did: 'Change Action' },
      { step: 'setJump', did: 'Change Action' },
    ]);
    expect(object(context, 'o1').jump).toEqual({ to: 'next' });
    expect(object(context, 'o3').jump).toEqual({ to: 'page', page: 'p3' });
    for (const to of ['first', 'previous', 'last', 'back'] as const) {
      runSteps(context, [{ do: 'setJump', id: 'o1', to }]);
      expect(object(context, 'o1').jump).toEqual({ to });
    }
    expect(runSteps(context, [{ do: 'setJump', id: 'o1', to: 'back' }])).toEqual([{ step: 'setJump', did: null }]);
  });

  it('makes a tap open a web link, with https:// given to an address typed without it', () => {
    const context = threePages();
    expect(runSteps(context, [{ do: 'setLink', id: 'o1', address: 'phet.colorado.edu/en/simulations' }])).toEqual([{ step: 'setLink', did: 'Change Action' }]);
    expect(object(context, 'o1').link).toBe('https://phet.colorado.edu/en/simulations');
    runSteps(context, [{ do: 'setLink', id: 'o1', address: 'http://example.com/a' }]);
    expect(object(context, 'o1').link).toBe('http://example.com/a');
  });

  it('gives an object one action: a jump or a link takes the place of what a button showed, and is undone in one step', () => {
    const context = threePages();
    runSteps(context, [{ do: 'setJump', id: 'o2', to: 'last' }]);
    expect(object(context, 'o2')).not.toHaveProperty('onTap');
    runSteps(context, [{ do: 'setLink', id: 'o2', address: 'https://example.com/' }]);
    expect(object(context, 'o2')).not.toHaveProperty('jump');
    runSteps(context, [{ do: 'setTapTarget', button: 'o2', target: 'o3' }]);
    expect(object(context, 'o2')).not.toHaveProperty('link');
    runSteps(context, [{ do: 'undo' }, { do: 'undo' }, { do: 'undo' }]);
    expect(object(context, 'o2')).toMatchObject({ onTap: { toggle: ['o3'] } });
    expect(object(context, 'o2')).not.toHaveProperty('jump');
  });

  it('takes off whatever a tap did', () => {
    const context = threePages();
    expect(runSteps(context, [{ do: 'clearTapAction', id: 'o2' }, { do: 'clearTapAction', id: 'o2' }])).toEqual([
      { step: 'clearTapAction', did: 'Change Action' },
      { step: 'clearTapAction', did: null },
    ]);
    expect(object(context, 'o2')).not.toHaveProperty('onTap');
  });

  it('refuses what the app gives no way to do, and says why', () => {
    const context = threePages();
    const refused: Array<[Step, string]> = [
      [{ do: 'setJump', id: 'o4', to: 'next' }, '"o4" is ink, which takes no tap, so it cannot go to a page.'],
      [{ do: 'setLink', id: 'o4', address: 'https://example.com/' }, '"o4" is ink, which takes no tap, so it cannot open a web link.'],
      [{ do: 'setJump', id: 'o1', to: 'page' }, 'Say which page to go to, with "toPage".'],
      [{ do: 'setJump', id: 'o1', to: 'page', toPage: 9 }, 'There is no page 9. The lesson has 3.'],
      [{ do: 'setJump', id: 'o1', to: 'page', toPage: 1 }, '"o1" is on page 1, so a tap on it cannot go there.'],
      [{ do: 'setJump', id: 'o1', to: 'next', toPage: 2 }, '"toPage" is only for a jump to a chosen page: "to": "page".'],
      [{ do: 'setJump', id: 'o1', to: 'sideways' as 'next' }, 'A tap can go to: page, first, previous, next, last, back.'],
      [{ do: 'setJump', id: 'o9', to: 'next' }, 'There is no object "o9" on this page.'],
      [{ do: 'setLink', id: 'o1', address: 'javascript:alert(1)' }, '"javascript:alert(1)" cannot be a web link. Only a web address can be opened: one that starts with https:// or http://.'],
      [{ do: 'setLink', id: 'o1', address: 'data:text/html,hello' }, 'Only a web address can be opened'],
      [{ do: 'setLink', id: 'o1', address: 'file:///etc/passwd' }, 'Only a web address can be opened'],
      [{ do: 'setLink', id: 'o1', address: 'not an address' }, '"not an address" cannot be a web link. That is not a web address.'],
      [{ do: 'setLink', id: 'o1', address: '' }, 'Type a web address, such as example.com.'],
      [{ do: 'setLink', id: 'o1', address: 7 as unknown as string }, 'Say what address to open, with "address".'],
    ];
    const before = JSON.stringify(context.doc.lesson);
    for (const [step, why] of refused) expect(() => runSteps(context, [step]), JSON.stringify(step)).toThrow(why);
    expect(JSON.stringify(context.doc.lesson)).toBe(before);
  });

  it('says of each object where a tap goes or what it opens', () => {
    const context = threePages();
    runSteps(context, [{ do: 'setJump', id: 'o1', to: 'page', toPage: 3 }, { do: 'setLink', id: 'o3', address: 'https://example.com/' }, { do: 'addShape', box: { x: 300, y: 300, width: 50, height: 50 } }, { do: 'setJump', id: 'o5', to: 'back' }]);
    const said = (): Array<[string, unknown, unknown, unknown]> => describeLesson(context.doc.lesson, measureText).pages[0]!.objects.map((each) => [each.id, each.showsOrHides, each.goesTo, each.opens]);
    expect(said()).toEqual([
      ['o1', [], { to: 'page', page: 3 }, null],
      ['o2', ['o3'], null, null],
      ['o3', [], null, 'https://example.com/'],
      ['o4', [], null, null],
      ['o5', [], { to: 'back', page: null }, null],
    ]);
    // The chosen page is told by where it is now, and a page that is gone by no number at all.
    runSteps(context, [{ do: 'movePage', page: 3, to: 2 }]);
    expect(said()[0]).toEqual(['o1', [], { to: 'page', page: 2 }, null]);
    context.doc.execute(updateObject('p1', 'o1', { jump: { to: 'page', page: 'gone' } }, 'Made elsewhere'));
    expect(said()[0]).toEqual(['o1', [], { to: 'page', page: null }, null]);
  });

  it('pasted into another lesson, a copy loses its jump to a chosen page, and pasted into its own it keeps it', () => {
    const context = threePages();
    runSteps(context, [{ do: 'setJump', id: 'o1', to: 'page', toPage: 3 }, { do: 'copyObjects', ids: ['o1'] }, { do: 'pasteObjects', page: 2 }]);
    expect(context.doc.lesson.pages[1]!.objects[0]!.jump).toEqual({ to: 'page', page: 'p3' });

    // The same clipboard, with another lesson open: one with a page of the same id.
    const other: StepContext = { ...fresh(), clipboard: context.clipboard };
    runSteps(other, [{ do: 'addBlankPage' }, { do: 'addBlankPage' }, { do: 'pasteObjects' }]);
    expect(other.doc.lesson.pages[0]!.objects[0]).not.toHaveProperty('jump');
  });
});

describe('turning and flipping from steps', () => {
  const shapes = (): StepContext => {
    const context = fresh();
    runSteps(context, [
      { do: 'addShape', box: { x: 200, y: 300, width: 200, height: 100 } },
      { do: 'addShape', shape: 'line', box: { x: 100, y: 500, width: 200, height: 0 } },
      { do: 'drawStroke', points: [[100, 700], [200, 700], [100, 740], [200, 740]] },
      { do: 'addText', at: [100, 600], words: 'Ten digits' },
    ]);
    return context;
  };
  const objects = (context: StepContext) => Object.fromEntries(context.doc.lesson.pages[0]!.objects.map((object) => [object.id, object]));

  it('turns an object, sets its angle and flips it, as the app does', () => {
    const context = shapes();
    const results = runSteps(context, [
      { do: 'turnObject', id: 'o1', by: 90 },
      { do: 'setAngle', id: 'o1', angle: 45 },
      { do: 'setAngle', id: 'o2', angle: 90 },
      { do: 'turnObject', id: 'o3', by: 180 },
      { do: 'flipObject', id: 'o3', across: 'horizontal' },
      { do: 'flipObject', id: 'o2', across: 'vertical' },
      { do: 'setAngle', id: 'o4', angle: 270 },
      { do: 'setAngle', id: 'o4', angle: 270 },
    ]);
    expect(results.map((result) => result.did)).toEqual(['Turn', 'Turn', 'Turn', 'Turn', 'Flip', 'Flip', 'Turn', null]);
    const now = objects(context);
    expect(now.o1).toMatchObject({ rotation: 45, width: 200, height: 100 });
    expect(now.o2).toMatchObject({ x: 200, y: 600, width: 0, height: -200 });
    // Half a turn is saved as an angle. The flip mirrors the points and turns the angle the other way, which for half a turn is the same.
    expect((now.o3 as InkObject).points.map(([x, y]) => [x, y])).toEqual([[200, 700], [100, 700], [200, 740], [100, 740]]);
    expect(now.o3).toMatchObject({ rotation: 180 });
    expect(now.o4).toMatchObject({ rotation: 270 });
    expect(validateLesson(context.doc.lesson)).toMatchObject({ ok: true });
  });

  it('refuses what the app gives no way to do, and says why', () => {
    const context = shapes();
    runSteps(context, [{ do: 'setLocked', ids: ['o2'], locked: true }, { do: 'drawStroke', ink: 'class', points: [[10, 10], [20, 20]] }]);
    const refusals: Array<[Step, string]> = [
      [{ do: 'flipObject', id: 'o1', across: 'horizontal' }, '"o1" is a kind of object that is not flipped.'],
      [{ do: 'flipObject', id: 'o4', across: 'vertical' }, '"o4" is a kind of object that is not flipped.'],
      [{ do: 'flipObject', id: 'o3', across: 'sideways' as 'vertical' }, 'across must be one of: horizontal, vertical.'],
      [{ do: 'turnObject', id: 'o2', by: 30 }, '"o2" is locked, so it cannot be turned.'],
      [{ do: 'setAngle', id: 'o2', angle: 30 }, '"o2" is locked, so it cannot be turned.'],
      [{ do: 'flipObject', id: 'o2', across: 'horizontal' }, '"o2" is locked, so it cannot be flipped.'],
      [{ do: 'turnObject', id: 'k1', by: 30 }, '"k1" is class ink, which is only erased, cleared or kept.'],
      [{ do: 'turnObject', id: 'o9', by: 30 }, 'There is no object "o9" on this page.'],
      [{ do: 'turnObject', id: 'o1', by: Number.NaN }, 'by must be a number of degrees.'],
      [{ do: 'setAngle', id: 'o1', angle: '30' as unknown as number }, 'angle must be a number of degrees.'],
    ];
    const before = JSON.stringify(context.doc.lesson);
    for (const [step, message] of refusals) expect(() => runSteps(context, [step]), message).toThrow(message);
    expect(JSON.stringify(context.doc.lesson)).toBe(before);
  });

  it('lists how far each object is turned, and the rectangle it covers as turned', () => {
    const context = shapes();
    runSteps(context, [{ do: 'turnObject', id: 'o1', by: 90 }]);
    const [first, second] = describeLesson(context.doc.lesson, measureText).pages[0]!.objects;
    expect(first).toMatchObject({ id: 'o1', turned: 90, box: { left: 250, top: 250, width: 100, height: 200 } });
    // A line keeps no angle: it is where its ends are.
    expect(second).toMatchObject({ id: 'o2', turned: 0 });
  });
});

describe('saying what is in a lesson', () => {
  it('lists every page and object, with the box each covers', async () => {
    const { lesson } = await allObjectsLessonFile();
    const described = describeLesson(lesson, measureText);

    expect(described).toMatchObject({ title: 'All Objects', formatVersion: 2 });
    expect(described.pages.map((page) => [page.number, page.id, page.hasBackground, page.classInkStrokes, page.objects.length])).toEqual([
      [1, 'p1', true, 2, 15],
      [2, 'p2', false, 0, 6],
    ]);
    const first = Object.fromEntries(described.pages[0]!.objects.map((object) => [object.id, object]));
    expect(first.o5).toEqual({
      id: 'o5',
      type: 'shape',
      name: 'Reveal',
      layer: 'middle',
      startsHidden: false,
      locked: false,
      movedInClass: [0, 0],
      group: null,
      showsOrHides: ['o6'],
      goesTo: null,
      opens: null,
      turned: 0,
      mirrored: [],
      cropped: null,
      marksOnWords: [],
      wordLinks: [],
      wordColors: [],
      box: { left: 100, top: 320, width: 110, height: 34 },
    });
    expect(first.o6).toMatchObject({ name: 'The answer is 42 joules', startsHidden: true });
    lesson.pages[0]!.objects[0]!.locked = true;
    lesson.pages[0]!.objects[0]!.movedInClass = [12.5, -4];
    expect(describeLesson(lesson, measureText).pages[0]!.objects[0]).toMatchObject({ id: 'o1', locked: true, movedInClass: [12.5, -4] });
    expect(first.o10).toMatchObject({ type: 'ink', name: 'Ink', layer: 'upper', box: { left: 98, top: 624, width: 404, height: 32 } });
    expect(first.k1).toMatchObject({ type: 'ink', layer: 'class', box: { left: 357, top: 297, width: 146, height: 36 } });
    expect(first.o19).toMatchObject({ type: 'shape', layer: 'class', box: { left: 450, top: 650, width: 80, height: 60 } });
  });
});

describe('a picture, from steps', () => {
  /** A blank page with a picture on it, 200 points by 150, with its corner at 40, 60. */
  const withAPicture = (): StepContext => {
    const context = fresh();
    const picture: LessonObject = { id: 'o1', type: 'image', layer: 'middle', z: 0, x: 40, y: 60, width: 200, height: 150, asset: 'assets/0a1b2c.png' };
    context.doc.execute(addObject('p1', picture));
    return context;
  };
  const pictureOn = (context: StepContext): LessonObject => context.doc.lesson.pages[0]!.objects[0]!;

  it('is resized by a corner in proportion, as a drag with no key held resizes it, unless the step says otherwise', () => {
    const context = withAPicture();
    runSteps(context, [{ do: 'resizeObject', id: 'o1', handle: 'bottom-right', to: [340, 300] }]);
    expect(pictureOn(context)).toMatchObject({ width: 320, height: 240 });
    runSteps(context, [{ do: 'resizeObject', id: 'o1', handle: 'bottom-right', to: [140, 300], keepProportions: false }]);
    expect(pictureOn(context)).toMatchObject({ width: 100, height: 240 });
  });

  it('has no handle on its sides, and the step says which it has', () => {
    const context = withAPicture();
    expect(() => runSteps(context, [{ do: 'resizeObject', id: 'o1', handle: 'right', to: [300, 100] }])).toThrow(
      'Step 1 (resizeObject) could not be done. "o1" has no right handle. It has: top-left, top-right, bottom-right, bottom-left.',
    );
  });

  it('takes its height with it when only its width is set', () => {
    const context = withAPicture();
    runSteps(context, [{ do: 'setFrameField', id: 'o1', field: 'width', value: 100 }]);
    expect(pictureOn(context)).toMatchObject({ width: 100, height: 75 });
  });

  it('is flipped by the step that flips a line, which saves that it is mirrored, and the lesson is described as saying so', () => {
    const context = withAPicture();
    const before = JSON.stringify(context.doc.lesson);
    const results = runSteps(context, [
      { do: 'flipObject', id: 'o1', across: 'horizontal' },
      { do: 'setAngle', id: 'o1', angle: 90 },
      { do: 'flipObject', id: 'o1', across: 'vertical' },
    ]);
    expect(results.map((result) => result.did)).toEqual(['Flip', 'Turn', 'Flip']);
    expect(pictureOn(context)).toMatchObject({ flipHorizontal: true, flipVertical: true, rotation: 270 });
    expect(describeLesson(context.doc.lesson, measureText).pages[0]!.objects[0]).toMatchObject({ turned: 270, mirrored: ['horizontal', 'vertical'] });
    expect(validateLesson(context.doc.lesson)).toMatchObject({ ok: true });

    // Flipped back each way and turned back, nothing of it is left in the file.
    runSteps(context, [
      { do: 'flipObject', id: 'o1', across: 'vertical' },
      { do: 'setAngle', id: 'o1', angle: 0 },
      { do: 'flipObject', id: 'o1', across: 'horizontal' },
    ]);
    expect(JSON.stringify(context.doc.lesson)).toBe(before);
    expect(describeLesson(context.doc.lesson, measureText).pages[0]!.objects[0]).toMatchObject({ turned: 0, mirrored: [] });
  });

  it('that is cropped is described as saying which part of it shows, with the box of that part, and carries its crop through every step', () => {
    const context = withAPicture();
    const described = () => describeLesson(context.doc.lesson, measureText).pages[0]!.objects[0]!;
    expect(described().cropped).toBeNull();
    // There is no step that crops, so the lesson is given one that is cropped already.
    const crop = { x: 0.25, y: 0, width: 0.5, height: 1 };
    context.doc.execute(updateObject(context.doc.lesson.pages[0]!.id, 'o1', { crop }));
    const { x, y, width, height } = pictureOn(context) as ImageObject;
    expect(described()).toMatchObject({ cropped: crop, box: { left: x, top: y, width, height } });
    runSteps(context, [{ do: 'flipObject', id: 'o1', across: 'horizontal' }, { do: 'setAngle', id: 'o1', angle: 90 }, { do: 'duplicateObjects', ids: ['o1'] }]);
    expect(describeLesson(context.doc.lesson, measureText).pages[0]!.objects.map((object) => object.cropped)).toEqual([crop, crop]);
  });

  it('is not flipped while it is locked, unless the step says locks are ignored', () => {
    const context = withAPicture();
    runSteps(context, [{ do: 'setLocked', ids: ['o1'], locked: true }]);
    expect(() => runSteps(context, [{ do: 'flipObject', id: 'o1', across: 'horizontal' }])).toThrow('"o1" is locked, so it cannot be flipped.');
    runSteps(context, [{ do: 'flipObject', id: 'o1', across: 'horizontal', locks: 'ignored' }]);
    expect(pictureOn(context)).toMatchObject({ flipHorizontal: true, locked: true });
  });

  it('is added by the name of its file, which whoever runs the steps has put in the lesson', () => {
    const context: StepContext = { ...fresh(), pictures: new Map([['cells.png', { asset: 'assets/0a1b2c.png', width: 1080, height: 720 }]]) };
    const results = runSteps(context, [
      { do: 'addPicture', file: 'cells.png' },
      { do: 'addPicture', file: 'cells.png', at: [100, 700] },
      { do: 'undo' },
    ]);
    expect(results).toEqual([
      { step: 'addPicture', did: 'Add Picture', id: 'o1' },
      { step: 'addPicture', did: 'Add Picture', id: 'o2' },
      { step: 'undo', did: 'Undo Add Picture' },
    ]);
    expect(context.doc.lesson.pages[0]!.objects).toEqual([
      { id: 'o1', type: 'image', layer: 'middle', z: 0, x: 36, y: 216, width: 540, height: 360, asset: 'assets/0a1b2c.png' },
    ]);
    context.doc.redo();
    // Its middle where it was put, and then all of it brought onto the page.
    expect(pictureOn(context) && context.doc.lesson.pages[0]!.objects[1]).toMatchObject({ x: 0, y: 432, width: 540, height: 360 });
  });

  it('is refused if no file of that name was given', () => {
    expect(() => runSteps(fresh(), [{ do: 'addPicture', file: 'cells.png' }])).toThrow(
      'Step 1 (addPicture) could not be done. No picture file "cells.png" was given with the steps.',
    );
  });

  it('is copied in one lesson and pasted into another with its file, by the tool’s own clipboard', () => {
    const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const first = withAPicture();
    first.doc.assets.set('assets/0a1b2c.png', png);
    runSteps(first, [{ do: 'copyObjects', ids: ['o1'] }]);

    // Another lesson, and the same clipboard, as when the tool opens a second lesson on the same page.
    const second: StepContext = { ...fresh(), clipboard: first.clipboard };
    const results = runSteps(second, [{ do: 'pasteObjects' }]);
    expect(results).toEqual([{ step: 'pasteObjects', did: 'Paste', ids: ['o1'] }]);
    expect(second.doc.lesson.pages[0]!.objects).toEqual([pictureOn(first)]);
    expect([...second.doc.assets]).toEqual([['assets/0a1b2c.png', png]]);
  });
});

describe('a polygon, from steps', () => {
  const polygons = (context: StepContext): PolygonObject[] => context.doc.lesson.pages[0]!.objects as PolygonObject[];

  it('is drawn through the corners a step gives, in the look a new shape has unless the step says otherwise', () => {
    const context = fresh();
    const results = runSteps(context, [
      { do: 'addPolygon', points: [[100, 100], [200, 100], [150, 180]] },
      { do: 'addPolygon', points: [[300, 100], [400, 100], [400, 200], [350, 150], [300, 200]], style: { fill: null, strokeWidth: 4 } },
    ]);
    expect(results).toEqual([
      { step: 'addPolygon', did: 'Add Polygon', id: 'o1' },
      { step: 'addPolygon', did: 'Add Polygon', id: 'o2' },
    ]);
    expect(polygons(context)).toEqual([
      { id: 'o1', type: 'polygon', layer: 'middle', z: 0, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5, points: [[100, 100], [200, 100], [150, 180]] },
      { id: 'o2', type: 'polygon', layer: 'middle', z: 1, fill: null, stroke: '#0b6e8f', strokeWidth: 4, points: [[300, 100], [400, 100], [400, 200], [350, 150], [300, 200]] },
    ]);
  });

  it('is drawn with a number of equal sides, fitted to a box, as a drag of the Shape tool draws one', () => {
    const context = fresh();
    runSteps(context, [{ do: 'addPolygon', sides: 6, box: { x: 100, y: 200, width: 200, height: 100 } }]);
    expect(polygons(context)[0]!.points).toEqual([[150, 200], [250, 200], [300, 250], [250, 300], [150, 300], [100, 250]]);
  });

  it('goes on the class layer when it is drawn in class', () => {
    const context = fresh();
    runSteps(context, [{ do: 'addPolygon', sides: 3, box: { x: 100, y: 200, width: 200, height: 100 }, inClass: true }]);
    expect(polygons(context)[0]).toMatchObject({ layer: 'class', points: [[200, 200], [300, 300], [100, 300]] });
  });

  it('with a number of sides is drawn as a drag from one corner of the box to the other draws it: in the part of the box where there is room to draw', () => {
    const context = fresh();
    runSteps(context, [
      { do: 'addPolygon', sides: 3, box: { x: 560, y: 100, width: 100, height: 100 } },
      // A box given from its far corner is the same drag the other way.
      { do: 'addPolygon', sides: 3, box: { x: 300, y: 170, width: -200, height: -120 } },
      { do: 'addPolygon', sides: 3, box: { x: 560, y: 100, width: 100, height: 100 }, inClass: true },
      { do: 'addPolygon', sides: 3, box: { x: 1200, y: 100, width: 100, height: 100 } },
    ]);
    // While preparing, a polygon can be drawn out past the edge of the page, which is 612 across.
    expect(polygons(context)[0]!.points).toEqual([[610, 100], [660, 200], [560, 200]]);
    expect(polygons(context)[1]!.points).toEqual([[200, 50], [300, 170], [100, 170]]);
    // While teaching it is fitted to what is left of the box on the page, not squashed corner by corner against the edge.
    expect(polygons(context)[2]!.points).toEqual([[586, 100], [612, 200], [560, 200]]);
    // And while preparing to what is left of it no more than a page's width clear of the page, which is 1224 across.
    expect(polygons(context)[3]!.points).toEqual([[1212, 100], [1224, 200], [1200, 200]]);
  });

  it('with a number of sides is refused in a box a drag would draw nothing in: one with no width or no height, or too small to be meant', () => {
    const attempt = (box: object) => () => runSteps(fresh(), [{ do: 'addPolygon', sides: 6, box } as Step]);
    const refusal = 'Step 1 (addPolygon) could not be done. A drag draws no polygon in that box: it has no width or no height where there is room to draw, or is under 3 points both ways.';
    expect(attempt({ x: 100, y: 100, width: 0, height: 100 })).toThrow(refusal);
    expect(attempt({ x: 100, y: 100, width: 100, height: 0 })).toThrow(refusal);
    expect(attempt({ x: 100, y: 100, width: 2, height: 2 })).toThrow(refusal);
    // Wholly out of reach of the page, nothing of it is left. Nor is there of one drawn in class that is wholly off the page.
    expect(attempt({ x: 1300, y: 100, width: 100, height: 100 })).toThrow(refusal);
    expect(() => runSteps(fresh(), [{ do: 'addPolygon', sides: 6, box: { x: 700, y: 100, width: 100, height: 100 }, inClass: true }])).toThrow(refusal);
  });

  it('has its corners kept where one can be drawn, and tidied as the app tidies them', () => {
    const context = fresh();
    runSteps(context, [
      { do: 'addPolygon', points: [[100.004, 100], [100, 100], [5000, 100], [150, 180]] },
      { do: 'addPolygon', points: [[100.004, 100], [100, 100], [5000, 100], [150, 180]], inClass: true },
    ]);
    // No more than a page's width clear of the page while preparing, and on the page while teaching.
    expect(polygons(context)[0]!.points).toEqual([[100, 100], [1224, 100], [150, 180]]);
    expect(polygons(context)[1]!.points).toEqual([[100, 100], [612, 100], [150, 180]]);
  });

  it('has nothing to do, and uses up no id, for fewer than three corners, as in the app', () => {
    const context = fresh();
    const results = runSteps(context, [
      { do: 'addPolygon', points: [[100, 100], [200, 100]] },
      { do: 'addPolygon', points: [[100, 100], [200, 100], [150, 180]] },
    ]);
    expect(results).toEqual([
      { step: 'addPolygon', did: null },
      { step: 'addPolygon', did: 'Add Polygon', id: 'o1' },
    ]);
  });

  it('is refused with a number of sides the app does not offer, a look it does not have, or neither corners nor sides', () => {
    const attempt = (step: object) => () => runSteps(fresh(), [step as Step]);
    expect(attempt({ do: 'addPolygon', sides: 2, box: { x: 0, y: 0, width: 50, height: 50 } })).toThrow(
      'Step 1 (addPolygon) could not be done. A polygon is drawn with a whole number of sides from 3 to 12.',
    );
    expect(attempt({ do: 'addPolygon', sides: 4.5, box: { x: 0, y: 0, width: 50, height: 50 } })).toThrow('from 3 to 12');
    expect(attempt({ do: 'addPolygon', sides: 5 })).toThrow('Step 1 (addPolygon) could not be done. A polygon with a number of sides needs the box it is fitted to, as "box".');
    expect(attempt({ do: 'addPolygon' })).toThrow('Step 1 (addPolygon) could not be done. Give a polygon its corners, as "points", or a number of "sides" and a "box".');
    expect(attempt({ do: 'addPolygon', points: 'three' })).toThrow('"points"');
    expect(attempt({ do: 'addPolygon', points: [[1, 2], [3, 'four'], [5, 6]] })).toThrow('Step 1 (addPolygon) could not be done. Each of a polygon\'s corners is [x, y], in points.');
    expect(attempt({ do: 'addPolygon', points: [[0, 0], [50, 0], [50, 50]], style: { shape: 'rect' } })).toThrow('style has no "shape". It has: fill, stroke, strokeWidth.');
  });

  it('is restyled, sized, turned and flipped by the steps that do those to a shape', () => {
    const context = fresh();
    const results = runSteps(context, [
      { do: 'addPolygon', points: [[40, 60], [240, 210], [40, 210]] },
      { do: 'restyleShapes', ids: ['o1'], style: { fill: '#fdf0c4' } },
      { do: 'setFrameField', id: 'o1', field: 'width', value: 100 },
      { do: 'resizeObject', id: 'o1', handle: 'bottom-right', to: [240, 360] },
      { do: 'flipObject', id: 'o1', across: 'horizontal' },
      { do: 'turnObject', id: 'o1', by: 45 },
      { do: 'setAngle', id: 'o1', angle: 90 },
    ]);
    expect(results.map((result) => result.did)).toEqual(['Add Polygon', 'Change Shape', 'Resize', 'Resize', 'Flip', 'Turn', 'Turn']);
    expect(polygons(context)[0]).toMatchObject({ fill: '#fdf0c4', points: [[240, 60], [40, 360], [240, 360]], rotation: 90 });
  });
});

describe('the library, from steps', () => {
  /** The lesson with a button and its answer, and a library folder: the lesson files in it, by name. */
  const withLibrary = (files = new Map<string, Uint8Array>()): StepContext => {
    const context: StepContext = { ...fresh(), library: files };
    runSteps(context, REVEAL);
    return context;
  };
  /** The one page of an item in the folder. */
  const itemIn = (context: StepContext, fileName: string) => {
    const read = readLibraryItem(context.library!.get(fileName)!);
    if (!read.ok) throw new Error(read.why);
    return read.item.lesson.pages[0]!;
  };

  it('saves objects as an item: a lesson file of one page in the folder, which changes nothing in the lesson', () => {
    const context = withLibrary();
    const before = structuredClone(context.doc.lesson);
    const results = runSteps(context, [{ do: 'saveToLibrary', ids: ['o3', 'o2'], name: 'Reveal: a button' }]);

    expect(results).toEqual([{ step: 'saveToLibrary', did: 'Save to Library', file: 'Reveal- a button.op' }]);
    expect(context.doc.lesson).toEqual(before);
    expect([...context.library!.keys()]).toEqual(['Reveal- a button.op']);
    // The button was at 60, 120 and is 120 by 40. Its answer, 306 across as a new text box is, was at 220, 128.
    const page = itemIn(context, 'Reveal- a button.op');
    expect(page.size).toEqual([467, 41]);
    expect(page.objects).toMatchObject([
      { id: 'o1', x: 0, y: 0, label: 'Reveal', onTap: { toggle: ['o2'] } },
      { id: 'o2', x: 160, y: 8, text: 'The joule', hidden: true },
    ]);
  });

  it('places an item where a paste lands, or with its corner at a point, as new objects, in another lesson', () => {
    const first = withLibrary();
    runSteps(first, [{ do: 'saveToLibrary', ids: ['o2', 'o3'], name: 'Reveal' }]);

    // Another lesson, and the same folder. An item is found by its name whatever its capitals.
    const second: StepContext = { ...fresh(), library: first.library };
    const results = runSteps(second, [
      { do: 'placeFromLibrary', name: 'reveal' },
      { do: 'placeFromLibrary', name: 'Reveal' },
      { do: 'placeFromLibrary', name: 'Reveal', at: [100, 200] },
      { do: 'undo' },
    ]);
    expect(results).toEqual([
      { step: 'placeFromLibrary', did: 'Paste', ids: ['o1', 'o2'] },
      { step: 'placeFromLibrary', did: 'Paste', ids: ['o3', 'o4'] },
      { step: 'placeFromLibrary', did: 'Paste', ids: ['o5', 'o6'] },
      { step: 'undo', did: 'Undo Paste' },
    ]);
    expect(second.doc.lesson.pages[0]!.objects).toMatchObject([
      { id: 'o1', x: 0, y: 0, onTap: { toggle: ['o2'] } },
      { id: 'o2', x: 160, y: 8, hidden: true },
      { id: 'o3', x: 10, y: 10, onTap: { toggle: ['o4'] } },
      { id: 'o4', x: 170, y: 18 },
    ]);
    second.doc.redo();
    expect(second.doc.lesson.pages[0]!.objects.slice(4)).toMatchObject([
      { id: 'o5', x: 100, y: 200, onTap: { toggle: ['o6'] } },
      { id: 'o6', x: 260, y: 208 },
    ]);
    expect(validateLesson(second.doc.lesson)).toMatchObject({ ok: true });
  });

  it('carries a picture from one lesson to another with its file', () => {
    const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const first: StepContext = { ...fresh(), library: new Map() };
    first.doc.execute(addObject('p1', { id: 'o1', type: 'image', layer: 'middle', z: 0, x: 40, y: 60, width: 200, height: 150, asset: 'assets/0a1b2c.png' }));
    first.doc.assets.set('assets/0a1b2c.png', png);
    runSteps(first, [{ do: 'saveToLibrary', ids: ['o1'], name: 'Cells' }]);

    const second: StepContext = { ...fresh(), library: first.library };
    runSteps(second, [{ do: 'placeFromLibrary', name: 'Cells', at: [300, 400] }]);
    expect(second.doc.lesson.pages[0]!.objects).toMatchObject([{ id: 'o1', type: 'image', x: 300, y: 400, asset: 'assets/0a1b2c.png' }]);
    expect([...second.doc.assets]).toEqual([['assets/0a1b2c.png', png]]);
  });

  it('never writes over an item of the same name, whatever its capitals, unless told to replace it', () => {
    const context = withLibrary();
    runSteps(context, [{ do: 'saveToLibrary', ids: ['o2'], name: 'Thing' }]);
    const first = context.library!.get('Thing.op');

    expect(() => runSteps(context, [{ do: 'saveToLibrary', ids: ['o1'], name: 'thing' }])).toThrow(
      'Step 1 (saveToLibrary) could not be done. There is already an item called "Thing" in the library. To write over it, give the step "replace": true.',
    );
    expect(context.library!.get('Thing.op')).toBe(first);

    // Replaced, it keeps the file it had.
    expect(runSteps(context, [{ do: 'saveToLibrary', ids: ['o1'], name: 'thing', replace: true }])).toEqual([
      { step: 'saveToLibrary', did: 'Save to Library', file: 'Thing.op' },
    ]);
    expect([...context.library!.keys()]).toEqual(['Thing.op']);
    expect(itemIn(context, 'Thing.op').objects).toMatchObject([{ type: 'text', text: 'What is energy measured in?' }]);
  });

  it('refuses what cannot be done, and says why', () => {
    const context = withLibrary(new Map([['Broken.op', strToU8('not a zip')], ['Empty.op', writeLessonFile(blankLesson())]]));
    runSteps(context, [{ do: 'drawStroke', ink: 'class', points: [[10, 10], [20, 20]] }]);
    const refusals: Array<[object, string]> = [
      [{ do: 'saveToLibrary', ids: ['o2'], name: '  ' }, 'An item needs a name, as "name".'],
      [{ do: 'saveToLibrary', ids: ['o2'] }, 'An item needs a name, as "name".'],
      [{ do: 'saveToLibrary', ids: ['o9'], name: 'Nine' }, 'There is no object "o9" on this page.'],
      [{ do: 'saveToLibrary', ids: ['k1'], name: 'Ink' }, '"k1" is class ink, which is only erased, cleared or kept.'],
      [{ do: 'placeFromLibrary', name: 'Arrow' }, 'There is no item called "Arrow" in the library.'],
      [{ do: 'placeFromLibrary' }, 'Say which item, with "name".'],
      [{ do: 'placeFromLibrary', name: 'Broken' }, '"Broken" is in the library and is not an item. This file is not an OpenPresent lesson (it is not a zip archive).'],
      [{ do: 'placeFromLibrary', name: 'Empty' }, '"Empty" is in the library and is not an item. There is nothing on its page to place.'],
      [{ do: 'placeFromLibrary', name: 'Broken', at: [10] }, 'Where an item goes, "at", is [x, y] in points.'],
    ];
    for (const [step, why] of refusals) {
      expect(() => runSteps(context, [step as Step]), JSON.stringify(step)).toThrow(`Step 1 (${(step as Step).do}) could not be done. ${why}`);
    }
    expect([...context.library!.keys()]).toEqual(['Broken.op', 'Empty.op']);
  });

  it('refuses both when no library folder was given with the steps', () => {
    const context = fresh();
    runSteps(context, REVEAL);
    for (const step of [{ do: 'saveToLibrary', ids: ['o2'], name: 'Reveal' }, { do: 'placeFromLibrary', name: 'Reveal' }] as Step[]) {
      expect(() => runSteps(context, [step])).toThrow(`Step 1 (${step.do}) could not be done. No library folder was given with the steps.`);
    }
  });
});
