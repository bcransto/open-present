import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { request } from 'node:http';
import { connect as connectTo } from 'node:net';
import type { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { expect, test } from '@playwright/test';
import { readLessonFile } from '../../src/format';
import type { TextObject } from '../../src/format';
import { STEP_NAMES } from '../../src/headless/steps';
import type { LessonDescription } from '../../src/headless/steps';
import { startEngine } from '../../cli/engine.ts';
import type { Engine } from '../../cli/engine.ts';
import { ChangeLog } from '../../mcp/change-log.ts';
import { startServer } from '../../mcp/server.ts';
import type { Limits, RunningServer } from '../../mcp/server.ts';
import type { Outcome } from '../../mcp/outcome.ts';
import { FolderStore, Unavailable } from '../../mcp/store.ts';
import type { LessonStore, ReadLesson } from '../../mcp/store.ts';
import { chromesStartedBy, isRunning } from './helpers/chrome';
import { fixtures } from './helpers/pictures';
import { root } from './helpers/tool';

/**
 * The MCP server, `mcp/server.ts`, asked by the MCP library's own client over
 * HTTP, as Claude would ask it: each tool in ordinary use, what each refuses,
 * that no input reaches outside the folder of lessons, that a lesson changed
 * since it was read is not written over, that requests are served one after
 * another, that a dead or hung engine is replaced, and the limits.
 *
 * The server is started here, in this process, on a folder made for each
 * group of tests, so that its store can be watched and its Chrome found.
 */

test.describe.configure({ mode: 'serial' });

/** The start of a PNG file. */
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const allObjects = fixtures.find((each) => each.name === 'all-objects')!.path;
/** The words that begin what the server says of a fault of its own, and of nothing else. */
const FAULT = 'The server went wrong';

interface Content {
  type: string;
  text?: string;
  data?: string;
  mimeType?: string;
}
interface Result {
  content: Content[];
  isError?: boolean;
}

/** A folder of lessons, a folder beside it that must never be reached, and a change log, made for some tests and taken away after. */
function makePlace(): { place: string; lessons: string; outside: string; changes: string } {
  const place = mkdtempSync(join(tmpdir(), 'op-mcp-'));
  const lessons = join(place, 'Lessons');
  const outside = join(place, 'Elsewhere');
  mkdirSync(lessons);
  mkdirSync(outside);
  copyFileSync(allObjects, join(lessons, 'All Objects.op'));
  writeFileSync(join(outside, 'Secret.op'), readFileSync(allObjects));
  return { place, lessons, outside, changes: join(place, 'changes.log') };
}

/**
 * The folder store, with a way for a test to step in: to do something just
 * after a lesson is read, as the app might between Claude's read and its
 * save, or to make a read go wrong as a fault would.
 */
class WatchedStore implements LessonStore {
  afterRead: ((lesson: ReadLesson) => void) | null = null;
  failRead: Error | null = null;
  /** What the store is to say came of the next saving, in place of what did: such as another save at the same moment. */
  onSaving: ((outcome: Outcome) => Outcome) | null = null;
  constructor(private readonly inner: LessonStore) {}
  get where() {
    return this.inner.where;
  }
  list() {
    return this.inner.list();
  }
  async read(id: string) {
    if (this.failRead) throw this.failRead;
    const lesson = await this.inner.read(id);
    this.afterRead?.(lesson);
    return lesson;
  }
  async replace(id: string, bytes: Uint8Array, revision: string) {
    return this.said(await this.inner.replace(id, bytes, revision));
  }
  async create(name: string, bytes: Uint8Array) {
    return this.said(await this.inner.create(name, bytes));
  }
  private said(outcome: Outcome): Outcome {
    const saying = this.onSaving;
    this.onSaving = null;
    return saying ? saying(outcome) : outcome;
  }
}

/** A server on a new place, and a client connected to it, as Claude would be; with the engine given, if one is. */
async function serve(limits: Partial<Limits> = {}, engine?: () => Promise<Engine>) {
  const place = makePlace();
  const store = new WatchedStore(await FolderStore.open(place.lessons));
  const faults: string[] = [];
  const chromesBefore = chromesStartedBy(process.pid);
  const server = await startServer({
    port: 0,
    store,
    changes: await ChangeLog.open(place.changes),
    limits: { requestBytes: 256 * 1024, listItems: 10_000, steps: 50, pages: 3, waiting: 20, megapixels: 16, callSeconds: 60, connections: 50, sendingSeconds: 30, lessonBytes: 32 * 1024 * 1024, ...limits },
    logFault: (line) => faults.push(line),
    startEngine: engine,
  });
  const client = await connect(server);
  /** The engine's Chrome, as it is now: none that was running before the server started. */
  const engineChromes = (): number[] => chromesStartedBy(process.pid).filter((pid) => !chromesBefore.includes(pid));
  return { ...place, store, faults, server, client, engineChromes };
}

async function connect(server: RunningServer): Promise<Client> {
  const client = new Client({ name: 'openpresent-tests', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(server.url)));
  return client;
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}): Promise<Result> {
  return (await client.callTool({ name, arguments: args })) as Result;
}

const textOf = (result: Result): string =>
  result.content
    .filter((each) => each.type === 'text')
    .map((each) => each.text)
    .join('\n');
/** What a tool gave back, which it gives as JSON in its first text. */
const valueOf = <T>(result: Result): T => {
  expect(result.isError, textOf(result)).toBeFalsy();
  return JSON.parse(result.content.find((each) => each.type === 'text')!.text!) as T;
};
const picturesIn = (result: Result): Buffer[] => result.content.filter((each) => each.type === 'image').map((each) => Buffer.from(each.data!, 'base64'));
const widthOf = (png: Buffer): number => png.readUInt32BE(16);

/** Sends a request to the server as it is written, with nothing between, and gives back its status and what it said. */
function postText(server: RunningServer, body: string): Promise<{ status: number; text: string }> {
  const url = new URL(server.url);
  return new Promise((done, failed) => {
    const asked = request({ host: url.hostname, port: url.port, path: url.pathname, method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' } }, (answer) => {
      let text = '';
      answer.on('data', (chunk: Buffer) => (text += chunk.toString()));
      answer.on('end', () => done({ status: answer.statusCode ?? 0, text }));
    });
    asked.on('error', failed);
    asked.end(body);
  });
}

/** That a tool refused, in plain words that say why, and that it was not a fault. */
function expectRefused(result: Result, says: string): void {
  expect(result.isError, `not refused: ${textOf(result)}`).toBe(true);
  expect(textOf(result)).toContain(says);
  expect(textOf(result)).not.toContain(FAULT);
}

/** The revision of a lesson as it is now, as describe_lesson gives it. */
const revisionOf = async (client: Client, lesson: string): Promise<string> => valueOf<{ revision: string }>(await call(client, 'describe_lesson', { lesson })).revision;

const idOf = async (client: Client, name: string): Promise<string> => {
  const { lessons } = valueOf<{ lessons: Array<{ id: string; name: string }> }>(await call(client, 'list_lessons'));
  const found = lessons.find((lesson) => lesson.name === name);
  if (!found) throw new Error(`There is no ${name} in the list.`);
  return found.id;
};

const linesOf = (path: string): Array<Record<string, unknown>> =>
  readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>);

test.describe('in ordinary use', () => {
  let it: Awaited<ReturnType<typeof serve>>;
  test.beforeAll(async () => {
    it = await serve();
  });
  test.afterAll(async () => {
    await it.client.close();
    await it.server.close();
    rmSync(it.place, { recursive: true, force: true });
  });

  test('offers its six tools and the list of steps, and the list names every step the app has but those held back', async () => {
    const { tools } = await it.client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(['change_lesson', 'create_lesson', 'describe_lesson', 'draw_pages', 'list_lessons', 'list_steps', 'try_steps']);
    for (const tool of tools) expect(tool.description, tool.name).toBeTruthy();

    const reference = textOf(await call(it.client, 'list_steps'));
    const heldBack = ['addPicture', 'saveToLibrary', 'placeFromLibrary'];
    for (const name of STEP_NAMES) {
      if (heldBack.includes(name)) expect(reference).not.toMatch(new RegExp(`^${name} `, 'm'));
      else expect(reference, name).toMatch(new RegExp(`^${name} `, 'm'));
    }
    expect(reference).toContain(`Not offered yet, as each needs a file from this Mac: ${heldBack.join(', ')}`);
    // With the words the app's own list has above a step, and its fields.
    expect(reference).toContain('addText { page?: number; at: [x: number, y: number]; words: string;');
    expect(reference).toContain('Adds an empty Letter page after the last one, or after the page given.');
  });

  test('lists the lessons in the folder by id and name, and nothing that is not a lesson file in it', async () => {
    symlinkSync(join(it.outside, 'Secret.op'), join(it.lessons, 'Linked.op'));
    mkdirSync(join(it.lessons, 'A folder.op'));
    writeFileSync(join(it.lessons, '.Hidden.op'), readFileSync(allObjects));
    const { lessons } = valueOf<{ lessons: Array<{ id: string; name: string }> }>(await call(it.client, 'list_lessons'));
    expect(lessons.map((lesson) => lesson.name)).toEqual(['All Objects.op']);
    expect(lessons[0]!.id).toMatch(/^[0-9a-f]{16}$/);
  });

  test('describes a lesson: every page, and every object with its id and the box it covers', async () => {
    const id = await idOf(it.client, 'All Objects.op');
    const { lesson, readOnly, warnings, revision } = valueOf<{ lesson: LessonDescription; readOnly: boolean; warnings: string[]; revision: string }>(await call(it.client, 'describe_lesson', { lesson: id }));
    expect(lesson.title).toBe('All Objects');
    // Which version of the lesson it was: what change_lesson is to be told it changes.
    expect(revision).toMatch(/^[0-9a-f]{16}$/);
    expect(lesson.pages).toHaveLength(2);
    expect(lesson.pages[0]!.objects.length).toBeGreaterThan(3);
    for (const object of lesson.pages[0]!.objects) expect(object.box, object.id).not.toBeNull();
    expect(readOnly).toBe(false);
    expect(warnings).toEqual([]);
  });

  test('draws pages as pictures, as Prep or Teach shows them, the size asked', async () => {
    const id = await idOf(it.client, 'All Objects.op');
    const every = await call(it.client, 'draw_pages', { lesson: id });
    expect(valueOf<{ revision: string }>(every).revision).toBe(await revisionOf(it.client, id));
    const pictures = picturesIn(every);
    expect(pictures).toHaveLength(2);
    for (const picture of pictures) expect(picture.subarray(0, 8)).toEqual(PNG);
    // 612 CSS pixels wide, one screen pixel to each, unless told otherwise.
    expect(pictures.map(widthOf)).toEqual([612, 612]);
    expect(textOf(every)).toContain('Page 2, as it is while preparing');

    const teach = await call(it.client, 'draw_pages', { lesson: id, pages: [2], mode: 'teach', width: 306, density: 2 });
    expect(picturesIn(teach).map(widthOf)).toEqual([612]);
    expect(textOf(teach)).toContain('Page 2, as it is while teaching');

    const covered = await call(it.client, 'draw_pages', { lesson: id, pages: [1], mode: 'teach', cover: 300 });
    expect(textOf(covered)).toContain("Page 1, as it is while teaching, with the revealer's cover pulled 300 points down:");
    const tapped = await call(it.client, 'try_steps', {
      steps: [
        { do: 'addShape', box: { x: 72, y: 120, width: 120, height: 40 } },
        { do: 'addText', at: [220, 128], words: 'The joule' },
        { do: 'setStartsHidden', id: 'o2', hidden: true },
        { do: 'setTapTarget', button: 'o1', target: 'o2' },
      ],
      draw: { mode: 'teach', tapped: ['o1', 'o1', 'o1'] },
    });
    expect(textOf(tapped)).toContain('Page 1, as it is while teaching, after o1, o1 and o1 were tapped:');

    const area = await call(it.client, 'draw_pages', { lesson: id, pages: [1], area: [552, 1356] });
    expect(picturesIn(area)).toHaveLength(1);
    expectRefused(await call(it.client, 'draw_pages', { lesson: id, pages: [9] }), 'There is no page 9. The lesson has 2.');
    expectRefused(await call(it.client, 'draw_pages', { lesson: id, tapped: ['o1'] }), 'An object can only be tapped while teaching.');
  });

  test('follows a tap that goes to a page, and says what address a tap would open without opening it', async () => {
    const menu = [
      { do: 'addShape', box: { x: 72, y: 120, width: 120, height: 40 } },
      { do: 'addShape', box: { x: 72, y: 200, width: 120, height: 40 } },
      { do: 'addBlankPage', orientation: 'landscape' },
      { do: 'addShape', page: 2, box: { x: 72, y: 120, width: 120, height: 40 } },
      { do: 'setJump', id: 'o1', to: 'page', toPage: 2 },
      { do: 'setLink', id: 'o2', address: 'example.com/lab' },
      { do: 'setJump', page: 2, id: 'o3', to: 'back' },
    ];
    const tried = (tapped: string[], pages?: number[]) => call(it.client, 'try_steps', { steps: menu, draw: { mode: 'teach', tapped, ...(pages ? { pages } : {}) } });

    // The steps say what each object does, and the lesson then holds it.
    const jumped = await tried(['o1']);
    const { lesson } = valueOf<{ lesson: LessonDescription }>(jumped);
    expect(lesson.pages[0]!.objects.map((object) => [object.goesTo, object.opens])).toEqual([
      [{ to: 'page', page: 2 }, null],
      [null, 'https://example.com/lab'],
    ]);
    // With no pages asked for, the page the taps end on is the one drawn.
    expect(textOf(jumped)).toContain('The taps end on page 2.');
    expect(textOf(jumped)).toContain('Page 2, as it is while teaching, after o1 was tapped:');
    expect(picturesIn(jumped)).toHaveLength(1);
    const back = await tried(['o1', 'o3']);
    expect(textOf(back)).toContain('The taps end on page 1.');
    expect(textOf(back)).toContain('Page 1, as it is while teaching, after o1 and o3 were tapped:');
    // A page asked for is the page drawn.
    expect(textOf(await tried(['o1'], [1]))).toContain('Page 1, as it is while teaching, after o1 was tapped:');

    // A link is only reported. Nothing went anywhere, so every page is drawn, as with no taps.
    const linked = await tried(['o2']);
    expect(textOf(linked)).toContain('In the app, a tap would have opened https://example.com/lab in a new tab. Nothing was opened here.');
    expect(picturesIn(linked)).toHaveLength(2);

    expectRefused(await tried(['o3']), 'A tap on "o3" has nowhere to go at that point');
    expectRefused(await call(it.client, 'try_steps', { steps: [...menu, { do: 'setLink', id: 'o1', address: 'javascript:alert(1)' }] }), 'cannot be a web link');
  });

  test('tries steps on an empty lesson and on one in the folder, and saves nothing', async () => {
    const before = readdirSync(it.lessons).sort();
    const onEmpty = await call(it.client, 'try_steps', {
      steps: [
        { do: 'addText', at: [72, 60], words: 'Joules' },
        { do: 'addShape', box: { x: 72, y: 120, width: 120, height: 40 } },
      ],
      draw: { pages: [1], density: 1 },
    });
    const tried = valueOf<{ steps: Array<{ did: string; id?: string }>; lesson: LessonDescription }>(onEmpty);
    expect(tried.steps.map((step) => step.did)).toEqual(['Add Text', 'Add Shape']);
    expect(tried.lesson.pages[0]!.objects.map((object) => object.id)).toEqual(['o1', 'o2']);
    expect(picturesIn(onEmpty)).toHaveLength(1);

    const id = await idOf(it.client, 'All Objects.op');
    const bytes = readFileSync(join(it.lessons, 'All Objects.op'));
    const onLesson = valueOf<{ lesson: LessonDescription; revision: string }>(await call(it.client, 'try_steps', { lesson: id, steps: [{ do: 'addBlankPage' }] }));
    expect(onLesson.lesson.pages).toHaveLength(3);
    // The revision of the lesson the steps were tried on, which change_lesson is to be told to run them on the same.
    expect(onLesson.revision).toBe(await revisionOf(it.client, id));
    expect(tried).not.toHaveProperty('revision');
    expect(onLesson.lesson.title).toBe('All Objects');
    expect(readFileSync(join(it.lessons, 'All Objects.op'))).toEqual(bytes);
    expect(readdirSync(it.lessons).sort()).toEqual(before);
    expect(readFileSync(it.changes, 'utf8')).toBe('');
  });

  test('changes a lesson and saves it to the folder, and logs the change', async () => {
    const id = await idOf(it.client, 'All Objects.op');
    const steps = [{ do: 'addText', page: 2, at: [72, 400], words: 'Added by Claude' }];
    expectRefused(await call(it.client, 'change_lesson', { lesson: id, steps }), '"revision" is needed.');
    const revision = await revisionOf(it.client, id);
    const changed = await call(it.client, 'change_lesson', { lesson: id, revision, steps, draw: { pages: [2] } });
    const { lesson, revision: now } = valueOf<{ lesson: LessonDescription; revision: string }>(changed);
    expect(now).not.toBe(revision);
    expect(now).toBe(await revisionOf(it.client, id));
    expect(picturesIn(changed)).toHaveLength(1);

    const saved = readLessonFile(readFileSync(join(it.lessons, 'All Objects.op'))).lesson;
    expect(saved.title).toBe('All Objects');
    expect(saved.pages[1]!.objects.some((object) => (object as TextObject).text === 'Added by Claude')).toBe(true);
    const described = valueOf<{ lesson: LessonDescription }>(await call(it.client, 'describe_lesson', { lesson: id }));
    expect(described.lesson).toEqual(lesson);

    const [entry, ...more] = linesOf(it.changes);
    expect(more).toEqual([]);
    expect(Object.keys(entry!).sort()).toEqual(['at', 'lesson', 'name', 'steps', 'store', 'tool']);
    expect(entry).toMatchObject({ tool: 'change_lesson', store: `the folder ${realpathSync(it.lessons)}`, lesson: id, name: 'All Objects.op', steps });
    expect(Math.abs(Date.parse(entry!.at as string) - Date.now())).toBeLessThan(60_000);
  });

  test('creates a lesson in the folder under a name, titled by it, and never over one that is there', async () => {
    const created = valueOf<{ id: string; name: string; lesson: LessonDescription; revision: string }>(
      await call(it.client, 'create_lesson', { name: 'Energy Transfer.op', steps: [{ do: 'addText', at: [72, 60], words: 'Energy' }, { do: 'addBlankPage', orientation: 'landscape' }] }),
    );
    expect(created.name).toBe('Energy Transfer.op');
    expect(created.lesson.title).toBe('Energy Transfer');
    expect(created.lesson.pages).toHaveLength(2);
    expect(await idOf(it.client, 'Energy Transfer.op')).toBe(created.id);
    expect(created.revision).toBe(await revisionOf(it.client, created.id));
    expect(readLessonFile(readFileSync(join(it.lessons, 'Energy Transfer.op'))).lesson.title).toBe('Energy Transfer');
    expect(linesOf(it.changes).at(-1)).toMatchObject({ tool: 'create_lesson', lesson: created.id, name: 'Energy Transfer.op' });

    const bytes = readFileSync(join(it.lessons, 'Energy Transfer.op'));
    for (const name of ['Energy Transfer.op', 'energy transfer.OP', 'All Objects.op', 'Linked.op', 'A folder.op']) {
      // A Mac's disk takes a name in other capitals for the same file: a Linux disk does not.
      if (name === 'energy transfer.OP' && process.platform === 'linux') continue;
      expectRefused(await call(it.client, 'create_lesson', { name, steps: [] }), 'already');
    }
    expect(readFileSync(join(it.lessons, 'Energy Transfer.op'))).toEqual(bytes);
    expect(readFileSync(join(it.outside, 'Secret.op'))).toEqual(readFileSync(allObjects));
  });

  test('takes no path and reaches nothing outside the folder, whatever it is given', async () => {
    const outsideBefore = readdirSync(it.outside);
    const placeBefore = readdirSync(it.place).sort();
    const linked = createHash('sha256').update('Linked.op').digest('hex').slice(0, 16);
    const hidden = createHash('sha256').update('.Hidden.op').digest('hex').slice(0, 16);
    const paths = ['../Elsewhere/Secret.op', join(it.outside, 'Secret.op'), 'All Objects.op', '/etc/passwd', '..', '.', '', linked, hidden, '~/Secret.op', 'file:///etc/passwd'];
    for (const lesson of paths) {
      for (const [tool, args] of [
        ['describe_lesson', { lesson }],
        ['draw_pages', { lesson }],
        ['try_steps', { lesson, steps: [] }],
        ['change_lesson', { lesson, revision: '0123456789abcdef', steps: [{ do: 'addBlankPage' }] }],
      ] as const) {
        expectRefused(await call(it.client, tool, args), 'There is no lesson');
      }
    }
    for (const name of ['../Elsewhere/Escaped.op', join(it.outside, 'Escaped.op'), 'Sub/Escaped.op', '..\\Escaped.op', '.Escaped.op', '/tmp/Escaped.op']) {
      expectRefused(await call(it.client, 'create_lesson', { name, steps: [] }), 'cannot be a lesson');
    }
    // No tool takes a path, or anything it does not name.
    expectRefused(await call(it.client, 'describe_lesson', { lesson: await idOf(it.client, 'All Objects.op'), path: '/etc/passwd' }), 'There is no "path"');
    expectRefused(await call(it.client, 'try_steps', { steps: [], pdf: '/Users/someone/worksheet.pdf' }), 'There is no "pdf"');
    // Nor any step that would read a file.
    for (const step of [
      { do: 'addPicture', file: '/etc/passwd' },
      { do: 'placeFromLibrary', name: '../Secret' },
      { do: 'saveToLibrary', ids: ['o1'], name: 'Escaped' },
    ]) {
      expectRefused(await call(it.client, 'try_steps', { steps: [step] }), 'this server does not offer that yet');
    }
    expect(readdirSync(it.outside)).toEqual(outsideBefore);
    expect(readdirSync(it.place).sort()).toEqual(placeBefore);
    expect(readFileSync(join(it.outside, 'Secret.op'))).toEqual(readFileSync(allObjects));
  });

  test('refuses steps of the wrong shape before running any, and steps the app cannot do, in plain words', async () => {
    const refusals: Array<[steps: unknown, says: string]> = [
      [undefined, '"steps" is needed.'],
      [[null], 'Step 1 must be in braces'],
      [[{ words: 'x' }], 'Step 1 must say which step it is, with "do".'],
      [[{ do: 'paintEverything' }], 'Step 1 (paintEverything) could not be done. There is no step "paintEverything".'],
      [[{ do: 'addText', at: 5, words: 'x' }], 'Step 1 (addText) could not be done. at must be [x: number, y: number], not 5.'],
      [[{ do: 'addText', at: [1, 2], words: 5 }], 'Step 1 (addText) could not be done. words must be string, not 5.'],
      [[{ do: 'addText', at: [1, 2], words: 'x', colour: 'red' }], 'There is no "colour"'],
      [[{ do: 'addText', at: [1, 2], words: 'x' }, { do: 'moveObjects', ids: 'o1', by: [1, 1] }], 'Step 2 (moveObjects) could not be done. ids must be string[], not "o1".'],
      [[{ do: 'labelShapes', ids: ['o1'], label: 5 }], 'label must be string, not 5.'],
      [[{ do: 'setLocked', ids: ['o1'], locked: 'yes' }], 'locked must be boolean, not "yes".'],
      // A name every object answers to, from what all objects are made from, is no field of a step.
      [[{ do: 'addText', at: [1, 2], words: 'x', constructor: [[1]] }], 'There is no "constructor"'],
      [[{ do: 'addText', at: [1, 2], words: 'x', hasOwnProperty: 1 }], 'There is no "hasOwnProperty"'],
      // Checked by the app, in its own words.
      [[{ do: 'pasteObjects' }], 'Step 1 (pasteObjects) could not be done. Nothing has been copied or cut by the steps before this one.'],
      [[{ do: 'addText', at: [1, 2], words: 'x', style: { fontSize: 900 } }], 'Step 1 (addText) could not be done.'],
    ];
    for (const [steps, says] of refusals) {
      expectRefused(await call(it.client, 'try_steps', steps === undefined ? {} : { steps }), says);
    }
  });

  test('refuses what a tool does not take, whatever it is called', async () => {
    const id = await idOf(it.client, 'All Objects.op');
    expectRefused(await call(it.client, 'describe_lesson', { lesson: id, constructor: [[1]] }), 'There is no "constructor"');
    expectRefused(await call(it.client, 'describe_lesson', { lesson: id, toString: 'x' }), 'There is no "toString"');
    // A field called __proto__ is taken by much as what an object is made from, and dropped by the library
    // without a word, so it is refused before the library has it, wherever it is.
    const proto = 'The request has a field called __proto__, and nothing a tool takes has one.';
    await expect(call(it.client, 'draw_pages', JSON.parse(`{"lesson": "${id}", "__proto__": {"pages": [9], "width": 1999}}`))).rejects.toThrow(proto);
    await expect(call(it.client, 'try_steps', { steps: [JSON.parse('{"do": "addText", "at": [1, 2], "words": "x", "__proto__": {"style": {"fontSize": 900}}}')] })).rejects.toThrow(proto);
    expectRefused(await call(it.client, 'draw_pages', { lesson: id, pages: [1], mode: 'teach', valueOf: 1 }), 'There is no "valueOf"');
  });

  test('refuses what is nested too deep or lists too many, before anything else is done with it, in plain words', async () => {
    const id = await idOf(it.client, 'All Objects.op');
    const faultsBefore = it.faults.length;
    // The deep and the long are sent as JSON written out as text, not through the client: building and
    // writing out a value nested so deep would run out of room on the test's own stack before anything
    // was sent, as it does in a worker on Linux, whose stack is smaller. A string of brackets is made
    // and sent with no calling of anything for each level.
    const toolCall = (name: string, args: string): string => `{"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "${name}", "arguments": ${args}}}`;
    const brackets = (deep: number): string => `${'['.repeat(deep)}1${']'.repeat(deep)}`;
    const deepWords = 'The request is nested more than 32 deep, and nothing a tool takes is nested so far.';
    // Each was once enough to hang the engine, or to run out of room on the stack in the library or the page.
    for (const deep of [200, 1000, 5000, 100_000]) {
      const step = await postText(it.server, toolCall('try_steps', `{"steps": [{"do": "addText", "at": [72, 60], "words": "x", "constructor": ${brackets(deep)}}]}`));
      expect([step.status, step.text], `${deep} deep`).toEqual([400, expect.stringContaining(deepWords)]);
      const more = await postText(it.server, toolCall('describe_lesson', `{"lesson": "${id}", "more": ${brackets(deep)}}`));
      expect([more.status, more.text], `${deep} deep`).toEqual([400, expect.stringContaining(deepWords)]);
    }
    // And through the client, as Claude would send it, nested a little past the most.
    const nested = (deep: number): unknown => {
      let value: unknown = 1;
      for (let level = 0; level < deep; level += 1) value = [value];
      return value;
    };
    await expect(call(it.client, 'describe_lesson', { lesson: id, more: nested(40) })).rejects.toThrow(deepWords);

    // A list, and a set of fields, one past the most: written out as text too, so that what is checked is the server.
    const points = Array.from({ length: 10_001 }, (_, index) => `[${index % 500}, 100]`).join(', ');
    const long = await postText(it.server, toolCall('try_steps', `{"steps": [{"do": "drawStroke", "points": [${points}]}]}`));
    expect([long.status, long.text]).toEqual([400, expect.stringContaining('The request has a list of 10001, and no list in one may have more than 10000.')]);
    // With the lesson, a set of 10001 fields.
    const fields = Array.from({ length: 10_000 }, (_, index) => `"f${index}": 1`).join(', ');
    const many = await postText(it.server, toolCall('describe_lesson', `{"lesson": "${id}", ${fields}}`));
    expect([many.status, many.text]).toEqual([400, expect.stringContaining('The request has a list of 10001')]);
    // Nothing of them reached the library to fail there, nor was any of them logged as a fault.
    expect(it.faults.slice(faultsBefore)).toEqual([]);
    // A stroke of as many points as may be sent is drawn, and the server is good for the next.
    const most = Array.from({ length: 10_000 }, (_, index): [number, number] => [index % 500, 100]);
    expect(picturesIn(await call(it.client, 'try_steps', { steps: [{ do: 'drawStroke', points: most }], draw: { pages: [1] } }))).toHaveLength(1);
    expect(valueOf<{ lesson: LessonDescription }>(await call(it.client, 'describe_lesson', { lesson: id })).lesson.title).toBe('All Objects');
  });

  test('refuses a lesson that is not there, and a change with no steps', async () => {
    expectRefused(await call(it.client, 'describe_lesson', { lesson: '0123456789abcdef' }), 'There is no lesson "0123456789abcdef".');
    expectRefused(await call(it.client, 'change_lesson', { lesson: await idOf(it.client, 'All Objects.op'), revision: '0123456789abcdef', steps: [] }), 'steps must have at least 1 in it.');
  });

  test('refuses to save over a lesson that changed in the folder since it was read, and keeps that change', async () => {
    const id = await idOf(it.client, 'Energy Transfer.op');
    const path = join(it.lessons, 'Energy Transfer.op');
    const changedElsewhere = readFileSync(allObjects);
    const logged = linesOf(it.changes).length;
    const revision = await revisionOf(it.client, id);
    it.store.afterRead = () => writeFileSync(path, changedElsewhere);
    try {
      expectRefused(await call(it.client, 'change_lesson', { lesson: id, revision, steps: [{ do: 'addBlankPage' }] }), 'Energy Transfer.op is not that revision, so nothing was saved. Either it has changed since that revision was read');
    } finally {
      it.store.afterRead = null;
    }
    expect(readFileSync(path)).toEqual(changedElsewhere);
    expect(linesOf(it.changes)).toHaveLength(logged);
  });

  test('saves a change only to the revision it was told, so that one changed since, or sent again, is refused', async () => {
    const path = join(it.lessons, 'Energy Transfer.op');
    const id = await idOf(it.client, 'Energy Transfer.op');
    const addPage = [{ do: 'addBlankPage' }];

    // Changed in the app between being described and being changed: the app's change is kept.
    const described = await revisionOf(it.client, id);
    // What the app saved: another lesson's bytes, as any change in the app makes them other than they were.
    const inTheApp = readFileSync(join(it.lessons, 'All Objects.op'));
    expect(inTheApp).not.toEqual(readFileSync(path));
    writeFileSync(path, inTheApp);
    expectRefused(await call(it.client, 'change_lesson', { lesson: id, revision: described, steps: addPage }), 'Energy Transfer.op is not that revision, so nothing was saved. Either it has changed since that revision was read');
    expect(readFileSync(path)).toEqual(inTheApp);

    // Renamed, and another saved under the old name, which has the same id: neither is changed.
    const revision = await revisionOf(it.client, id);
    renameSync(path, join(it.lessons, 'Renamed.op'));
    await call(it.client, 'create_lesson', { name: 'Another.op', steps: [{ do: 'addText', at: [72, 60], words: 'Another' }] });
    renameSync(join(it.lessons, 'Another.op'), path);
    expect(await idOf(it.client, 'Energy Transfer.op')).toBe(id);
    const underTheOldName = readFileSync(path);
    expectRefused(await call(it.client, 'change_lesson', { lesson: id, revision, steps: addPage }), 'Energy Transfer.op is not that revision, so nothing was saved. Either it has changed since that revision was read');
    expect(readFileSync(path)).toEqual(underTheOldName);
    expect(readFileSync(join(it.lessons, 'Renamed.op'))).toEqual(inTheApp);

    // Sent again, as a client that gave up waiting for the answer would send it: the steps are run once.
    const now = await revisionOf(it.client, id);
    const pages = valueOf<{ lesson: LessonDescription }>(await call(it.client, 'describe_lesson', { lesson: id })).lesson.pages.length;
    const other = await connect(it.server);
    try {
      const [first, again] = await Promise.all([
        call(it.client, 'change_lesson', { lesson: id, revision: now, steps: addPage }),
        call(other, 'change_lesson', { lesson: id, revision: now, steps: addPage }),
      ]);
      const [saved, refusedOne] = first.isError ? [again, first] : [first, again];
      expect(valueOf<{ lesson: LessonDescription }>(saved).lesson.pages).toHaveLength(pages + 1);
      expectRefused(refusedOne, 'Energy Transfer.op is not that revision, so nothing was saved. Either it has changed since that revision was read');
      expectRefused(await call(it.client, 'change_lesson', { lesson: id, revision: now, steps: addPage }), 'is not that revision');
    } finally {
      await other.close();
    }
    expect(readLessonFile(readFileSync(path)).lesson.pages).toHaveLength(pages + 1);

    // A revision made up, or none, is not said to be one the lesson has changed from.
    expectRefused(await call(it.client, 'change_lesson', { lesson: id, revision: 'made-up', steps: addPage }), 'or "made-up" is not a revision it has had');
    expectRefused(await call(it.client, 'change_lesson', { lesson: id, revision: '', steps: addPage }), 'revision must be string (1 to 200 letters), not "".');
  });

  test('a fault is logged with what went wrong, and the caller told only that it was a fault', async () => {
    const id = await idOf(it.client, 'All Objects.op');
    it.store.failRead = new Error('The disk said something private: /Users/someone/secret');
    try {
      const result = await call(it.client, 'describe_lesson', { lesson: id });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain(FAULT);
      expect(textOf(result)).not.toContain('secret');
    } finally {
      it.store.failRead = null;
    }
    expect(it.faults.join('\n')).toContain('The disk said something private: /Users/someone/secret');
    expect(it.faults.join('\n')).toContain('describe_lesson');
    // And the next request is served as ever.
    expect(valueOf<{ lesson: LessonDescription }>(await call(it.client, 'describe_lesson', { lesson: id })).lesson.title).toBe('All Objects');
  });

  test('a refusal of what the caller could not help is told in plain words, and what more is known of it logged and not told', async () => {
    const id = await idOf(it.client, 'All Objects.op');
    it.store.failRead = new Unavailable('Google Drive could not be reached, so the server could not look at the lesson. Ask again in a while.', 'look at the lesson: ECONNRESET at a private address');
    try {
      const result = await call(it.client, 'describe_lesson', { lesson: id });
      expectRefused(result, 'Google Drive could not be reached, so the server could not look at the lesson. Ask again in a while. What is known of it is logged as ');
      expect(textOf(result)).not.toContain('private');
      const reference = /logged as ([0-9a-f]{8})/.exec(textOf(result))![1]!;
      expect(it.faults.find((line) => line.includes(reference))).toContain('describe_lesson: look at the lesson: ECONNRESET at a private address');
    } finally {
      it.store.failRead = null;
    }
  });

  test('says what the store said of a saving beside what was saved', async () => {
    it.store.onSaving = (outcome) => ({ ...outcome, told: [{ of: 'twin' }] });
    const made = await call(it.client, 'create_lesson', { name: 'Noted.op', steps: [] });
    expect(made.content[1]).toEqual({ type: 'text', text: 'Another lesson called Noted.op was made in the folder at the same moment as this one. Both are kept, each with its own id: list_lessons gives both.' });
    const { id } = valueOf<{ id: string }>(made);
    it.store.onSaving = (outcome) => ({ ...outcome, told: [{ of: 'cameBefore' }] });
    const changed = await call(it.client, 'change_lesson', { lesson: id, revision: await revisionOf(it.client, id), steps: [{ do: 'addBlankPage' }] });
    expect(valueOf<{ revision: string }>(changed).revision).toBe(await revisionOf(it.client, id));
    expect(textOf(changed)).toContain('Another save of Noted.op came in Drive at the same moment as this one, just before it');
  });

  test('refuses a saving the store says was not made, or is not known to have been, and logs only the one that may have been, marked so', async () => {
    const id = await idOf(it.client, 'All Objects.op');
    const logged = linesOf(it.changes).length;
    it.store.onSaving = (outcome) => ({ ...outcome, changed: 'no', revision: null, detail: 'as the test says' });
    expectRefused(await call(it.client, 'change_lesson', { lesson: id, revision: await revisionOf(it.client, id), steps: [{ do: 'addBlankPage' }] }), 'so the change was not saved');
    expect(linesOf(it.changes)).toHaveLength(logged);
    it.store.onSaving = (outcome) => ({ ...outcome, changed: 'not known', revision: null, detail: 'as the test says' });
    expectRefused(await call(it.client, 'change_lesson', { lesson: id, revision: await revisionOf(it.client, id), steps: [{ do: 'addBlankPage' }] }), 'It is not known whether All Objects.op was saved');
    expect(linesOf(it.changes)).toHaveLength(logged + 1);
    expect(linesOf(it.changes).at(-1)).toMatchObject({ tool: 'change_lesson', lesson: id, saved: 'not known' });
  });

  test('saves nothing and logs nothing when the steps leave the lesson as it was, and says so', async () => {
    const id = await idOf(it.client, 'All Objects.op');
    const revision = await revisionOf(it.client, id);
    const logged = linesOf(it.changes).length;
    // Were the store asked, this would say it was saved.
    it.store.onSaving = () => {
      throw new Error('the store was asked to save a lesson the steps left as it was');
    };
    const result = await call(it.client, 'change_lesson', { lesson: id, revision, steps: [{ do: 'addBlankPage' }, { do: 'undo' }] });
    const saved = valueOf<{ revision: string }>(result);
    expect(saved.revision).toBe(revision);
    expect(JSON.stringify(result.content)).toContain('The steps left All Objects.op as it was, so nothing was saved.');
    expect(linesOf(it.changes)).toHaveLength(logged);
    it.store.onSaving = null;
  });

  test("names a lesson saved by the name the store gives for it once saved, as it may have been renamed while the steps ran", async () => {
    const id = await idOf(it.client, 'All Objects.op');
    it.store.onSaving = (outcome) => ({ ...outcome, name: 'Renamed.op' });
    const saved = valueOf<{ name: string }>(await call(it.client, 'change_lesson', { lesson: id, revision: await revisionOf(it.client, id), steps: [{ do: 'addBlankPage' }] }));
    expect(saved.name).toBe('Renamed.op');
    expect(linesOf(it.changes).at(-1)).toMatchObject({ name: 'Renamed.op' });
  });

  test('an engine that has died is replaced, and the next request answered', async () => {
    const id = await idOf(it.client, 'All Objects.op');
    const [chrome] = it.engineChromes();
    expect(chrome).toBeDefined();
    process.kill(chrome!, 'SIGKILL');
    await expect.poll(() => isRunning(chrome!)).toBe(false);
    const described = await call(it.client, 'describe_lesson', { lesson: id });
    expect(valueOf<{ lesson: LessonDescription }>(described).lesson.title).toBe('All Objects');
    // One new Chrome, and the dead one gone.
    expect(it.engineChromes()).toHaveLength(1);
    expect(it.engineChromes()).not.toContain(chrome);
    expect(picturesIn(await call(it.client, 'draw_pages', { lesson: id, pages: [1] }))).toHaveLength(1);
  });

  test('keeps to its limits: steps in a call, pages and pixels drawn in a call, and the size of a request', async () => {
    const id = await idOf(it.client, 'All Objects.op');
    const many = Array.from({ length: 51 }, () => ({ do: 'addBlankPage' }));
    expectRefused(await call(it.client, 'try_steps', { steps: many }), 'steps can have at most 50 in it, not 51.');
    expectRefused(await call(it.client, 'try_steps', { steps: many.slice(0, 3), draw: { pages: [1, 2, 3, 4] } }), 'can have at most 3 in it, not 4.');
    // A lesson of more pages than are drawn in one call has to be told which.
    expectRefused(await call(it.client, 'try_steps', { steps: many.slice(0, 3), draw: {} }), 'The lesson has 4 pages, and at most 3 are drawn in one call: say which, with "pages".');
    expect(picturesIn(await call(it.client, 'try_steps', { steps: many.slice(0, 3), draw: { pages: [2, 3, 4] } }))).toHaveLength(3);

    // What a page is drawn after, which every picture's caption says again.
    expectRefused(await call(it.client, 'draw_pages', { lesson: id, pages: [1], mode: 'teach', tapped: Array.from({ length: 101 }, () => 'o1') }), 'tapped can have at most 100 in it, not 101.');
    expectRefused(await call(it.client, 'draw_pages', { lesson: id, pages: [1], mode: 'teach', tapped: ['o'.repeat(201)] }), 'tapped[0] must be string (at most 200 letters)');
    // And how many pixels are drawn in one call, from the size of each page, before any is drawn: here a
    // Letter page upright, 6000 by 7765, and one on its side, 6000 by 4636.
    expectRefused(
      await call(it.client, 'draw_pages', { lesson: id, pages: [1, 2], width: 2000, density: 3 }),
      'Drawn so, the pictures would have 74.4 million pixels between them, and at most 16 million are drawn in one call: draw fewer pages, or draw them smaller or less sharp.',
    );
    expectRefused(await call(it.client, 'draw_pages', { lesson: id, pages: [1], area: [4000, 4000], density: 3 }), 'the pictures would have 144 million pixels between them');
    expectRefused(await call(it.client, 'try_steps', { steps: [{ do: 'addBlankPage' }], draw: { pages: [1], width: 2000, density: 3 } }), 'the pictures would have 46.6 million pixels between them');
    expect(picturesIn(await call(it.client, 'draw_pages', { lesson: id, pages: [1, 2], width: 2000 })).map(widthOf)).toEqual([2000, 2000]);

    const huge = [{ do: 'addText', at: [72, 60], words: 'x'.repeat(300 * 1024) }];
    await expect(call(it.client, 'try_steps', { steps: huge })).rejects.toThrow(/413|too large/i);
    // And the server is good for the next.
    expect(valueOf<{ lesson: LessonDescription }>(await call(it.client, 'describe_lesson', { lesson: id })).lesson.title).toBe('All Objects');
  });

  test('takes one call to a request, and refuses a list of them', async () => {
    const id = await idOf(it.client, 'All Objects.op');
    const batch = Array.from({ length: 3 }, (_, index) => ({ jsonrpc: '2.0', id: index + 1, method: 'tools/call', params: { name: 'describe_lesson', arguments: { lesson: id } } }));
    const answer = await postText(it.server, JSON.stringify(batch));
    // Each call of a list would take a place in the queue: one request could take every place there is.
    expect(answer.status).toBe(400);
    expect(answer.text).toContain('The server takes one message to a request, not a list of them.');
  });

  test('logs nothing of a request whose caller went away before all of it came', async () => {
    const faultsBefore = it.faults.length;
    const url = new URL(it.server.url);
    for (let count = 0; count < 20; count += 1) {
      const cut = request({ host: url.hostname, port: url.port, path: url.pathname, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': 1000 } });
      cut.on('error', () => undefined);
      cut.write('{"jsonrpc": "2.0", ');
      // Fixed wait (guess): for the server to have the part of the request that was sent. Cut before that, the request tries less than it is meant to, and the test could pass without it.
      await new Promise((done) => setTimeout(done, 20));
      cut.destroy();
    }
    // Fixed wait (nothing): for the server to have logged a fault, had it been going to. One logged later than this is passed over.
    await new Promise((done) => setTimeout(done, 300));
    // Going away is not a fault: there is nobody to answer, and nothing to put right.
    expect(it.faults.slice(faultsBefore)).toEqual([]);
    expect((await call(it.client, 'list_lessons')).isError).toBeFalsy();
  });

  test('listens on this Mac alone, and answers no page from another site', async () => {
    expect(new URL(it.server.url).hostname).toBe('127.0.0.1');
    const statusFor = (headers: Record<string, string>): Promise<number> =>
      new Promise((done, failed) => {
        const url = new URL(it.server.url);
        const asked = request({ host: url.hostname, port: url.port, path: url.pathname, method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers } }, (answer) => {
          answer.resume();
          done(answer.statusCode ?? 0);
        });
        asked.on('error', failed);
        asked.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }));
      });
    // A page in a browser on this Mac can send to it: from another site, it is turned away.
    expect(await statusFor({ origin: 'https://somewhere.example' })).toBe(403);
    // And a name that leads here from elsewhere, as a rebinding of a site's name would.
    expect(await statusFor({ host: 'somewhere.example' })).toBe(403);
  });
});

test('a call that runs past its time is stopped, its engine replaced, and the next request answered', async () => {
  // It sits through the four seconds a call may take, and two engines are started, each with a Chrome of its own: ten seconds on an idle Mac, and several times that on a busy one.
  test.setTimeout(90_000);
  const it = await serve({ callSeconds: 4 });
  try {
    const id = await idOf(it.client, 'All Objects.op');
    const [chrome] = it.engineChromes();
    // Stopped, Chrome answers nothing, as one that hangs does.
    process.kill(chrome!, 'SIGSTOP');
    const started = Date.now();
    expectRefused(await call(it.client, 'describe_lesson', { lesson: id }), 'This took longer than 4 seconds, so it was stopped.');
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(valueOf<{ lesson: LessonDescription }>(await call(it.client, 'describe_lesson', { lesson: id })).lesson.title).toBe('All Objects');
    // The hung Chrome has been ended.
    await expect.poll(() => isRunning(chrome!), { timeout: 15_000 }).toBe(false);
    expect(it.faults.join('\n')).toContain('took longer than 4 seconds');
  } finally {
    for (const pid of it.engineChromes()) process.kill(pid, 'SIGCONT');
    await it.client.close();
    await it.server.close();
    rmSync(it.place, { recursive: true, force: true });
  }
});

test('a call whose Chrome stops answering part way through is stopped, its engine replaced, and the next request answered', async () => {
  // As the test before: the four seconds a call may take, and two engines started.
  test.setTimeout(90_000);
  const before = chromesStartedBy(process.pid);
  let freezing = true;
  // The engine as ever, but for one call, in which Chrome is stopped once the page is open and the lesson
  // open in it: what was asked of the engine is under way, and what it asks of Chrome next is never answered.
  const freezesOnce = async (): Promise<Engine> => {
    const engine = await startEngine({ endsOnSignal: false });
    return {
      ...engine,
      withLesson: (lesson, density, use) =>
        engine.withLesson(lesson, density, (opened) => {
          if (freezing) {
            freezing = false;
            for (const pid of chromesStartedBy(process.pid).filter((each) => !before.includes(each))) process.kill(pid, 'SIGSTOP');
          }
          return use(opened);
        }),
    };
  };
  const it = await serve({ callSeconds: 4 }, freezesOnce);
  try {
    const id = await idOf(it.client, 'All Objects.op');
    const [chrome] = it.engineChromes();
    const started = Date.now();
    expectRefused(await call(it.client, 'draw_pages', { lesson: id, pages: [1, 2] }), 'This took longer than 4 seconds, so it was stopped.');
    expect(freezing).toBe(false);
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(picturesIn(await call(it.client, 'draw_pages', { lesson: id, pages: [1, 2] }))).toHaveLength(2);
    await expect.poll(() => isRunning(chrome!), { timeout: 15_000 }).toBe(false);
  } finally {
    for (const pid of it.engineChromes()) process.kill(pid, 'SIGCONT');
    await it.client.close();
    await it.server.close();
    rmSync(it.place, { recursive: true, force: true });
  }
});

test('saves no lesson larger than it may, in a change or a new one, and says so', async () => {
  const it = await serve({ lessonBytes: 200_000 });
  try {
    const id = await idOf(it.client, 'All Objects.op');
    const path = join(it.lessons, 'All Objects.op');
    const before = readFileSync(path);
    expect(before.length).toBeLessThan(200_000);
    // As one call can multiply what a lesson holds, as a step that copies objects run many times over does.
    // The words are letters at random, as a lesson's file is packed and words said over and over pack small.
    let seed = 7;
    const words = Array.from({ length: 40_000 }, () => String.fromCharCode(97 + ((seed = (seed * 48271) % 2147483647) % 26))).join('');
    const growing = (id: string) => [{ do: 'addText', at: [72, 60], words }, ...Array.from({ length: 12 }, () => ({ do: 'duplicateObjects', ids: [id] }))];
    const says = 'and at most 200000 bytes are saved, so nothing was saved. To make it smaller, draw fewer or shorter strokes, make fewer copies, put in less text, or make two lessons of it.';
    expectRefused(await call(it.client, 'create_lesson', { name: 'Huge.op', steps: growing('o1') }), says);
    expect(readdirSync(it.lessons)).not.toContain('Huge.op');
    // Tried, they are not refused: nothing is saved.
    const tried = valueOf<{ steps: Array<{ id?: string }>; revision: string }>(await call(it.client, 'try_steps', { lesson: id, steps: growing('o1').slice(0, 1) }));
    expectRefused(await call(it.client, 'change_lesson', { lesson: id, revision: tried.revision, steps: growing(tried.steps[0]!.id!) }), says);
    expect(readFileSync(path)).toEqual(before);
    expect(readFileSync(it.changes, 'utf8')).toBe('');
  } finally {
    await it.client.close();
    await it.server.close();
    rmSync(it.place, { recursive: true, force: true });
  }
});

test('holds no more connections than it may, and lets no request take longer to come than it may', async () => {
  // It waits for the server to let go of what was too long coming, which is given ten seconds of its own below, after an engine is started.
  test.setTimeout(60_000);
  const it = await serve({ connections: 4, sendingSeconds: 2 });
  const url = new URL(it.server.url);
  const sockets: Socket[] = [];
  try {
    // Each opened and sent only the start of a request, as many as a slow sender might hold open.
    const answers: string[] = [];
    for (let count = 0; count < 8; count += 1) {
      const socket = connectTo(Number(url.port), '127.0.0.1');
      socket.on('error', () => undefined);
      let answer = '';
      socket.on('data', (chunk: Buffer) => (answer += chunk.toString()));
      socket.on('close', () => answers.push(answer));
      socket.write(`POST ${url.pathname} HTTP/1.1\r\nHost: ${url.host}\r\nContent-Type: application/json\r\nContent-Length: 1000\r\n\r\n{"jsonrpc"`);
      sockets.push(socket);
      // Fixed wait (guess): for the server to take each connection in the order they were opened. Later than this, the test fails with the server not at fault.
      await new Promise((done) => setTimeout(done, 50));
    }
    // Those past the most it holds are answered there and then, in plain words.
    await expect.poll(() => answers.filter((answer) => answer.includes('The server has as many connections open as it may')).length).toBeGreaterThanOrEqual(4);
    expect(answers.every((answer) => answer.startsWith('HTTP/1.1 503'))).toBe(true);
    // And those it holds are let go once they have taken longer to come than they may.
    await expect.poll(() => answers.length, { timeout: 10_000 }).toBe(8);
    expect(answers.filter((answer) => answer.startsWith('HTTP/1.1 408')).length).toBeGreaterThanOrEqual(1);
    expect(it.faults).toEqual([]);
    // With them gone, it is good for the next.
    expect((await call(it.client, 'list_lessons')).isError).toBeFalsy();
  } finally {
    for (const socket of sockets) socket.destroy();
    await it.client.close();
    await it.server.close();
    rmSync(it.place, { recursive: true, force: true });
  }
});

test('lets no more wait than may, and does not do what was asked by a caller who has gone before its turn came', async () => {
  // It sits through the four seconds a call may take at an engine that hangs, and a second engine is started for the call after.
  test.setTimeout(90_000);
  const it = await serve({ callSeconds: 4, waiting: 1 });
  const other = await connect(it.server);
  try {
    const id = await idOf(it.client, 'All Objects.op');
    const before = readFileSync(join(it.lessons, 'All Objects.op'));
    const revision = await revisionOf(it.client, id);
    const [chrome] = it.engineChromes();
    process.kill(chrome!, 'SIGSTOP');
    // One at the engine, which hangs there, and one waiting behind it, whose caller gives up and goes,
    // closing its connection, as a client that is ended does.
    // It has its turn once it reads the lesson, which it does before it asks the engine anything.
    const atItsTurn = new Promise<void>((come) => (it.store.afterRead = () => come()));
    const hung = call(it.client, 'describe_lesson', { lesson: id });
    await atItsTurn;
    it.store.afterRead = null;
    const url = new URL(it.server.url);
    const given = request({ host: url.hostname, port: url.port, path: url.pathname, method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' } });
    given.on('error', () => undefined);
    given.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'change_lesson', arguments: { lesson: id, revision, steps: [{ do: 'addBlankPage' }] } } }));
    // Fixed wait (guess): for the request to take its place in the queue. Later than this, the test fails with the server not at fault.
    await new Promise((done) => setTimeout(done, 500));
    // As many wait as may, so one more is refused there and then.
    expectRefused(await call(other, 'describe_lesson', { lesson: id }), '1 request is waiting already, which is as many as may wait at once: ask again in a while.');
    given.destroy();
    expectRefused(await hung, 'This took longer than 4 seconds, so it was stopped.');
    // The next is answered, by a new engine, and the change whose caller had gone was never made.
    expect(valueOf<{ lesson: LessonDescription }>(await call(it.client, 'describe_lesson', { lesson: id })).lesson.pages).toHaveLength(2);
    expect(readFileSync(join(it.lessons, 'All Objects.op'))).toEqual(before);
    expect(readFileSync(it.changes, 'utf8')).toBe('');
  } finally {
    for (const pid of it.engineChromes()) process.kill(pid, 'SIGCONT');
    await other.close();
    await it.client.close();
    await it.server.close();
    rmSync(it.place, { recursive: true, force: true });
  }
});

test('starts from the command line as Node runs it, serves a client, and on being told to stop ends with nothing left running', async () => {
  // The program's starting is given thirty seconds of its own below: it reads the steps with the TypeScript compiler and starts a Chrome.
  test.setTimeout(60_000);
  const place = makePlace();
  // As npm run mcp runs it: with its types stripped, which refuses what only a compiler could take.
  const server = spawn(process.execPath, ['mcp/main.ts', '--lessons', place.lessons, '--changes', place.changes, '--port', '0', '--max-pages', '2'], { cwd: root });
  let printed = '';
  let errors = '';
  server.stdout.on('data', (chunk: Buffer) => (printed += chunk.toString()));
  server.stderr.on('data', (chunk: Buffer) => (errors += chunk.toString()));
  const ended = new Promise<number | null>((done) => server.on('exit', (code) => done(code)));
  try {
    await expect.poll(() => /is at (http:\/\/127\.0\.0\.1:\d+\/mcp)/.exec(printed)?.[1], { timeout: 30_000, message: errors }).toBeTruthy();
    const url = /is at (http:\/\/127\.0\.0\.1:\d+\/mcp)/.exec(printed)![1]!;
    expect(printed).toContain(`keeping the lessons in ${place.lessons}`);
    expect(printed).toContain('It has no sign-in');
    const client = new Client({ name: 'openpresent-tests', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(url)));
    const made = valueOf<{ id: string }>(await call(client, 'create_lesson', { name: 'Waves.op', steps: [{ do: 'addText', at: [72, 60], words: 'Waves' }, { do: 'addBlankPage' }, { do: 'addBlankPage' }] }));
    // The limits are the ones it was given.
    expectRefused(await call(client, 'draw_pages', { lesson: made.id }), 'at most 2 are drawn in one call');
    expect(picturesIn(await call(client, 'draw_pages', { lesson: made.id, pages: [1] }))).toHaveLength(1);
    await client.close();
    const chromes = chromesStartedBy(server.pid!);
    expect(chromes).toHaveLength(1);
    server.kill('SIGTERM');
    expect(await ended).toBe(0);
    expect(printed).toContain('Stopped.');
    expect(errors).toBe('');
    expect(isRunning(chromes[0]!)).toBe(false);
    expect(linesOf(place.changes).map((entry) => entry.tool)).toEqual(['create_lesson']);
  } finally {
    if (server.exitCode === null) server.kill('SIGKILL');
    rmSync(place.place, { recursive: true, force: true });
  }
});

/** The server, run as npm run mcp runs it, on a new place: what it prints, and when it ends. */
async function startProgram(...options: string[]) {
  const place = makePlace();
  const program = spawn(process.execPath, ['mcp/main.ts', '--lessons', place.lessons, '--changes', place.changes, '--port', '0', ...options], { cwd: root });
  const said = { printed: '', errors: '' };
  program.stdout.on('data', (chunk: Buffer) => (said.printed += chunk.toString()));
  program.stderr.on('data', (chunk: Buffer) => (said.errors += chunk.toString()));
  const ended = new Promise<number | null>((done) => program.on('exit', (code) => done(code)));
  await expect.poll(() => /is at (http:\/\/127\.0\.0\.1:\d+\/mcp)/.exec(said.printed)?.[1], { timeout: 30_000, message: said.errors }).toBeTruthy();
  const url = new URL(/is at (http:\/\/127\.0\.0\.1:\d+\/mcp)/.exec(said.printed)![1]!);
  const client = new Client({ name: 'openpresent-tests', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(url));
  const done = (): void => {
    if (program.exitCode === null && program.signalCode === null) program.kill('SIGKILL');
    for (const pid of chromesStartedBy(program.pid!)) process.kill(pid, 'SIGKILL');
    rmSync(place.place, { recursive: true, force: true });
  };
  return { place, program, said, ended, url, client, done };
}

test.describe('told to stop', () => {
  // Each starts the program, which is given thirty seconds for it, and most then sit through the four seconds a call may take and the closing of a Chrome that hangs.
  test.setTimeout(90_000);

  test('refuses what is still being sent when it is told to stop, does nothing of it, and ends', async () => {
    const it = await startProgram();
    try {
      valueOf(await call(it.client, 'create_lesson', { name: 'Waves.op', steps: [{ do: 'addText', at: [72, 60], words: 'Waves' }] }));
      const [chrome] = chromesStartedBy(it.program.pid!);
      // A request of which only the start has come when the server is told to stop, as a slow line or a tunnel would bring it.
      const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'create_lesson', arguments: { name: 'Late.op', steps: [] } } });
      const late = request({ host: it.url.hostname, port: it.url.port, path: it.url.pathname, method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'content-length': Buffer.byteLength(body) } });
      const answered = new Promise<{ status: number; text: string }>((done, failed) => {
        late.on('response', (answer) => {
          let text = '';
          answer.on('data', (chunk: Buffer) => (text += chunk.toString()));
          answer.on('end', () => done({ status: answer.statusCode ?? 0, text }));
        });
        late.on('error', failed);
      });
      late.write(body.slice(0, 20));
      // Fixed wait (guess): for the first of the request to reach the server, which says nothing as it comes. Later than this, the test fails with the server not at fault.
      await new Promise((done) => setTimeout(done, 300));
      it.program.kill('SIGTERM');
      await expect.poll(() => it.said.printed).toContain('Stopping');
      late.end(body.slice(20));
      const { status, text } = await answered;
      expect(status).toBe(503);
      expect(text).toContain('The server is stopping, so this was not done.');
      expect(await it.ended).toBe(0);
      expect(it.said.printed.trimEnd().endsWith('Stopped.')).toBe(true);
      expect(it.said.errors).toBe('');
      expect(readdirSync(it.place.lessons)).not.toContain('Late.op');
      expect(linesOf(it.place.changes).map((entry) => entry.name)).toEqual(['Waves.op']);
      expect(isRunning(chrome!)).toBe(false);
    } finally {
      it.done();
    }
  });

  test('finishes the call under way, takes no other, and ends', async () => {
    const it = await startProgram('--max-seconds', '4');
    try {
      const id = await idOf(it.client, 'All Objects.op');
      const [chrome] = chromesStartedBy(it.program.pid!);
      process.kill(chrome!, 'SIGSTOP');
      const underWay = call(it.client, 'describe_lesson', { lesson: id });
      // Fixed wait (guess): for the call to reach the server and be under way. Later than this, the test fails with the server not at fault.
      await new Promise((done) => setTimeout(done, 300));
      it.program.kill('SIGTERM');
      await expect.poll(() => it.said.printed).toContain('Stopping');
      // Fixed wait (guess): for the server, which has said it is stopping, to be refusing what comes. This test passes whether a late call is refused by the server or finds it gone.
      await new Promise((done) => setTimeout(done, 1000));
      // Sent once stopping has begun: refused, on whatever connection it comes.
      const late = await call(it.client, 'create_lesson', { name: 'Late.op', steps: [] }).then(
        (result) => textOf(result),
        (error: unknown) => String(error),
      );
      expect(late).toMatch(/The server is stopping, so this was not done\.|ECONNREFUSED|fetch failed/);
      expectRefused(await underWay, 'This took longer than 4 seconds, so it was stopped.');
      expect(await it.ended).toBe(0);
      expect(it.said.printed.trimEnd().endsWith('Stopped.')).toBe(true);
      expect(readdirSync(it.place.lessons)).not.toContain('Late.op');
      await expect.poll(() => isRunning(chrome!), { timeout: 15_000 }).toBe(false);
    } finally {
      it.done();
    }
  });

  test('finishes and saves the calls waiting their turn when it is told to stop', async () => {
    const it = await startProgram('--max-seconds', '4');
    try {
      const id = await idOf(it.client, 'All Objects.op');
      const [chrome] = chromesStartedBy(it.program.pid!);
      // One held up at a Chrome that has stopped answering, and two waiting behind it.
      process.kill(chrome!, 'SIGSTOP');
      const held = call(it.client, 'describe_lesson', { lesson: id });
      // Fixed wait (guess): for the call to reach the server and be held. Later than this, the test fails with the server not at fault.
      await new Promise((done) => setTimeout(done, 300));
      const waiting = ['First.op', 'Second.op'].map((name) => call(it.client, 'create_lesson', { name, steps: [{ do: 'addText', at: [72, 60], words: name }] }));
      // Fixed wait (guess): for the two calls to be waiting behind it. Later than this, the test fails with the server not at fault.
      await new Promise((done) => setTimeout(done, 300));
      it.program.kill('SIGTERM');
      expectRefused(await held, 'This took longer than 4 seconds, so it was stopped.');
      // Those taken are done, by a new engine, and saved, before it ends.
      for (const made of await Promise.all(waiting)) valueOf(made);
      expect(await it.ended).toBe(0);
      expect(it.said.printed.trimEnd().endsWith('Stopped.')).toBe(true);
      expect(readdirSync(it.place.lessons)).toEqual(expect.arrayContaining(['First.op', 'Second.op']));
      expect(linesOf(it.place.changes).map((entry) => entry.name).sort()).toEqual(['First.op', 'Second.op']);
      await expect.poll(() => isRunning(chrome!), { timeout: 10_000 }).toBe(false);
    } finally {
      it.done();
    }
  });

  test('told again while it is stopping, ends there and then, Chrome with it', async () => {
    const it = await startProgram();
    try {
      const id = await idOf(it.client, 'All Objects.op');
      const [chrome] = chromesStartedBy(it.program.pid!);
      process.kill(chrome!, 'SIGSTOP');
      void call(it.client, 'describe_lesson', { lesson: id }).catch(() => undefined);
      // Fixed wait (guess): for the call to reach the server before it is told to stop. If it came later the server would stop with nothing under way, and the test could pass without having tried what it is for.
      await new Promise((done) => setTimeout(done, 300));
      it.program.kill('SIGTERM');
      await expect.poll(() => it.said.printed).toContain('Stopping');
      const started = Date.now();
      it.program.kill('SIGTERM');
      expect(await it.ended).toBe(1);
      expect(Date.now() - started).toBeLessThan(10_000);
      expect(it.said.printed).toContain('Told again to stop: ending now, without finishing what is under way.');
      await expect.poll(() => isRunning(chrome!), { timeout: 10_000 }).toBe(false);
    } finally {
      it.done();
    }
  });
});
