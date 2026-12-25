import { execFile, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { PageFault, UsageError, startEngine } from '../../cli/engine.ts';
import type { Engine, HowToDraw } from '../../cli/engine.ts';
import { readLessonFile } from '../../src/format';
import type { TextObject } from '../../src/format';
import type { Step } from '../../src/headless/steps';
import { chromesStartedBy, isRunning, listeningBy } from './helpers/chrome';
import { fixtures } from './helpers/pictures';
import { root } from './helpers/tool';

/**
 * The engine under the command line tool, `cli/engine.ts`, called as a
 * program that stays running would call it: started once, and asked many
 * things one after another.
 *
 * What it reads, writes and draws is held to the app's by the tests of the
 * tool in `cli.spec.ts`, which go through it. These hold what the tool
 * cannot show, as it starts an engine for one command and closes it: that
 * nothing is carried from one call to the next, that a call which fails
 * costs the next one nothing, and that whoever called can tell what they
 * got wrong from what went wrong.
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

test('what the caller got wrong is a UsageError that says only what the page said, and a fault is not one', async () => {
  const thrownBy = (call: Promise<unknown>): Promise<unknown> =>
    call.then(
      () => null,
      (error: unknown) => error,
    );
  const refusals: Array<[call: () => Promise<unknown>, says: string]> = [
    [() => engine.withLesson(new TextEncoder().encode('These are my notes.'), 1, (lesson) => lesson.describe()), 'This file is not an OpenPresent lesson'],
    [() => engine.run({ steps: [{ do: 'pasteObjects' }], saveAs: 'Built.op' }), 'Step 1 (pasteObjects) could not be done. Nothing has been copied or cut by the steps before this one.'],
    [() => engine.run({ steps: [words], start: { pdf: new TextEncoder().encode('These are my notes.'), fileName: 'Notes.pdf' }, saveAs: 'Built.op' }), 'This file is not a PDF, or it is damaged.'],
    [() => engine.run({ steps: [{ do: 'addPicture', file: 'notes.png' }], pictures: { 'notes.png': new TextEncoder().encode('These are my notes.') }, saveAs: 'Built.op' }), 'notes.png: This file is not a picture OpenPresent can use.'],
    [() => engine.withLesson(allObjects, 1, (lesson) => lesson.picture(9, half)), 'There is no page 9. The lesson has 2.'],
    [() => engine.withLesson(allObjects, 1, (lesson) => lesson.picture(1, { ...half, mode: 'teach', tapped: ['o99'] })), 'There is no object "o99" in this lesson.'],
  ];
  for (const [call, says] of refusals) {
    const refusal = await thrownBy(call());
    expect(refusal, says).toBeInstanceOf(UsageError);
    const { message } = refusal as UsageError;
    expect(message).toContain(says);
    // The page's words alone: not how they crossed from the page, nor where in its code they were thrown.
    expect(message).not.toContain('page.evaluate');
    expect(message).not.toContain('Error:');
    expect(message).not.toContain('\n');
  }

  // What goes wrong in the caller's own use of a lesson is the caller's to name.
  const own = await thrownBy(
    engine.withLesson(allObjects, 1, async () => {
      throw new RangeError('Something of the caller\u2019s own went wrong.');
    }),
  );
  expect(own).toBeInstanceOf(RangeError);

  // What the page throws that it did not mean to is a fault of the page's alone, and the engine is as good after it.
  const ofThePage = await thrownBy(engine.run({ steps: [{ do: 'addText', at: 5 } as never], saveAs: 'Built.op' }));
  expect(ofThePage).toBeInstanceOf(PageFault);
  expect((ofThePage as PageFault).message).toContain('TypeError');
  expect((await engine.withLesson(allObjects, 1, (lesson) => lesson.describe())).title).toBe('All Objects');

  // An engine that has been closed cannot do what it is asked, whatever was asked: a fault, and not the page's.
  const closed = await startEngine();
  await closed.close();
  const fault = await thrownBy(closed.withLesson(allObjects, 1, (lesson) => lesson.describe()));
  expect(fault).toBeInstanceOf(Error);
  expect(fault).not.toBeInstanceOf(UsageError);
  expect(fault).not.toBeInstanceOf(PageFault);
});

test('an engine that cannot start leaves nothing running: the tool says why and ends', async () => {
  // Chrome is looked for where there is none. The tool is run as a program of its own, as what is
  // held here is that the program ends, which it does not while the page's server is left running.
  const ended = await new Promise<{ code: unknown; killed: boolean; stderr: string }>((done) => {
    execFile(
      process.execPath,
      ['cli/op.ts', 'check', fixtures[0]!.path],
      { cwd: root, env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: '/nowhere' }, timeout: 20_000 },
      (error, _stdout, stderr) => done({ code: error?.code, killed: error?.killed ?? false, stderr }),
    );
  });
  expect(ended.killed, 'the tool had to be stopped').toBe(false);
  expect(ended.code).toBe(1);
  expect(ended.stderr).toContain("Executable doesn't exist at /nowhere/");
});

test('an engine listens nowhere but on this Mac, for its own page, and its Chrome listens nowhere', async () => {
  // Whatever listens can be reached by any program on this Mac, and Chrome's own way in drives a browser.
  // So Chrome is told what to do down a pipe of its own, and the one thing listening is the server of the page.
  const before = listeningBy(process.pid);
  const chromesBefore = chromesStartedBy(process.pid);
  const own = await startEngine();
  try {
    const opened = listeningBy(process.pid).filter((address) => !before.includes(address));
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatch(/^127\.0\.0\.1:\d+$/);
    const chromes = chromesStartedBy(process.pid).filter((pid) => !chromesBefore.includes(pid));
    expect(chromes).toHaveLength(1);
    expect(listeningBy(chromes[0]!)).toEqual([]);
  } finally {
    await own.close();
  }
});

test('an engine whose Chrome has stopped answering is closed all the same, with nothing left running', async () => {
  // The program it runs is given thirty seconds of its own below, most of which is the wait for a Chrome that will not close.
  test.setTimeout(60_000);
  // A Chrome that hangs answers nothing, not even being asked to close. Left so, the engine could never be
  // closed, and a program that keeps one and starts another in its place would gather hung copies of Chrome
  // and servers that keep it from ending. As above, a program of its own, to hold that it ends.
  const ended = await new Promise<{ code: unknown; killed: boolean; stdout: string; stderr: string }>((done) => {
    execFile(process.execPath, ['tests/render/helpers/frozen-chrome.ts'], { cwd: root, timeout: 30_000 }, (error, stdout, stderr) =>
      done({ code: error?.code, killed: error?.killed ?? false, stdout, stderr }),
    );
  });
  const chrome = Number(ended.stdout.trim());
  try {
    expect(ended.killed, 'the program had to be stopped').toBe(false);
    expect(ended.stderr).toBe('');
    expect(ended.code).toBeUndefined();
    expect(isRunning(chrome), 'the hung Chrome is still there').toBe(false);
  } finally {
    if (chrome > 0 && isRunning(chrome)) process.kill(chrome, 'SIGKILL');
  }
});

test('an engine started for a program that handles its own signal to end leaves that to the program, which closes it', async () => {
  // Left to itself, Playwright ends the program on such a signal, before the program can finish what it was doing.
  const program = spawn(process.execPath, ['tests/render/helpers/own-signals.ts'], { cwd: root });
  let printed = '';
  program.stdout.on('data', (chunk: Buffer) => (printed += chunk.toString()));
  const ended = new Promise<number | null>((done) => program.on('exit', (code) => done(code)));
  try {
    await expect.poll(() => printed.trim(), { timeout: 30_000 }).toMatch(/^\d+$/);
    const chrome = Number(printed.trim());
    program.kill('SIGTERM');
    expect(await ended).toBe(0);
    expect(printed).toContain('closed');
    expect(isRunning(chrome)).toBe(false);
  } finally {
    if (program.exitCode === null) program.kill('SIGKILL');
  }
});
