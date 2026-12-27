/**
 * What the command line tool does, as functions to call: open a lesson to
 * check it, say what is in it and draw its pages, or build and change one
 * from a list of steps.
 *
 * It does none of the work itself. It opens the app's own editor and page
 * drawer on a bare page in a hidden copy of Chrome (cli/page.html, which
 * loads src/headless/main.ts) and asks that to do it. So what it reads,
 * writes and draws is exactly what the app would.
 *
 * Everything here takes and gives back bytes and values. It reads no file
 * and writes none, and is told no path: that is for whoever calls it, as
 * cli/op.ts does for the command line.
 *
 * It is here, beside the tool, and not in src/: it starts Vite's server and
 * Chrome, which nothing the app is built from may come to need.
 *
 * Node runs this file as it is, with its types stripped, as it does
 * cli/op.ts. So it uses nothing that needs compiling, and what it takes from
 * src/ is types alone, which are stripped with the rest.
 */
import { createServer as createHttpServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createServer } from 'vite';
import type { InlineConfig } from 'vite';
import type { Headless } from '../src/headless/api';
import type { LessonDescription, Step, StepResult } from '../src/headless/steps';

/**
 * Something whoever asked got wrong, to be said plainly without a stack
 * trace: what the page refuses is thrown as one, in the page's own words.
 * Anything else thrown is a fault.
 */
export class UsageError extends Error {}

/**
 * Something the page threw that it did not mean to: a fault, but the page's
 * alone. Each call has a page of its own, closed after it, so one of these
 * leaves the engine as fit as it was, and asking the same again of a new
 * engine would only meet it again. It says what the page said, all of it.
 */
export class PageFault extends Error {}

const root = fileURLToPath(new URL('..', import.meta.url));

/** Calls one of the functions the bare page offers, and gives back what it returns. */
type Call = <K extends keyof Headless>(name: K, ...args: Parameters<Headless[K]>) => Promise<Awaited<ReturnType<Headless[K]>>>;

/** The bare page, open in the hidden copy of Chrome: a way to call it, and the page itself to take pictures of. */
interface BarePage {
  call: Call;
  page: Page;
}

/** Bytes as text, which is how they cross to the bare page and back. */
const toBase64 = (bytes: Uint8Array): string => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
const toBytes = (text: string): Buffer => Buffer.from(text, 'base64');

/**
 * What a browser says when something thrown inside the page reaches here,
 * taken apart: the kind of error the page threw, or `null` if it is not
 * something the page threw, and what it said, with the wrapping taken off.
 */
function fromThePage(error: unknown): { kind: string | null; message: string } {
  const text = error instanceof Error ? error.message : String(error);
  const [, kind, message] = /^(?:page\.evaluate: (?:(\w*Error): )?)?(.*)/.exec(text)!;
  return { kind: kind ?? null, message: message! };
}

/** What went wrong, in a line, whether it was thrown inside the page or here. */
export const pageMessage = (error: unknown): string => fromThePage(error).message;

/**
 * The kinds of error the page throws for what it refuses: a lesson that will
 * not open, a step that cannot be done, a page that is not there. It words
 * each of those itself, as an `Error` or a `CommandError`
 * (src/headless/main.ts). Anything else it throws, it did not mean to.
 */
const REFUSALS: ReadonlyArray<string | null> = ['Error', 'CommandError'];

/** How a page is to be drawn. */
export interface HowToDraw {
  mode: 'prep' | 'teach';
  /** While teaching, the ids of the objects that have been tapped, in order. */
  tapped: string[];
  /** Where the edge of the revealer's cover is, in points down the page, or `null` with the revealer off. */
  cover: number | null;
  /** How wide the sheet is drawn, in CSS pixels, or `null` when the page area's size says. */
  width: number | null;
  /** How big the app's page area is, in CSS pixels, or `null` when a width was given. */
  area: [width: number, height: number] | null;
}

/** A lesson open on a page of its own, for as long as whoever asked for it is using it. */
export interface OpenedLesson {
  /** Anything that was wrong with the file but not fatal. */
  warnings: string[];
  /** True if the lesson was saved by a newer version, and so can be shown but not changed. */
  readOnly: boolean;
  /** What is in the lesson, with the box every object covers. */
  describe(): Promise<LessonDescription>;
  /** A picture of one page, counted from 1, as the bytes of a PNG file. */
  picture(number: number, how: HowToDraw): Promise<Buffer>;
  /** Where taps on these objects while teaching, in order, lead: see `Headless.afterTaps`. A tap that would do nothing is refused. */
  afterTaps(tapped: string[]): Promise<WhereTapsLed>;
}

/** Where taps led: the number of the page the last jump landed on, or `null` if none went anywhere, and the web addresses the app would have opened. */
export type WhereTapsLed = ReturnType<Headless['afterTaps']>;

/**
 * Where taps led, in words, for whoever asked for pages drawn after them: a
 * line for the page they end on, and a line for each web address, which the
 * tool never opens. Nothing, if the taps only showed and hid.
 */
export function whereTapsLed({ page, opens }: WhereTapsLed): string[] {
  return [
    ...(page === null ? [] : [`The taps end on page ${page}.`]),
    ...opens.map((address) => `In the app, a tap would have opened ${address} in a new tab. Nothing was opened here.`),
  ];
}

/**
 * The library folder, for steps that save items to it and place items from
 * it. It is asked only when the steps are about to be run, and only for the
 * files the steps name.
 */
export interface LibraryFolder {
  /** The names of the files in the folder. */
  fileNames(): string[];
  /** The bytes of one of those files. */
  read(fileName: string): Uint8Array;
}

/** A list of steps to run, and what to run them on. */
export interface RunRequest {
  steps: Step[];
  /**
   * What the steps start from: a lesson, as the bytes of a `.op` file, or a
   * PDF, which gives one page for each of its pages and names the lesson
   * until it is saved. Left out, they start from an empty lesson.
   */
  start?: { lesson: Uint8Array } | { pdf: Uint8Array; fileName: string };
  /** The picture files the steps add, by the names the steps call them. */
  pictures?: Record<string, Uint8Array>;
  /** The library folder. Left out, there is none, and a step that uses the library is refused. */
  library?: LibraryFolder;
  /** The name of the file the lesson is to be saved as, such as `Energy Transfer.op`, which titles it as the app's Save does. */
  saveAs: string;
}

/** What a run of steps came to. Nothing has been saved anywhere: the bytes are for whoever asked to keep or not. */
export interface RunOutcome {
  /** What each step did. */
  steps: StepResult[];
  /** What the lesson then holds. */
  lesson: LessonDescription;
  /** The lesson, as the bytes of a `.op` file. */
  saved: Buffer;
  /** The files that steps saved to the library, by their file names. Empty if none did. */
  savedToLibrary: Record<string, Buffer>;
}

/**
 * Vite's server and the hidden copy of Chrome, started once and good for any
 * number of calls, one after another. Each call has a page of its own, which
 * starts from an empty lesson and is closed when the call is over, however
 * it ended: nothing is carried from one call to the next. Whoever started
 * the engine closes it.
 */
export interface Engine {
  /**
   * Opens a lesson, from the bytes of a `.op` file, and hands it over to be
   * described and drawn. The lesson is closed when `use` is done.
   *
   * @param density the screen pixels to the CSS pixel, which decides how sharp a picture of a page is
   */
  withLesson<T>(lesson: Uint8Array, density: number, use: (opened: OpenedLesson) => Promise<T>): Promise<T>;
  /** Runs a list of steps, and gives back what each did and the lesson they made. */
  run(request: RunRequest): Promise<RunOutcome>;
  /** Closes Chrome, ending it if it does not answer, and the server. */
  close(): Promise<void>;
}

/** A picture of one page of the lesson the bare page has open. */
async function pictureOf({ call, page }: BarePage, number: number, how: HowToDraw): Promise<Buffer> {
  const size = how.area ? { area: how.area } : { width: how.width! };
  const show = (): Promise<unknown> => call('show', { page: number, mode: how.mode, ...size, tapped: how.tapped, ...(how.cover === null ? {} : { cover: how.cover }) });
  await show();
  if (how.area) {
    // Told the page area's size, the sheet is to be on the very pixels the app has it on. A sheet that
    // runs past the hidden window is scrolled into view for its picture, by an amount Chrome puts on
    // whole screen pixels, which moves a sheet that sits between them. So the window is made big enough
    // to hold all of it, and the page drawn again there.
    const stage = (await page.locator('#stage').boundingBox())!;
    const [width, height] = [Math.ceil(stage.x + stage.width), Math.ceil(stage.y + stage.height)];
    const window = page.viewportSize()!;
    if (width > window.width || height > window.height) {
      await page.setViewportSize({ width: Math.max(width, window.width), height: Math.max(height, window.height) });
      await show();
    }
  }
  return page.locator('.op-page').screenshot();
}

/** How long, in milliseconds, Chrome is given to close when asked before it is ended. */
const CHROME_CLOSES_WITHIN = 5_000;

/** Ends a process there and then, unless it has ended already. */
function endProcess(pid: number): void {
  try {
    process.kill(pid, 'SIGKILL');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
  }
}

/** How an engine is started. */
export interface EngineOptions {
  /**
   * Whether a signal to end the program, such as Control-C, closes Chrome and
   * ends the program there and then, which is Playwright's way and what the
   * command line tool wants. A program that closes the engine itself when it
   * is told to end, once it has finished what it was doing, says false. Chrome
   * is ended when the program ends either way.
   */
  endsOnSignal?: boolean;
}

/**
 * Has Vite serve the libraries the app uses as they are, and bundle none of them first.
 *
 * Left to itself Vite bundles them into one folder for the whole project, `node_modules/.vite/deps`, which every
 * engine and the app's own dev server would share. It throws that folder away and makes it again when it was
 * made under another `NODE_ENV`, as a run under the tests and one from a shell are. The Svelte plugin has it
 * thrown away when it reads its own record of the folder while another engine is half-way through writing it,
 * which it does at every start. So engines that started together threw away what each other's pages were
 * loading from: a page was slow to start, or never started.
 *
 * With nothing found by looking and nothing asked for, Vite bundles nothing, and no engine touches anything
 * another reads. Leaving Svelte out is what stops the Svelte plugin asking for its own. The one thing still
 * written is that plugin's record, in a folder of the engines' own, which nothing then acts on.
 */
const BUNDLES_NOTHING = {
  cacheDir: 'node_modules/.vite/engine',
  optimizeDeps: { noDiscovery: true, exclude: ['svelte'] },
  ssr: { optimizeDeps: { noDiscovery: true, exclude: ['svelte'] } },
} satisfies InlineConfig;

export async function startEngine({ endsOnSignal = true }: EngineOptions = {}): Promise<Engine> {
  // The page is served straight from the source by Vite, so it is never out of date. Vite is given a
  // server to work in rather than starting its own, because one it starts itself ends the program when
  // the program is told to end, or its input closes, before whoever started the engine can close it.
  const pages = createHttpServer();
  const server = await createServer({
    root,
    logLevel: 'silent',
    clearScreen: false,
    ...BUNDLES_NOTHING,
    server: { middlewareMode: true, hmr: { server: pages } },
  });
  pages.on('request', server.middlewares);
  const closeServer = async (): Promise<void> => {
    try {
      await server.close();
    } finally {
      pages.closeAllConnections();
      await new Promise<void>((closed) => pages.close(() => closed()));
    }
  };
  // Should the rest of the start fail, the server is closed again: left running, it would keep whoever started the engine from ending.
  const { port, browser, chrome } = await (async () => {
    await new Promise<void>((listening, failed) => {
      pages.once('error', failed);
      pages.listen(0, '127.0.0.1', () => listening());
    });
    const address = pages.address();
    if (!address || typeof address === 'string') throw new Error('The page could not be served.');
    // Chrome is launched, and told what to do down a pipe of its own, so that it listens nowhere: its way
    // in drives a browser, and any program on this Mac could reach whatever listens. Which process it is,
    // is asked of it now, while it answers, so that it can be ended when it has stopped: see close().
    const browser = await chromium.launch({ handleSIGINT: endsOnSignal, handleSIGTERM: endsOnSignal, handleSIGHUP: endsOnSignal });
    try {
      const session = await browser.newBrowserCDPSession();
      const { processInfo } = (await session.send('SystemInfo.getProcessInfo')) as { processInfo: Array<{ type: string; id: number }> };
      await session.detach();
      const chrome = processInfo.find((each) => each.type === 'browser')?.id;
      if (chrome === undefined) throw new Error('Chrome did not say which process it is.');
      return { port: address.port, browser, chrome };
    } catch (error) {
      await browser.close();
      throw error;
    }
  })().catch(async (error: unknown) => {
    await closeServer();
    throw error;
  });

  /** Opens the bare page for one call, hands it over, and closes it afterwards. */
  async function withPage<T>(density: number, use: (bare: BarePage) => Promise<T>): Promise<T> {
    // A page opened this way has a browser context to itself, which closes with it.
    const page = await browser.newPage({ deviceScaleFactor: density, viewport: { width: 1280, height: 900 } });
    try {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      await page.goto(`http://127.0.0.1:${port}/cli/page.html`);
      // The page is there once its own code has run, which Vite serves it piece by piece.
      await page.waitForFunction(() => 'openpresent' in globalThis, undefined, { timeout: 60_000 }).catch(() => {
        throw new Error(`The page did not start. ${problems.join(' ')}`);
      });

      const call: Call = (name, ...args) =>
        page
          .evaluate(
            ([method, given]) => (globalThis as unknown as { openpresent: Record<string, (...values: unknown[]) => unknown> }).openpresent[method]!(...given),
            [name, args] as const,
          )
          .catch((error: unknown) => {
            const { kind, message } = fromThePage(error);
            if (REFUSALS.includes(kind)) throw new UsageError(message);
            // What comes with no kind did not come from the page's own code: Chrome, or the way to it, went wrong.
            if (kind !== null) throw new PageFault(error instanceof Error ? error.message : String(error), { cause: error });
            throw error;
          }) as never;
      return await use({ call, page });
    } finally {
      await page.close();
    }
  }

  return {
    withLesson: (lesson, density, use) =>
      withPage(density, async (bare) => {
        const { warnings, readOnly } = await bare.call('open', toBase64(lesson));
        return use({ warnings, readOnly, describe: () => bare.call('describe'), picture: (number, how) => pictureOf(bare, number, how), afterTaps: (tapped) => bare.call('afterTaps', tapped) });
      }),

    // The lesson is always built on a page at one screen pixel to the CSS
    // pixel, so that how sharp its pictures are to be can have no say in
    // what is saved.
    run: ({ steps, start, pictures = {}, library: folder, saveAs }) =>
      withPage(1, async ({ call }) => {
        if (start && 'lesson' in start) await call('open', toBase64(start.lesson));
        else if (start) await call('createFromPdf', toBase64(start.pdf), start.fileName);
        else await call('create');
        // The library items the steps name, read from the library folder, each once. Which file holds an
        // item of a name is for the page to say, as the app says it.
        let library: Record<string, string> | null = null;
        if (folder) {
          const inFolder = folder.fileNames();
          library = {};
          for (const step of steps) {
            if ((step?.do !== 'saveToLibrary' && step?.do !== 'placeFromLibrary') || typeof step.name !== 'string') continue;
            const fileName = await call('libraryFile', step.name, inFolder);
            if (fileName !== null && !(fileName in library)) library[fileName] = toBase64(folder.read(fileName));
          }
        }
        const given = Object.fromEntries(Object.entries(pictures).map(([name, bytes]) => [name, toBase64(bytes)]));
        const { results, saved: savedToLibrary } = await call('run', steps, given, library);
        const saved = await call('save', saveAs);
        return {
          steps: results,
          lesson: await call('describe'),
          saved: toBytes(saved),
          savedToLibrary: Object.fromEntries(Object.entries(savedToLibrary).map(([fileName, item]) => [fileName, toBytes(item)])),
        };
      }),

    async close() {
      // Chrome is asked to close, and ended if it has not within a few seconds: one that has stopped
      // answering never would. The server is closed whatever became of Chrome, as either left running
      // would keep whoever started the engine from ending.
      try {
        const closed = browser.close().then(
          () => true,
          () => false,
        );
        const inTime = await Promise.race([closed, new Promise<false>((done) => setTimeout(done, CHROME_CLOSES_WITHIN, false).unref())]);
        if (!inTime) endProcess(chrome);
      } finally {
        await closeServer();
      }
    },
  };
}
