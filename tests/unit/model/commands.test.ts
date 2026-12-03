import { describe, expect, it } from 'vitest';
import { validateLesson } from '../../../src/format';
import type { ClassInkStroke, Lesson, Page, ShapeObject, TextObject } from '../../../src/format';
import {
  CommandError,
  addClassInk,
  addObject,
  addPage,
  batch,
  clearClassInk,
  removeClassInk,
  removeObjects,
  removePage,
  reorderPage,
  resizePage,
  setTitle,
  updateObject,
} from '../../../src/model';
import type { Command } from '../../../src/model';
import { sampleLesson } from '../../helpers/sample';

/** Makes everything inside a value impossible to alter, so that any attempt to throws. */
function deepFreeze(value: unknown): void {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const inner of Object.values(value)) deepFreeze(inner);
}

/**
 * Runs a command through do, undo and redo. After `do` the lesson must still
 * be valid, after `undo` it must be exactly what it was, and after redo it
 * must be what `do` first made it.
 */
function roundTrip(lesson: Lesson, command: Command): Lesson {
  // A command puts changed copies in place of what it changes. If it altered
  // a page, an object or a stroke that was already there, this would throw.
  deepFreeze(lesson.pages);
  const before = structuredClone(lesson);

  command.do(lesson);
  expect(validateLesson(lesson)).toMatchObject({ ok: true });
  const after = structuredClone(lesson);
  expect(after).not.toEqual(before);

  command.undo(lesson);
  expect(lesson).toStrictEqual(before);

  command.do(lesson);
  expect(lesson).toStrictEqual(after);
  return after;
}

/** Checks a command throws a CommandError and changes nothing. */
function expectRefused(lesson: Lesson, command: Command): void {
  const before = structuredClone(lesson);
  expect(() => command.do(lesson)).toThrow(CommandError);
  expect(lesson).toStrictEqual(before);
}

function blankPage(id: string): Page {
  return { id, size: [792, 612], background: null, objects: [], classInk: [] };
}

function textBox(id: string): TextObject {
  return {
    id,
    type: 'text',
    layer: 'middle',
    z: 5,
    x: 10,
    y: 20,
    width: 200,
    text: 'Potential energy',
    fontSize: 14,
    bold: false,
    italic: false,
    align: 'left',
    color: '#000000',
  };
}

function stroke(id: string): ClassInkStroke {
  return { id, color: '#1c2530', width: 3, points: [[1, 2, 0.5]] };
}

function twoPageLesson(): Lesson {
  const lesson = sampleLesson();
  lesson.pages.push(blankPage('p2'));
  return lesson;
}

function threePageLesson(): Lesson {
  const lesson = twoPageLesson();
  lesson.pages.push(blankPage('p3'));
  return lesson;
}

describe('setTitle', () => {
  it('renames the lesson', () => {
    const after = roundTrip(sampleLesson(), setTitle('Heat'));
    expect(after.title).toBe('Heat');
  });
});

describe('addPage', () => {
  it('adds a page at the end by default', () => {
    const after = roundTrip(sampleLesson(), addPage(blankPage('p2')));
    expect(after.pages.map((page) => page.id)).toEqual(['p1', 'p2']);
  });

  it('adds a page at a given position', () => {
    const after = roundTrip(sampleLesson(), addPage(blankPage('p2'), 0));
    expect(after.pages.map((page) => page.id)).toEqual(['p2', 'p1']);
  });

  it('refuses a page that breaks the format', () => {
    const page = blankPage('p2');
    page.size = [0, 0];
    expectRefused(sampleLesson(), addPage(page));
  });

  it('refuses a page whose id, or the id of anything on it, is taken', () => {
    expectRefused(sampleLesson(), addPage(blankPage('p1')));
    const page = blankPage('p2');
    page.objects.push(textBox('o1'));
    expectRefused(sampleLesson(), addPage(page));
  });

  it('refuses a position outside the lesson', () => {
    expectRefused(sampleLesson(), addPage(blankPage('p2'), 5));
    expectRefused(sampleLesson(), addPage(blankPage('p2'), -1));
  });
});

describe('reorderPage', () => {
  const order = (lesson: Lesson): string[] => lesson.pages.map((page) => page.id);

  it('moves a page to a place among the others, and puts it back where it was', () => {
    expect(order(roundTrip(threePageLesson(), reorderPage('p1', 2)))).toEqual(['p2', 'p3', 'p1']);
    expect(order(roundTrip(threePageLesson(), reorderPage('p3', 0)))).toEqual(['p3', 'p1', 'p2']);
    expect(order(roundTrip(threePageLesson(), reorderPage('p2', 0)))).toEqual(['p2', 'p1', 'p3']);
  });

  it('leaves every page the very page it was', () => {
    const lesson = threePageLesson();
    const [first, second, third] = lesson.pages;
    reorderPage('p1', 1).do(lesson);
    expect(lesson.pages[0]).toBe(second);
    expect(lesson.pages[1]).toBe(first);
    expect(lesson.pages[2]).toBe(third);
  });

  it('refuses a place that is not there, and a page that is not there', () => {
    expectRefused(threePageLesson(), reorderPage('p1', 3));
    expectRefused(threePageLesson(), reorderPage('p1', -1));
    expectRefused(threePageLesson(), reorderPage('p1', 1.5));
    expectRefused(threePageLesson(), reorderPage('p9', 0));
  });
});

describe('resizePage', () => {
  it('gives a blank page a size, and puts back the one it had', () => {
    const after = roundTrip(twoPageLesson(), resizePage('p2', [960, 540]));
    expect(after.pages[1]!.size).toEqual([960, 540]);
    expect(after.pages[0]!.size).toEqual([612, 792]);
  });

  it('refuses a page from a PDF, which keeps the size of the PDF page', () => {
    const lesson = twoPageLesson();
    expectRefused(lesson, resizePage('p1', [960, 540]));
    expect(() => resizePage('p1', [960, 540]).do(lesson)).toThrow('A page from a PDF keeps the size of the PDF page.');
  });

  it('refuses a page too small to work on or too big to draw', () => {
    const lesson = twoPageLesson();
    expectRefused(lesson, resizePage('p2', [71, 540]));
    expectRefused(lesson, resizePage('p2', [960, 3601]));
    expectRefused(lesson, resizePage('p2', [960, Number.NaN]));
    expect(() => resizePage('p2', [0, 540]).do(lesson)).toThrow('A page can be from 72 to 3600 points each way.');
    roundTrip(twoPageLesson(), resizePage('p2', [72, 3600]));
  });

  it('refuses a page that is not there', () => {
    expectRefused(twoPageLesson(), resizePage('p9', [960, 540]));
  });
});

describe('removePage', () => {
  it('removes a page and puts it back where it was', () => {
    const after = roundTrip(twoPageLesson(), removePage('p1'));
    expect(after.pages.map((page) => page.id)).toEqual(['p2']);
  });

  it('unhooks buttons on other pages that pointed at its objects', () => {
    const lesson = twoPageLesson();
    const button: ShapeObject = {
      id: 'o7',
      type: 'shape',
      shape: 'ellipse',
      layer: 'middle',
      z: 0,
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      fill: null,
      stroke: '#000000',
      strokeWidth: 1,
      onTap: { toggle: ['o1', 'o7'] },
    };
    lesson.pages[1]!.objects.push(button);

    const after = roundTrip(lesson, removePage('p1'));

    expect(after.pages[0]!.objects[0]!.onTap).toEqual({ toggle: ['o7'] });
  });

  it('refuses to remove the last page', () => {
    expectRefused(sampleLesson(), removePage('p1'));
  });

  it('refuses a page that is not there', () => {
    expectRefused(twoPageLesson(), removePage('p9'));
  });
});

describe('addObject', () => {
  it('adds an object to the page', () => {
    const after = roundTrip(sampleLesson(), addObject('p1', textBox('o4')));
    expect(after.pages[0]!.objects.map((object) => object.id)).toEqual(['o1', 'o2', 'o3', 'o4']);
  });

  it('refuses an object that breaks the format', () => {
    const box = textBox('o4');
    box.fontSize = 0;
    expectRefused(sampleLesson(), addObject('p1', box));
  });

  it('takes its label from the caller, like removeObjects', () => {
    expect(addObject('p1', textBox('o4')).label).toBe('Add Object');
    expect(addObject('p1', textBox('o4'), 'Add Text').label).toBe('Add Text');
    expect(removeObjects('p1', ['o1']).label).toBe('Delete Object');
    expect(removeObjects('p1', ['o1', 'o2']).label).toBe('Delete Objects');
    expect(removeObjects('p1', ['o1'], 'Delete Text').label).toBe('Delete Text');
  });

  it('refuses an id that is taken, even by a class ink stroke', () => {
    expectRefused(sampleLesson(), addObject('p1', textBox('o1')));
    expectRefused(sampleLesson(), addObject('p1', textBox('k1')));
  });

  it('refuses a page that is not there', () => {
    expectRefused(sampleLesson(), addObject('p9', textBox('o4')));
  });
});

describe('removeObjects', () => {
  it('removes one object and puts it back in the same place', () => {
    const after = roundTrip(sampleLesson(), removeObjects('p1', ['o2']));
    expect(after.pages[0]!.objects.map((object) => object.id)).toEqual(['o1', 'o3']);
  });

  it('removes several objects and puts each back in its own place', () => {
    const after = roundTrip(sampleLesson(), removeObjects('p1', ['o3', 'o1']));
    expect(after.pages[0]!.objects.map((object) => object.id)).toEqual(['o2']);
  });

  it('unhooks a button from the object it revealed, and hooks it up again on undo', () => {
    const lesson = sampleLesson();
    const command = removeObjects('p1', ['o1']);

    command.do(lesson);
    expect(lesson.pages[0]!.objects[0]).toMatchObject({ id: 'o2', onTap: { toggle: [] } });

    command.undo(lesson);
    expect(lesson).toStrictEqual(sampleLesson());
  });

  it('refuses an object that is not on the page, and removes none of the others', () => {
    expectRefused(sampleLesson(), removeObjects('p1', ['o1', 'o9']));
  });
});

describe('updateObject', () => {
  it('moves an object', () => {
    const after = roundTrip(sampleLesson(), updateObject('p1', 'o1', { x: 100, y: 300 }));
    expect(after.pages[0]!.objects[0]).toMatchObject({ x: 100, y: 300, text: 'Kinetic energy' });
  });

  it('moves an object to another layer', () => {
    const after = roundTrip(sampleLesson(), updateObject('p1', 'o2', { layer: 'upper', z: 1 }));
    expect(after.pages[0]!.objects[1]).toMatchObject({ layer: 'upper', z: 1 });
  });

  it('adds a field the object did not have, and takes it away again on undo', () => {
    const lesson = sampleLesson();
    const command = updateObject('p1', 'o3', { hidden: true, onTap: { toggle: ['o1'] } });
    const after = roundTrip(lesson, command);
    expect(after.pages[0]!.objects[2]).toMatchObject({ hidden: true, onTap: { toggle: ['o1'] } });

    command.undo(lesson);
    expect(Object.keys(lesson.pages[0]!.objects[2]!)).not.toContain('hidden');
    expect(Object.keys(lesson.pages[0]!.objects[2]!)).not.toContain('onTap');
  });

  it('removes an optional field when given undefined', () => {
    const after = roundTrip(sampleLesson(), updateObject('p1', 'o2', { onTap: undefined, label: undefined }));
    expect(Object.keys(after.pages[0]!.objects[1]!)).not.toContain('onTap');
    expect(Object.keys(after.pages[0]!.objects[1]!)).not.toContain('label');
  });

  it('takes its label from the caller', () => {
    expect(updateObject('p1', 'o1', { x: 1 }, 'Move').label).toBe('Move');
  });

  it('refuses a change that breaks the format, and leaves the object as it was', () => {
    expectRefused(sampleLesson(), updateObject('p1', 'o1', { x: 100, fontSize: -4 }));
    expectRefused(sampleLesson(), updateObject('p1', 'o2', { width: -1 }));
    expectRefused(sampleLesson(), updateObject('p1', 'o1', { color: undefined }));
  });

  it('refuses to change an id or a type', () => {
    expectRefused(sampleLesson(), updateObject('p1', 'o1', { id: 'o5' } as never));
    expectRefused(sampleLesson(), updateObject('p1', 'o1', { type: 'ink' } as never));
  });

  it('refuses an object that is not on the page', () => {
    expectRefused(sampleLesson(), updateObject('p1', 'o9', { x: 1 }));
  });
});

describe('class ink', () => {
  it('adds a stroke', () => {
    const after = roundTrip(sampleLesson(), addClassInk('p1', stroke('k2')));
    expect(after.pages[0]!.classInk.map((s) => s.id)).toEqual(['k1', 'k2']);
  });

  it('refuses a stroke that breaks the format or reuses an id', () => {
    expectRefused(sampleLesson(), addClassInk('p1', { ...stroke('k2'), points: [] }));
    expectRefused(sampleLesson(), addClassInk('p1', stroke('k1')));
  });

  it('erases strokes and puts each back in its own place', () => {
    const lesson = sampleLesson();
    lesson.pages[0]!.classInk.push(stroke('k2'), stroke('k3'));
    const after = roundTrip(lesson, removeClassInk('p1', ['k3', 'k1']));
    expect(after.pages[0]!.classInk.map((s) => s.id)).toEqual(['k2']);
  });

  it('refuses to erase a stroke that is not there', () => {
    expectRefused(sampleLesson(), removeClassInk('p1', ['k9']));
  });

  it('clears the page, leaving permanent ink alone', () => {
    const lesson = sampleLesson();
    lesson.pages[0]!.classInk.push(stroke('k2'));
    const after = roundTrip(lesson, clearClassInk('p1'));
    expect(after.pages[0]!.classInk).toEqual([]);
    expect(after.pages[0]!.objects.map((object) => object.id)).toContain('o3');
  });
});

describe('batch', () => {
  it('does several commands as one and undoes them in reverse', () => {
    const command = batch('Align Left', [
      updateObject('p1', 'o1', { x: 40 }),
      updateObject('p1', 'o2', { x: 40 }),
      updateObject('p1', 'o1', { x: 50 }),
    ]);
    expect(command.label).toBe('Align Left');
    const after = roundTrip(sampleLesson(), command);
    expect(after.pages[0]!.objects.map((object) => (object as TextObject).x)).toEqual([50, 40, undefined]);
  });

  it('undoes what it had done when a later command fails', () => {
    const command = batch('Broken', [
      updateObject('p1', 'o1', { x: 40 }),
      addObject('p1', textBox('o4')),
      updateObject('p1', 'o9', { x: 40 }),
    ]);
    expectRefused(sampleLesson(), command);
  });
});
