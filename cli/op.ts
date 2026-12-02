/**
 * OpenPresent from the command line: check a lesson, say what is in it, draw
 * a page of it to a picture, or build and change one from a list of steps.
 *
 *   npm run op -- check lesson.op
 *   npm run op -- describe lesson.op
 *   npm run op -- draw lesson.op --page 1 --mode teach --out page-1.png
 *   npm run op -- run steps.json --out lesson.op
 *
 * It does none of the work itself. It opens the app's own editor and page
 * drawer on a bare page in a hidden copy of Chrome (cli/page.html, which
 * loads src/headless/main.ts) and asks that to do it. So what it reads,
 * writes and draws is exactly what the app would.
 *
 * This file is run by Node as it is, with its types stripped, so it uses
 * nothing that needs compiling.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createServer } from 'vite';
import type { Headless } from '../src/headless/api';
import type { Step } from '../src/headless/steps';

const USAGE = `Usage:
  op check <lesson.op>
      Says whether the file is a lesson this version can open.
  op describe <lesson.op>
      Prints what is in the lesson: each page, each object and the box it covers.
  op draw <lesson.op> --out <picture.png> [--page 1] [--mode prep|teach] [--width 612] [--density 2]
      Draws one page to a picture, as the app shows it while preparing or teaching.
  op run <steps.json> --out <lesson.op> [--lesson <start.op>] [--title <title>]
      Runs a list of steps on a new lesson, or on one given, and saves the result.
      Prints what each step did and what the lesson then holds.`;

/** Something the person running the tool got wrong, to be said plainly without a stack trace. */
class UsageError extends Error {}

const root = fileURLToPath(new URL('..', import.meta.url));

/** Calls one of the functions the bare page offers, and gives back what it returns. */
type Call = <K extends keyof Headless>(name: K, ...args: Parameters<Headless[K]>) => Promise<Awaited<ReturnType<Headless[K]>>>;

/**
 * Opens the bare page in a hidden copy of Chrome, hands over a way to call
 * it, and closes everything afterwards.
 *
 * @param density screen pixels to the CSS pixel, which decides how sharp a picture is
 */
async function withThePage<T>(density: number, use: (call: Call, page: Page) => Promise<T>): Promise<T> {
  // The page is served straight from the source by Vite, so it is never out of date.
  const server = await createServer({ root, logLevel: 'silent', clearScreen: false, server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('The page could not be served.');

  const browser = await chromium.launch();
  try {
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
    return await use(call, page);
  } finally {
    await browser.close();
    await server.close();
  }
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

const print = (value: unknown): void => console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2));

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      page: { type: 'string' },
      mode: { type: 'string' },
      width: { type: 'string' },
      density: { type: 'string' },
      lesson: { type: 'string' },
      title: { type: 'string' },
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
      if (!values.out) throw new UsageError('Say where to save the picture, with --out.');
      const mode = values.mode ?? 'prep';
      if (mode !== 'prep' && mode !== 'teach') throw new UsageError('--mode must be prep or teach.');
      const page = wholeNumber(values.page, 1, '--page');
      const width = wholeNumber(values.width, 612, '--width');
      const density = wholeNumber(values.density, 2, '--density');

      const picture = await withThePage(density, async (call, browserPage) => {
        await call('open', bytes.toString('base64'));
        await call('show', { page, mode, width });
        return browserPage.locator('.op-page').screenshot();
      });
      writeFileSync(values.out, picture);
      return print(`Drew page ${page} as it is while ${mode === 'teach' ? 'teaching' : 'preparing'} to ${values.out}.`);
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
      if (!values.out) throw new UsageError('Say where to save the lesson, with --out.');
      const start = values.lesson ? readFile(values.lesson, 'lesson') : null;

      const outcome = await withThePage(1, async (call) => {
        if (start) await call('open', start.toString('base64'));
        else await call('create', values.title);
        const results = await call('run', steps);
        return { results, lesson: await call('describe'), saved: await call('save') };
      });
      writeFileSync(values.out, Buffer.from(outcome.saved, 'base64'));
      return print({ steps: outcome.results, lesson: outcome.lesson, savedTo: values.out });
    }

    default:
      throw new UsageError(`"${command}" is not something this tool does.\n\n${USAGE}`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof UsageError ? error.message : pageMessage(error));
  process.exitCode = 1;
});
