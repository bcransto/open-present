import { describe, expect, it } from 'vitest';
import { validateLesson } from '../../../src/format';
import type { ShapeObject, TextObject } from '../../../src/format';
import { describeLesson, runSteps } from '../../../src/headless/steps';
import type { Step, StepContext } from '../../../src/headless/steps';
import { CommandError, LessonDocument, blankLesson } from '../../../src/model';
import type { TextMeasurer } from '../../../src/model';
import { allObjectsLessonFile } from '../../helpers/all-objects';

/** Stands in for the screen: every letter is half its font size wide, and a line is 1.25 times it tall. */
const measureText: TextMeasurer = (text) => ({
  width: text.autoWidth ? text.text.length * (text.fontSize / 2) : text.width,
  height: text.fontSize * 1.25,
});

const fresh = (): StepContext => ({ doc: new LessonDocument(blankLesson()), measureText });

/** A question, a button, and an answer that starts hidden and that the button shows. */
const REVEAL: Step[] = [
  { do: 'addText', at: [60, 50], words: 'What is energy measured in?' },
  { do: 'addShape', box: { x: 60, y: 120, width: 120, height: 40 } },
  { do: 'labelShapes', ids: ['o2'], label: 'Reveal' },
  { do: 'addText', at: [220, 128], words: 'The joule', style: { bold: true } },
  { do: 'setStartsHidden', id: 'o3', hidden: true },
  { do: 'setTapTarget', button: 'o2', target: 'o3' },
];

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
    expect(question).toMatchObject({ x: 60, y: 50, fontSize: 18, bold: false, autoWidth: true, width: 27 * 9 });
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

describe('saying what is in a lesson', () => {
  it('lists every page and object, with the box each covers', async () => {
    const { lesson } = await allObjectsLessonFile();
    const described = describeLesson(lesson, measureText);

    expect(described).toMatchObject({ title: 'All Objects', formatVersion: 1 });
    expect(described.pages.map((page) => [page.number, page.id, page.hasBackground, page.classInkStrokes, page.objects.length])).toEqual([
      [1, 'p1', true, 2, 12],
      [2, 'p2', false, 0, 6],
    ]);
    const first = Object.fromEntries(described.pages[0]!.objects.map((object) => [object.id, object]));
    expect(first.o5).toEqual({
      id: 'o5',
      type: 'shape',
      name: 'Reveal',
      layer: 'middle',
      startsHidden: false,
      showsOrHides: ['o6'],
      box: { left: 100, top: 320, width: 110, height: 34 },
    });
    expect(first.o6).toMatchObject({ name: 'The answer is 42 joules', startsHidden: true });
    expect(first.o10).toMatchObject({ type: 'ink', name: 'Ink', layer: 'upper', box: { left: 98, top: 624, width: 404, height: 32 } });
  });
});
