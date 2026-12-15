/**
 * OpenPresent from the command line: check a lesson, say what is in it, draw
 * its pages to pictures, or build and change one from a list of steps.
 *
 *   npm run op -- check lesson.op
 *   npm run op -- describe lesson.op
 *   npm run op -- draw lesson.op --page 1 --mode teach --tap o2 --out page-1.png
 *   npm run op -- draw lesson.op --page 1 --mode teach --cover 300 --out page-1.png
 *   npm run op -- draw lesson.op --page 2 --area 552x1356 --out page-2.png
 *   npm run op -- draw lesson.op --all --out pictures/
 *   npm run op -- run steps.json --pdf worksheet.pdf --out lesson.op --draw pictures/
 *   npm run op -- run steps.json --lesson lesson.op --library "Library folder" --out lesson.op
 *
 * It does none of the work itself. It opens the app's own editor and page
 * drawer on a bare page in a hidden copy of Chrome (cli/page.html, which
 * loads src/headless/main.ts) and asks that to do it. So what it reads,
 * writes and draws is exactly what the app would.
 *
 * This file is run by Node as it is, with its types stripped, so it uses
 * nothing that needs compiling.
 */
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createServer } from 'vite';
import type { Headless } from '../src/headless/api';
import type { Step } from '../src/headless/steps';
import { LESSON_EXTENSION, isLessonFileName } from '../src/model/file-name.ts';

const USAGE = `Usage:
  op check <lesson.op>
      Says whether the file is a lesson this version can open.
  op describe <lesson.op>
      Prints what is in the lesson: each page, each object and the box it covers.
  op draw <lesson.op> --out <picture.png> [--page 1] [how to draw]
      Draws one page to a picture, as the app shows it while preparing or teaching.
  op draw <lesson.op> --all --out <folder> [how to draw]
      Draws every page, to page-1.png, page-2.png and so on in the folder.
  op run <steps.json> --out <lesson.op> [--lesson <start.op> | --pdf <start.pdf>] [--library <folder>] [--draw <folder>] [how to draw]
      Runs a list of steps and saves the result. It starts from an empty lesson, from
      a lesson given, or from a PDF, which gives one page for each of its pages.
      The file's name must end in .op. The lesson is titled by the rest of it, as
      the app's Save titles it: Energy Transfer.op holds the lesson Energy Transfer.
      A picture that a step adds is read from the file the step names, looked
      for from the folder the list of steps is in.
      With --library, steps can save objects to that folder as library items and
      place items from it. An item is a lesson file of one page, named as the item is.
      Prints what each step did and what the lesson then holds.
      With --draw, it then draws every page into the folder, as draw --all does.

How to draw:
  --mode prep|teach   as the page is while preparing (the default) or while teaching
  --tap <id>          while teaching, a button that has been tapped. Give it once
                      for each tap, in order. The page is drawn as the taps leave it.
  --cover <points>    while teaching, with the revealer on: how far down the page
                      its cover has been pulled. 0 covers the whole page.
  --width 612         how wide the page is drawn, in CSS pixels
  --area 552x1356     in place of --width: how big the app's page area is, in CSS
                      pixels. The page is drawn the size and in the place the app
                      has it in a page area that size, which for a landscape page,
                      put in the middle of it, depends on how deep the area is.
  --density 2         screen pixels to the CSS pixel`;

/** Something the person running the tool got wrong, to be said plainly without a stack trace. */
class UsageError extends Error {}

const root = fileURLToPath(new URL('..', import.meta.url));

/** Calls one of the functions the bare page offers, and gives back what it returns. */
type Call = <K extends keyof Headless>(name: K, ...args: Parameters<Headless[K]>) => Promise<Awaited<ReturnType<Headless[K]>>>;

/** The bare page, open in the hidden copy of Chrome: a way to call it, and the page itself to take pictures of. */
interface BarePage {
  call: Call;
  page: Page;
}

/**
 * Starts the hidden copy of Chrome, hands over a way to open the bare page in
 * it, and closes everything afterwards.
 *
 * `open` takes the screen pixels to the CSS pixel, which decides how sharp a
 * picture of the page is. Each call gives a page of its own, starting from an
 * empty lesson.
 */
async function withChrome<T>(use: (open: (density: number) => Promise<BarePage>) => Promise<T>): Promise<T> {
  // The page is served straight from the source by Vite, so it is never out of date.
  const server = await createServer({ root, logLevel: 'silent', clearScreen: false, server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('The page could not be served.');

  const browser = await chromium.launch();
  try {
    return await use(async (density) => {
      const page = await browser.newPage({ deviceScaleFactor: density, viewport: { width: 1280, height: 900 } });
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      await page.goto(`http://127.0.0.1:${address.port}/cli/page.html`);
      // Vite may reload the page once while it gets its own house in order. Wait for the page to be there to stay.
      await page.waitForFunction(() => 'openpresent' in globalThis, undefined, { timeout: 60_000 }).catch(() => {
        throw new Error(`The page did not start. ${problems.join(' ')}`);
      });

      const call: Call = (name, ...args) =>
        page.evaluate(
          ([method, given]) => (globalThis as unknown as { openpresent: Record<string, (...values: unknown[]) => unknown> }).openpresent[method]!(...given),
          [name, args] as const,
        ) as never;
      return { call, page };
    });
  } finally {
    await browser.close();
    await server.close();
  }
}

/** For the commands that need the bare page once: opens it, hands it over, and closes everything afterwards. */
function withThePage<T>(density: number, use: (call: Call, page: Page) => Promise<T>): Promise<T> {
  return withChrome(async (open) => {
    const { call, page } = await open(density);
    return use(call, page);
  });
}

/** What a browser says when something thrown inside the page reaches here, with the wrapping taken off. */
function pageMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/^page\.evaluate: (\w*Error: )?/, '').split('\n')[0]!;
}

function readFile(path: string | undefined, what: string): Buffer {
  if (!path) throw new UsageError(`Say which ${what} to use.`);
  try {
    return readFileSync(path);
  } catch {
    throw new UsageError(`There is no ${what} at ${path}.`);
  }
}

function wholeNumber(text: string | undefined, fallback: number, what: string): number {
  if (text === undefined) return fallback;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) throw new UsageError(`${what} must be a number above 0.`);
  return value;
}

/** How pages are to be drawn, from the command line. */
interface HowToDraw {
  mode: 'prep' | 'teach';
  tapped: string[];
  /** Where the edge of the revealer's cover is, in points down the page, or `null` with the revealer off. */
  cover: number | null;
  /** How wide the sheet is drawn, in CSS pixels, or `null` when the page area's size says. */
  width: number | null;
  /** How big the app's page area is, in CSS pixels, or `null` when a width was given. */
  area: [width: number, height: number] | null;
  density: number;
}

function howToDraw(values: { mode?: string; tap?: string[]; cover?: string; width?: string; area?: string; density?: string }): HowToDraw {
  const mode = values.mode ?? 'prep';
  if (mode !== 'prep' && mode !== 'teach') throw new UsageError('--mode must be prep or teach.');
  const tapped = values.tap ?? [];
  if (mode === 'prep' && tapped.length > 0) throw new UsageError('--tap is for --mode teach: a button can only be tapped while teaching.');
  if (values.cover !== undefined && mode === 'prep') throw new UsageError('--cover is for --mode teach: the revealer covers a page only while teaching.');
  // Digits, with or without a decimal part, and nothing else. Left to itself
  // the language reads nothing at all, and a space, as 0, which would draw the
  // whole page covered without a word, and reads 0x1F as 31.
  if (values.cover !== undefined && !/^\d+(\.\d+)?$/.test(values.cover)) {
    throw new UsageError('--cover must be a number of points down the page, 0 or more, such as 300 or 412.5.');
  }
  const cover = values.cover === undefined ? null : Number(values.cover);
  if (values.area !== undefined && values.width !== undefined) throw new UsageError('Give --width or --area, not both.');
  const sides = values.area === undefined ? null : /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(values.area);
  if (values.area !== undefined && !(sides && Number(sides[1]) > 0 && Number(sides[2]) > 0)) {
    throw new UsageError('--area must be the width and height of the page area in CSS pixels, both above 0, such as 552x1356.');
  }
  const area: [number, number] | null = sides ? [Number(sides[1]), Number(sides[2])] : null;
  const width = area ? null : wholeNumber(values.width, 612, '--width');
  return { mode, tapped, cover, width, area, density: wholeNumber(values.density, 2, '--density') };
}

const whileWhat = (how: HowToDraw): string => (how.mode === 'teach' ? 'teaching' : 'preparing');

/**
 * The names of the files in the library folder. A folder that is not there
 * yet has none, and a step that saves to it makes it. But steps that begin
 * by placing an item need a folder to place it from: a path that leads
 * nowhere is then most likely mistyped, and is refused, so that it is not
 * reported as an item that is missing.
 */
function filesInLibrary(folder: string, steps: readonly Step[]): string[] {
  const found = statSync(folder, { throwIfNoEntry: false });
  if (found?.isDirectory()) return readdirSync(folder);
  const about = '--library names the folder the library is kept in.';
  if (found) throw new UsageError(`${folder} is not a folder. ${about}`);
  const first = steps.find((step) => step?.do === 'saveToLibrary' || step?.do === 'placeFromLibrary');
  if (first?.do === 'placeFromLibrary') throw new UsageError(`There is no folder at ${folder} to place an item from. ${about}`);
  return [];
}

/**
 * Writes several files so that they are all saved or none is. Each is
 * written whole beside where it goes, under a hidden name, and only when
 * every one has been written are they moved into place. A move takes the
 * place of what was there in one go, so a file that is being replaced is
 * the old one or the new one and never part of either. They are moved in
 * the order given.
 */
function saveTogether(files: ReadonlyArray<{ path: string; bytes: Buffer }>): void {
  const written: Array<{ beside: string; path: string }> = [];
  try {
    for (const { path, bytes } of files) {
      const beside = join(dirname(path), `.${basename(path)}.${process.pid}.saving`);
      written.push({ beside, path });
      try {
        writeFileSync(beside, bytes);
      } catch (error) {
        throw new UsageError(`Nothing was saved. ${path} could not be written: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } catch (error) {
    for (const { beside } of written) rmSync(beside, { force: true });
    throw error;
  }
  for (const { beside, path } of written) renameSync(beside, path);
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

/** Draws every page of the lesson the bare page has open into a folder, and says where each went. */
async function drawEveryPage(bare: BarePage, folder: string, how: HowToDraw): Promise<string[]> {
  mkdirSync(folder, { recursive: true });
  const { pages } = await bare.call('describe');
  const pictures: string[] = [];
  for (const { number } of pages) {
    const path = join(folder, `page-${number}.png`);
    writeFileSync(path, await pictureOf(bare, number, how));
    pictures.push(path);
  }
  return pictures;
}

const print = (value: unknown): void => console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2));

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      page: { type: 'string' },
      all: { type: 'boolean' },
      mode: { type: 'string' },
      tap: { type: 'string', multiple: true },
      cover: { type: 'string' },
      width: { type: 'string' },
      area: { type: 'string' },
      density: { type: 'string' },
      lesson: { type: 'string' },
      pdf: { type: 'string' },
      draw: { type: 'string' },
      library: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [command, file] = positionals;
  if (values.help || !command) return print(USAGE);

  switch (command) {
    case 'check': {
      const bytes = readFile(file, 'lesson');
      const { warnings, readOnly } = await withThePage(1, (call) => call('open', bytes.toString('base64')));
      for (const warning of warnings) print(`Warning: ${warning}`);
      print(readOnly ? 'This lesson was saved by a newer version. It can be shown but not changed.' : 'This is a lesson this version can open.');
      return;
    }

    case 'describe': {
      const bytes = readFile(file, 'lesson');
      const description = await withThePage(1, async (call) => {
        await call('open', bytes.toString('base64'));
        return call('describe');
      });
      return print(description);
    }

    case 'draw': {
      const bytes = readFile(file, 'lesson');
      const out = values.out;
      if (!out) throw new UsageError(values.all ? 'Say which folder to save the pictures in, with --out.' : 'Say where to save the picture, with --out.');
      if (values.all && values.page !== undefined) throw new UsageError('Give --page or --all, not both.');
      const how = howToDraw(values);

      if (values.all) {
        const pictures = await withThePage(how.density, async (call, page) => {
          await call('open', bytes.toString('base64'));
          return drawEveryPage({ call, page }, out, how);
        });
        return print(`Drew ${pictures.length === 1 ? 'the page' : `all ${pictures.length} pages`} as ${pictures.length === 1 ? 'it is' : 'they are'} while ${whileWhat(how)} to ${out}.`);
      }

      const number = wholeNumber(values.page, 1, '--page');
      const picture = await withThePage(how.density, async (call, page) => {
        await call('open', bytes.toString('base64'));
        return pictureOf({ call, page }, number, how);
      });
      writeFileSync(out, picture);
      return print(`Drew page ${number} as it is while ${whileWhat(how)} to ${out}.`);
    }

    case 'run': {
      const text = readFile(file, 'list of steps').toString('utf8');
      let steps: Step[];
      try {
        steps = JSON.parse(text) as Step[];
      } catch {
        throw new UsageError(`${file} is not JSON.`);
      }
      if (!Array.isArray(steps)) throw new UsageError(`${file} must hold a list of steps.`);
      const out = values.out;
      if (!out) throw new UsageError('Say where to save the lesson, with --out.');
      // Refused before anything is run. The app's Save window gives a lesson's file this ending, and its Open window offers no other.
      if (!isLessonFileName(basename(out))) throw new UsageError(`A lesson is saved in a file whose name ends in ${LESSON_EXTENSION}. ${out} does not.`);
      if (values.lesson && values.pdf) throw new UsageError('Give --lesson or --pdf to start from, not both.');
      // The picture files the steps add, read from beside the list of steps, each once.
      const pictureFiles: Record<string, string> = {};
      for (const step of steps) {
        if (step?.do !== 'addPicture' || typeof step.file !== 'string' || step.file in pictureFiles) continue;
        pictureFiles[step.file] = readFile(resolve(dirname(file!), step.file), 'picture').toString('base64');
      }
      const start = values.lesson ? readFile(values.lesson, 'lesson') : null;
      const pdf = values.pdf ? readFile(values.pdf, 'PDF') : null;
      const folder = values.draw;
      const libraryFolder = values.library;
      const how = howToDraw(values);

      const outcome = await withChrome(async (open) => {
        // The lesson is always built on a page at one screen pixel to the CSS
        // pixel, so that how sharp its pictures are to be can have no say in
        // what is saved.
        const { call } = await open(1);
        if (start) await call('open', start.toString('base64'));
        else if (pdf) await call('createFromPdf', pdf.toString('base64'), basename(values.pdf!));
        else await call('create');
        // The library items the steps name, read from the library folder, each once. Which file holds an
        // item of a name is for the page to say, as the app says it.
        let library: Record<string, string> | null = null;
        if (libraryFolder !== undefined) {
          const inFolder = filesInLibrary(libraryFolder, steps);
          library = {};
          for (const step of steps) {
            if ((step?.do !== 'saveToLibrary' && step?.do !== 'placeFromLibrary') || typeof step.name !== 'string') continue;
            const fileName = await call('libraryFile', step.name, inFolder);
            if (fileName !== null && !(fileName in library)) library[fileName] = readFile(join(libraryFolder, fileName), 'library item').toString('base64');
          }
        }
        const { results, saved: savedToLibrary } = await call('run', steps, pictureFiles, library);
        const saved = await call('save', basename(out));
        // The lesson and the items the steps saved to the library are saved together, or not at all: a lesson
        // that says it placed an item the folder never got, or the other way about, would be out of step.
        // The lesson is moved into place first, as it is what the run was for. Everything is on disk before
        // a page is drawn, so that nothing that goes wrong with a picture can cost the lesson.
        const items = libraryFolder === undefined ? [] : Object.entries(savedToLibrary).map(([fileName, item]) => ({ path: join(libraryFolder, fileName), bytes: Buffer.from(item, 'base64') }));
        if (libraryFolder !== undefined && items.length > 0) mkdirSync(libraryFolder, { recursive: true });
        saveTogether([{ path: out, bytes: Buffer.from(saved, 'base64') }, ...items]);

        let pictures: string[] | undefined;
        if (folder) {
          try {
            const drawer = await open(how.density);
            await drawer.call('open', saved);
            pictures = await drawEveryPage(drawer, folder, how);
          } catch (error) {
            throw new UsageError(`${pageMessage(error)}\nThe lesson was built and is saved at ${out}. Its pages were not all drawn.`);
          }
        }
        return { results, lesson: await call('describe'), pictures, items: items.map((item) => item.path) };
      });
      return print({
        steps: outcome.results,
        lesson: outcome.lesson,
        savedTo: out,
        ...(outcome.items.length > 0 ? { savedToLibrary: outcome.items } : {}),
        ...(outcome.pictures ? { pictures: outcome.pictures } : {}),
      });
    }

    default:
      throw new UsageError(`"${command}" is not something this tool does.\n\n${USAGE}`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof UsageError ? error.message : pageMessage(error));
  process.exitCode = 1;
});
