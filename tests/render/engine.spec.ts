import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { startEngine } from '../../cli/engine.ts';
import type { Engine, HowToDraw } from '../../cli/engine.ts';
import { readLessonFile } from '../../src/format';
import type { TextObject } from '../../src/format';
import type { Step } from '../../src/headless/steps';
import { fixtures } from './helpers/pictures';

/**
 * The engine under the command line tool, `cli/engine.ts`, called as a
 * program that stays running would call it: started once, and asked many
 * things one after another.
 *
 * What it reads, writes and draws is held to the app's by the tests of the
 * tool in `cli.spec.ts`, which go through it. These hold what the tool
 * cannot show, as it starts an engine for one command and closes it: that
 * nothing is carried from one call to the next, and that a call which fails
 * costs the next one nothing.
 */

// One engine for all of them, each test after the last, as its calls are meant to come.
test.describe.configure({ mode: 'serial' });

let engine: Engine;
test.beforeAll(async () => {
  engine = await startEngine();
});
test.afterAll(async () => {
  await engine.close();
});

const allObjects = new Uint8Array(readFileSync(fixtures.find((each) => each.name === 'all-objects')!.path));
const words: Step = { do: 'addText', at: [72, 60], words: 'Joules' };
/** As the page is while preparing, half as wide as it is in points. */
const half: HowToDraw = { mode: 'prep', tapped: [], cover: null, width: 306, area: null };
/** The start of a PNG file. */
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('each run starts from an empty lesson, with nothing an earlier run made or copied', async () => {
  const first = await engine.run({ steps: [words, { do: 'copyObjects', ids: ['o1'] }], saveAs: 'First.op' });
  expect(first.steps.map((step) => step.did)).toEqual(['Add Text', 'Copy']);
  expect(first.lesson.pages[0]!.objects.map((object) => object.id)).toEqual(['o1']);

  // On the page the first run had, this would paste a second text box.
  const pasted = engine.run({ steps: [{ do: 'pasteObjects' }], saveAs: 'Second.op' });
  await expect(pasted).rejects.toThrow('Step 1 (pasteObjects) could not be done. Nothing has been copied or cut by the steps before this one.');

  const third = await engine.run({ steps: [words], saveAs: 'Third.op' });
  expect(third.lesson.title).toBe('Third');
  expect(third.lesson.pages).toHaveLength(1);
  // The first object of a lesson again, not the second.
  expect(third.lesson.pages[0]!.objects.map((object) => object.id)).toEqual(['o1']);
});

test('a run gives back the lesson as bytes, which the next call can open, describe and draw', async () => {
  const built = await engine.run({ steps: [words, { do: 'addBlankPage', orientation: 'landscape' }], saveAs: 'Energy Transfer.op' });

  const saved = readLessonFile(built.saved).lesson;
  expect(saved.title).toBe('Energy Transfer');
  expect((saved.pages[0]!.objects[0] as TextObject).text).toBe('Joules');
  expect(built.savedToLibrary).toEqual({});

  const { description, pictures } = await engine.withLesson(built.saved, 2, async (lesson) => ({
    description: await lesson.describe(),
    pictures: [await lesson.picture(1, half), await lesson.picture(2, half)],
  }));
  expect(description).toEqual(built.lesson);
  for (const picture of pictures) expect(picture.subarray(0, 8)).toEqual(PNG);
  // 306 CSS pixels wide, at two screen pixels to each.
  expect(pictures.map((picture) => picture.readUInt32BE(16))).toEqual([612, 612]);
  // The second page is on its side, so its picture is not as deep.
  expect(pictures[1]!.readUInt32BE(20)).toBeLessThan(pictures[0]!.readUInt32BE(20));
});

test('a lesson opened is the one given, whatever the call before it opened', async () => {
  const fixture = await engine.withLesson(allObjects, 1, (lesson) => lesson.describe());
  expect(fixture.title).toBe('All Objects');

  const { saved } = await engine.run({ steps: [], saveAs: 'Empty.op' });
  const empty = await engine.withLesson(saved, 1, async (lesson) => ({ readOnly: lesson.readOnly, warnings: lesson.warnings, description: await lesson.describe() }));
  expect(empty.readOnly).toBe(false);
  expect(empty.warnings).toEqual([]);
  expect(empty.description.title).toBe('Empty');
  expect(empty.description.pages.map((page) => page.objects)).toEqual([[]]);
});

test('a call that fails leaves the engine good for the next', async () => {
  const notALesson = new TextEncoder().encode('These are my notes.');
  await expect(engine.withLesson(notALesson, 1, (lesson) => lesson.describe())).rejects.toThrow('This file is not an OpenPresent lesson');
  expect((await engine.withLesson(allObjects, 1, (lesson) => lesson.describe())).title).toBe('All Objects');

  await expect(engine.run({ steps: [words], start: { lesson: notALesson }, saveAs: 'Built.op' })).rejects.toThrow('This file is not an OpenPresent lesson');
  await expect(engine.run({ steps: [words, { do: 'deleteObjects', page: 1, ids: ['o7'] }], saveAs: 'Built.op' })).rejects.toThrow('Step 2 (deleteObjects) could not be done.');
  // The step before the one refused was done on a page that is gone: the next run has no text box yet.
  const next = await engine.run({ steps: [words], saveAs: 'Built.op' });
  expect(next.lesson.pages[0]!.objects.map((object) => object.id)).toEqual(['o1']);

  await expect(engine.withLesson(next.saved, 1, (lesson) => lesson.picture(2, half))).rejects.toThrow(
    'There is no page 2. The lesson has 1.',
  );
  // What goes wrong in whoever is using a lesson closes the lesson all the same.
  await expect(
    engine.withLesson(next.saved, 1, async () => {
      throw new Error('Something of the caller’s own went wrong.');
    }),
  ).rejects.toThrow('Something of the caller’s own went wrong.');
  expect((await engine.withLesson(next.saved, 1, (lesson) => lesson.describe())).title).toBe('Built');
});
