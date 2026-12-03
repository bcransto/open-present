import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

/** The top of the repository, with a slash at the end. */
export const root = fileURLToPath(new URL('../../../', import.meta.url));

const run = promisify(execFile);

/** Runs the command line tool, `cli/op.ts`, and gives back what it printed. */
export async function op(...args: string[]): Promise<string> {
  // A lesson with thousands of strokes is described at some length.
  const { stdout } = await run(process.execPath, ['cli/op.ts', ...args], { cwd: root, maxBuffer: 256 * 1024 * 1024 });
  return stdout;
}
