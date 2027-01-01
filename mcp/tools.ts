/**
 * The tools the server offers Claude: list the lessons, describe one, draw
 * its pages, try steps, change a lesson and create one, and the list of the
 * steps there are. There is no tool for each thing a lesson can have done
 * to it: Claude sends a list of steps, as the command line tool takes, so a
 * step added to the app is offered here with no change.
 *
 * No tool takes a path: a lesson is named by the id the store gave out. No
 * tool deletes, moves or renames a lesson.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { fromJsonSchema } from '@modelcontextprotocol/server';
import type { CallToolResult, JsonSchemaType, McpServer, jsonSchemaValidator } from '@modelcontextprotocol/server';
import { UsageError, whereTapsLed } from '../cli/engine.ts';
import type { HowToDraw, OpenedLesson } from '../cli/engine.ts';
import type { Step } from '../src/headless/steps';
import { LESSON_EXTENSION } from '../src/model/file-name.ts';
import type { ChangeLog } from './change-log.ts';
import { inFull } from './error-text.ts';
import type { AskEngine, EngineKeeper } from './keeper.ts';
import { misfit, understood } from './shape.ts';
import type { Shape } from './shape.ts';
import type { OfferedSteps } from './steps.ts';
import { settle } from './outcome.ts';
import type { Outcome, Saving } from './outcome.ts';
import { Unavailable, notThatRevision } from './store.ts';
import type { LessonStore } from './store.ts';

/** How much the server takes on in one call. */
export interface Limits {
  /** The largest request, in bytes. */
  requestBytes: number;
  /** The most a list, or a set of fields, may have in it, anywhere in a request: a stroke's points among them. */
  listItems: number;
  /** The most steps in one call. */
  steps: number;
  /** The most pages drawn in one call. */
  pages: number;
  /** The largest lesson saved, in bytes. */
  lessonBytes: number;
  /** The most connections the server holds open at once. */
  connections: number;
  /** The longest a request may take to come, all of it, in seconds. */
  sendingSeconds: number;
  /** The most requests that may wait for their turn at once. */
  waiting: number;
  /** The most pixels drawn in one call, in millions, for all its pictures together. */
  megapixels: number;
  /** The longest a call may take at the engine, in seconds, from when its turn comes. */
  callSeconds: number;
}

/** What the tools work with. */
export interface Workings {
  store: LessonStore;
  keeper: EngineKeeper;
  steps: OfferedSteps;
  changes: ChangeLog;
  limits: Limits;
  /** Logs a fault, with all that is known of it, where whoever runs the server can read it. */
  logFault: (line: string) => void;
  /** Aborted when the connection of the request being served closes before it is answered: whoever asked has gone. */
  gone?: AbortSignal;
}

/** What the server says of a fault of its own, which tells it from a refusal. */
const FAULT = 'The server went wrong: this is a fault of its own, and not of what was asked.';

/**
 * Checks what a tool is sent against the shape the tool says it takes, in
 * the words `misfit` gives. The MCP library asks it before a tool is called,
 * and tells the caller what it says.
 */
const checker: jsonSchemaValidator = {
  getValidator: <T>(schema: JsonSchemaType) => {
    const shape = understood(schema as Shape);
    return (input: unknown) => {
      const wrong = misfit(shape, input, '');
      return wrong === null ? { valid: true as const, data: input as T, errorMessage: undefined } : { valid: false as const, data: undefined, errorMessage: wrong };
    };
  },
};

const object = (properties: Record<string, Shape>, required: string[] = []): Shape => ({ type: 'object', properties, required, additionalProperties: false });

const LESSON: Shape = { type: 'string', maxLength: 200, description: 'The id of a lesson, as list_lessons gives it.' };
const LESSON_OBJECT: Shape = { type: 'string', maxLength: 200 };
const REVISION: Shape = {
  type: 'string',
  minLength: 1,
  maxLength: 200,
  description: 'Which version of the lesson the steps were written for, as describe_lesson, draw_pages or try_steps gave it. The change is saved only if the lesson is that version still.',
};

/** How wide a page is drawn, in CSS pixels, when it is not said. */
const DEFAULT_WIDTH = 612;

/** How pages are to be drawn: the choices the command line tool's draw has. */
function drawing(limits: Limits): Record<string, Shape> {
  return {
    pages: {
      type: 'array',
      items: { type: 'integer', minimum: 1 },
      minItems: 1,
      maxItems: limits.pages,
      uniqueItems: true,
      description: `Which pages, counting from 1. Left out, every page, for a lesson of no more than ${limits.pages}; or, after a tap that went to a page, the page the taps end on.`,
    },
    mode: { enum: ['prep', 'teach'], description: 'As the page is while preparing, the default, or while teaching. While teaching, what was moved in class is where it was moved to, and what starts hidden is not shown.' },
    // Every picture's caption names each tap, so the taps are bounded as what is said again with each page.
    tapped: { type: 'array', items: LESSON_OBJECT, maxItems: 100, description:
        'While teaching, the ids of the objects that have been tapped, in order: the page is drawn as the taps leave it. A tap that goes to a page is followed, and the page the taps end on is said. A tap that opens a web link opens nothing here: the address it would open is said.',
    },
    cover: { type: 'number', minimum: 0, description: 'While teaching, with the revealer on: how far down the page its cover has been pulled, in points. 0 covers the whole page.' },
    width: { type: 'number', minimum: 1, maximum: 2000, description: `How wide the page is drawn, in CSS pixels: ${DEFAULT_WIDTH} if neither this nor area is given.` },
    area: {
      type: 'array',
      prefixItems: [
        { type: 'number', minimum: 1, maximum: 4000 },
        { type: 'number', minimum: 1, maximum: 4000 },
      ],
      minItems: 2,
      maxItems: 2,
      'x-names': ['width', 'height'],
      description: "In place of width: how big the app's page area is, in CSS pixels. The page is then drawn the size and in the place the app has it in an area that size.",
    },
    density: { type: 'number', minimum: 0.5, maximum: 3, description: 'Screen pixels to the CSS pixel, which decides how sharp the pictures are: 1 if not given.' },
  };
}

interface Drawing {
  pages?: number[];
  mode?: 'prep' | 'teach';
  tapped?: string[];
  cover?: number;
  width?: number;
  area?: [number, number];
  density?: number;
}

function stepsShape(limits: Limits, fewest: number): Shape {
  return {
    type: 'array',
    // Each step is checked by the server itself, which can say which step is wrong and how.
    items: { description: 'A step: {"do": "<name of the step>", ...its fields}, as list_steps sets them out.' },
    minItems: fewest,
    maxItems: limits.steps,
    description: 'The steps, in order. list_steps gives every step and its fields.',
  };
}

/** Whether two lessons are the same bytes, asked of them as they lie: no copy is made, as each may be as large as the server saves. */
const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(b);

const json = (value: unknown): CallToolResult['content'][number] => ({ type: 'text', text: JSON.stringify(value) });
const refused = (words: string): CallToolResult => ({ isError: true, content: [{ type: 'text', text: words }] });

/** How a page was drawn, in words, so that two pictures of one page can be told apart. */
function asDrawn(how: HowToDraw): string {
  const taps = how.tapped.length === 0 ? '' : `, after ${how.tapped.length === 1 ? `${how.tapped[0]} was` : `${how.tapped.slice(0, -1).join(', ')} and ${how.tapped.at(-1)} were`} tapped`;
  const cover = how.cover === null ? '' : `, with the revealer's cover pulled ${how.cover} points down`;
  return `as it is while ${how.mode === 'teach' ? 'teaching' : 'preparing'}${taps}${cover}`;
}

/**
 * How many pixels a page's picture has at most, drawn as asked: drawn to a
 * width, its own shape that wide; drawn in an area, the area, as the page is
 * drawn within it. A picture takes room for every pixel while it is made,
 * and longer to make the more it has.
 */
function pixelsOf(size: readonly [width: number, height: number], asked: Drawing): number {
  const density = asked.density ?? 1;
  if (asked.area) return asked.area[0] * asked.area[1] * density * density;
  const width = asked.width ?? DEFAULT_WIDTH;
  return width * density * ((width * size[1]) / size[0]) * density;
}

/** Pictures of pages of an open lesson, each after a line that says which page it is and how it is drawn. */
async function picturesOf(lesson: OpenedLesson, asked: Drawing, limits: Limits): Promise<CallToolResult['content']> {
  const { pages } = await lesson.describe();
  // Taps that would do nothing are refused here, before anything is drawn.
  // Asked for while preparing, taps are left for the engine to refuse as such.
  const led = await lesson.afterTaps(asked.mode === 'teach' ? (asked.tapped ?? []) : []);
  const numbers = asked.pages ?? (led.page === null ? pages.map((page) => page.number) : [led.page]);
  if (numbers.length > limits.pages && !asked.pages) {
    throw new UsageError(`The lesson has ${pages.length} pages, and at most ${limits.pages} are drawn in one call: say which, with "pages".`);
  }
  // A page that is not there is left for the engine to refuse, in its own words.
  const drawn = pages.filter((page) => numbers.includes(page.number));
  const pixels = drawn.reduce((total, page) => total + pixelsOf(page.size, asked), 0);
  if (pixels > limits.megapixels * 1_000_000) {
    throw new UsageError(
      `Drawn so, the pictures would have ${Number((pixels / 1_000_000).toFixed(1))} million pixels between them, and at most ${limits.megapixels} million are drawn in one call: draw fewer pages, or draw them smaller or less sharp.`,
    );
  }
  const how: HowToDraw = {
    mode: asked.mode ?? 'prep',
    tapped: asked.tapped ?? [],
    cover: asked.cover ?? null,
    width: asked.area ? null : (asked.width ?? DEFAULT_WIDTH),
    area: asked.area ?? null,
  };
  const content: CallToolResult['content'] = whereTapsLed(led).map((text) => ({ type: 'text', text }));
  for (const number of numbers) {
    const picture = await lesson.picture(number, how);
    content.push({ type: 'text', text: `Page ${number}, ${asDrawn(how)}:` });
    content.push({ type: 'image', data: picture.toString('base64'), mimeType: 'image/png' });
  }
  return content;
}

/** Refuses what the engine would take a way that was not asked for. */
function checkDrawing(asked: Drawing): void {
  // Given both, the engine would draw to the area and say nothing of the width.
  if (asked.width !== undefined && asked.area !== undefined) throw new UsageError('Give width or area, not both.');
}

export function addTools(server: McpServer, { store, keeper, steps, changes, limits, logFault, gone }: Workings): void {
  /** What a fault is told as, once it is logged with all that is known of it. */
  function fault(tool: string, error: unknown): string {
    const reference = randomUUID().slice(0, 8);
    logFault(`Fault ${reference} in ${tool}: ${inFull(error)}`);
    return `${FAULT} It is logged as ${reference} on the Mac the server runs on.`;
  }

  /** What a refusal is told as: in its own words and, if more is known of it than the caller is to be told, a reference to where that is logged. */
  function refusal(tool: string, error: UsageError): string {
    if (!(error instanceof Unavailable)) return error.message;
    const reference = randomUUID().slice(0, 8);
    logFault(`Refusal ${reference} in ${tool}: ${error.detail}`);
    return `${error.message} What is known of it is logged as ${reference} on the Mac the server runs on.`;
  }

  /**
   * Refuses to save a lesson larger than the server saves. One call can make a lesson many times what it
   * was, and one too large could not be opened again within the time a call has.
   */
  function fitToSave(bytes: Uint8Array): void {
    if (bytes.byteLength > limits.lessonBytes) {
      throw new UsageError(
        `Saved, the lesson would be ${bytes.byteLength} bytes, and at most ${limits.lessonBytes} bytes are saved, so nothing was saved. To make it smaller, draw fewer or shorter strokes, make fewer copies, put in less text, or make two lessons of it.`,
      );
    }
  }

  /** The pages of a lesson, as these bytes have it, drawn as asked. */
  function drawn(bytes: Uint8Array, asked: Drawing, ask: AskEngine): Promise<CallToolResult['content']> {
    return ask((engine) => engine.withLesson(bytes, asked.density ?? 1, (lesson) => picturesOf(lesson, asked, limits)));
  }

  /** Registers a tool whose work waits its turn, and tells what the caller got wrong from a fault. */
  function tool<A>(
    name: string,
    about: { description: string; readOnly: boolean },
    input: Shape,
    work: (args: A, ask: AskEngine) => Promise<CallToolResult>,
  ): void {
    server.registerTool(
      name,
      {
        // No title: Cloudflare's MCP portal, which claude.ai reaches the server through, has been found to
        // fail to sync a server whose tools carry more than these (see the README). The description says it.
        description: about.description,
        inputSchema: fromJsonSchema<A>(understood(input) as JsonSchemaType, checker),
        annotations: { readOnlyHint: about.readOnly, destructiveHint: false, idempotentHint: about.readOnly, openWorldHint: false },
      },
      async (args: A, ctx) => {
        try {
          // Whoever asked has gone when the connection closes, or when the request is cancelled.
          return await keeper.turn((ask) => work(args, ask), gone ? AbortSignal.any([gone, ctx.mcpReq.signal]) : ctx.mcpReq.signal);
        } catch (error) {
          return refused(error instanceof UsageError ? refusal(name, error) : fault(name, error));
        }
      },
    );
  }

  /**
   * After a lesson is sent to be saved, the change is logged as the outcome
   * says (see loggedAs), and the caller told: a lesson not saved, or not
   * known to be, is refused in plain words, after it is logged. One saved has
   * its pages drawn, if asked. Neither the log nor the drawing can cost a
   * change that is saved already: what went wrong is said beside it.
   */
  async function afterSaving(name: Saving, outcome: Outcome, steps: Step[], bytes: Uint8Array, asked: Drawing | undefined, ask: AskEngine): Promise<{ saved: Awaited<ReturnType<typeof settle>>['saved']; notes: CallToolResult['content'] }> {
    // Refused, as it was not saved or is not known to be: logged first, as one not known may have been.
    const { saved, unlogged } = await settle(name, outcome, (marked) =>
      changes.record({ tool: name, store: store.where, lesson: outcome.id, name: outcome.name, steps, ...(marked ? { saved: marked } : {}) }),
    );
    // What the store said of the saving comes first: it is of the saving itself.
    const notes: CallToolResult['content'] = saved.note ? [{ type: 'text', text: saved.note }] : [];
    if (unlogged !== null) notes.push({ type: 'text', text: `The lesson was saved, but the change could not be logged. ${fault(name, unlogged)}` });
    if (asked) {
      try {
        notes.push(...(await drawn(bytes, asked, ask)));
      } catch (error) {
        notes.push({ type: 'text', text: `The lesson was saved, but its pages were not drawn. ${error instanceof UsageError ? refusal(name, error) : fault(name, error)}` });
      }
    }
    return { saved, notes };
  }

  tool<Record<string, never>>(
    'list_lessons',
    { description: 'The lessons there are, each with the id the other tools know it by and the name of its file.', readOnly: true },
    object({}),
    async () => ({ content: [json({ lessons: await store.list() })] }),
  );

  tool<{ lesson: string }>(
    'describe_lesson',
    {
      description:
        'What is in a lesson: its title, and each page with every object on it, its id, kind, layer and the box it covers in points, how far it was moved in class, its group, what it shows or hides when tapped, whether it is locked or starts hidden, and for a text box which marks (bold, italic, underline, sub, super) some of its words have, as marksOnWords: which words is seen with draw_pages; and the web links on its words, as wordLinks, each with its words and the address a tap on them opens while teaching, in place of what a tap on the box does. No step puts a link on words or takes one off: that is done in the app. editText keeps them, and words put inside a link become part of it. And the words of a text box that have a color of their own, as wordColors, each with its words and its color; the rest are the color of the box. No step colors some words and not others: that is done in the app. editText keeps the colors on the words they were on, and a color given to the whole box, by restyleText or editText, takes them off. readOnly is true for a lesson saved by a newer version, which can be shown but not changed. revision is which version of the lesson this is, which change_lesson is to be given.',
      readOnly: true,
    },
    object({ lesson: LESSON }, ['lesson']),
    async ({ lesson: id }, ask) => {
      const { bytes, revision } = await store.read(id);
      const described = await ask((engine) => engine.withLesson(bytes, 1, async (lesson) => ({ lesson: await lesson.describe(), readOnly: lesson.readOnly, warnings: lesson.warnings })));
      return { content: [json({ ...described, revision })] };
    },
  );

  tool<{ lesson: string } & Drawing>(
    'draw_pages',
    {
      description:
        'Pictures of pages of a lesson, as the app shows them while preparing or while teaching: after objects have been tapped, with the revealer pulled part way, and the size asked. Says first which version of the lesson they are of, its revision.',
      readOnly: true,
    },
    object({ lesson: LESSON, ...drawing(limits) }, ['lesson']),
    async ({ lesson: id, ...asked }, ask) => {
      checkDrawing(asked);
      const { bytes, revision } = await store.read(id);
      return { content: [json({ revision }), ...(await drawn(bytes, asked, ask))] };
    },
  );

  const draw: Shape = { ...object(drawing(limits)), description: 'To have the pages drawn afterwards, as draw_pages draws them, say how: {} for every page as it is while preparing.' };

  tool<{ steps: unknown[]; lesson?: string; draw?: Drawing }>(
    'try_steps',
    {
      description:
        'Runs a list of steps on a lesson, or on an empty one, and says what each did and what the lesson then holds, and can draw its pages. Nothing is saved: this is for trying steps out before change_lesson or create_lesson. Tried on a lesson, it says which version of the lesson they were tried on, its revision. list_steps gives the steps there are.',
      readOnly: true,
    },
    object({ steps: stepsShape(limits, 0), lesson: { ...LESSON, description: 'The id of the lesson to start from, as list_lessons gives it. Left out, the steps start from an empty lesson.' }, draw }, ['steps']),
    async ({ steps: given, lesson: id, draw: asked }, ask) => {
      const checked = steps.check(given);
      if (asked) checkDrawing(asked);
      const start = id === undefined ? null : await store.read(id);
      // A file name that is nothing but the ending titles a lesson as the app titles one with no name.
      const outcome = await ask((engine) => engine.run({ steps: checked, ...(start ? { start: { lesson: start.bytes } } : {}), saveAs: start?.name ?? LESSON_EXTENSION }));
      const pictures = asked ? await drawn(outcome.saved, asked, ask) : [];
      // Tried on a lesson, which version of it they were tried on, so that they can be saved to the same.
      return { content: [json({ steps: outcome.steps, lesson: outcome.lesson, ...(start ? { revision: start.revision } : {}) }), ...pictures] };
    },
  );

  tool<{ lesson: string; revision: string; steps: unknown[]; draw?: Drawing }>(
    'change_lesson',
    {
      description:
        'Runs a list of steps on a lesson and saves it. If a step cannot be done, nothing is saved. Nor is anything saved unless the lesson is still the revision given, as it was when the steps were written: if it has changed since, describe it again and work from what it holds then. Says what each step did, what the lesson then holds and its new revision, and can draw its pages. list_steps gives the steps there are.',
      readOnly: false,
    },
    object({ lesson: LESSON, revision: REVISION, steps: stepsShape(limits, 1), draw }, ['lesson', 'revision', 'steps']),
    async ({ lesson: id, revision, steps: given, draw: asked }, ask) => {
      const checked = steps.check(given);
      if (asked) checkDrawing(asked);
      const read = await store.read(id);
      // Refused now, rather than once the steps have been run for nothing: the store refuses it all the same,
      // and also when the lesson changes while they run.
      if (read.revision !== revision) throw notThatRevision(read.name, revision);
      const outcome = await ask((engine) => engine.run({ steps: checked, start: { lesson: read.bytes }, saveAs: read.name }));
      fitToSave(outcome.saved);
      // Steps that leave the lesson as it was have nothing to save: no store is asked, as one that was could not
      // always tell a save of the same bytes from none, and nothing is logged.
      if (sameBytes(outcome.saved, read.bytes)) {
        const notes: CallToolResult['content'] = [{ type: 'text', text: `The steps left ${read.name} as it was, so nothing was saved.` }];
        if (asked) notes.push(...(await drawn(outcome.saved, asked, ask)));
        return { content: [json({ id, name: read.name, revision, steps: outcome.steps, lesson: outcome.lesson }), ...notes] };
      }
      const { saved, notes } = await afterSaving('change_lesson', await store.replace(id, outcome.saved, revision), checked, outcome.saved, asked, ask);
      // The name the store gives once it is saved, as the lesson may have been renamed while the steps ran.
      return { content: [json({ id, name: saved.name, revision: saved.revision, steps: outcome.steps, lesson: outcome.lesson }), ...notes] };
    },
  );

  tool<{ name: string; steps: unknown[]; draw?: Drawing }>(
    'create_lesson',
    {
      description:
        'Makes a new lesson from a list of steps, starting from an empty one, and saves it under a name. It never writes over a lesson: a name that is taken is refused. Says what each step did and what the lesson holds, and can draw its pages. list_steps gives the steps there are.',
      readOnly: false,
    },
    object(
      {
        name: { type: 'string', maxLength: 255, description: `The name of the lesson's file, ending in ${LESSON_EXTENSION}, such as "Energy Transfer.op". The lesson is titled by the rest of it, as the app titles it.` },
        steps: stepsShape(limits, 0),
        draw,
      },
      ['name', 'steps'],
    ),
    async ({ name, steps: given, draw: asked }, ask) => {
      const checked = steps.check(given);
      if (asked) checkDrawing(asked);
      const outcome = await ask((engine) => engine.run({ steps: checked, saveAs: name }));
      fitToSave(outcome.saved);
      const { saved, notes } = await afterSaving('create_lesson', await store.create(name, outcome.saved), checked, outcome.saved, asked, ask);
      return { content: [json({ id: saved.id, name: saved.name, revision: saved.revision, steps: outcome.steps, lesson: outcome.lesson }), ...notes] };
    },
  );

  // The list is read when the server starts, and asks nothing of the lessons or the engine: it need not wait its turn.
  server.registerTool(
    'list_steps',
    {
      description: 'Every step that try_steps, change_lesson and create_lesson take, what each does, and its fields: read this before writing steps.',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => ({ content: [{ type: 'text', text: steps.reference }] }),
  );
}

