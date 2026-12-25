import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { test } from '@playwright/test';

/** The top of the repository, with a slash at the end. */
export const root = fileURLToPath(new URL('../../../', import.meta.url));

const run = promisify(execFile);

/**
 * What one start of the tool is given, in milliseconds, on top of the limit of the test that starts it. Each
 * start loads the app into a hidden Chrome, which takes a second and a half on an idle Mac, and was measured
 * at up to 3.8 seconds with every core busy.
 */
const A_START = 6_000;

/** Runs the command line tool, `cli/op.ts`, and gives back what it printed. */
export async function op(...args: string[]): Promise<string> {
  // A test's limit is for a test that starts the tool once or not at all. One that starts it eight times does
  // eight times that slow work, and is given the time for it by the start, so that no test's limit is a guess
  // at how many starts it makes.
  const info = test.info();
  info.setTimeout(info.timeout + A_START);
  // A lesson with thousands of strokes is described at some length.
  const { stdout } = await run(process.execPath, ['cli/op.ts', ...args], { cwd: root, maxBuffer: 256 * 1024 * 1024 });
  return stdout;
}
