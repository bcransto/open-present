/**
 * Starts the OpenPresent MCP server on this Mac, on a folder of lessons here
 * or in Google Drive:
 *
 *   npm run mcp -- --lessons ~/Lessons --changes ~/Lessons-changes.log
 *   npm run mcp -- --drive-folder <folder id> --changes ~/Lessons-changes.log
 *
 * and signs it in to Google Drive, once, before it is first started on Drive:
 *
 *   npm run mcp -- sign-in --client ~/Downloads/client_secret_....json
 *
 * It runs until it is stopped, with Control-C or a signal to end, when it
 * finishes the requests it has taken and closes its engine. Its faults are
 * written to its standard error, with all that is known of them; or, given
 * --log, all it says is written to that file, as when it runs as a service.
 *
 * It has no sign-in of its own for those who ask it. It must not be reached
 * from anywhere but this Mac except through one: see the README.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { UsageError } from '../cli/engine.ts';
import { command, logOf } from './command.ts';
import { GOOGLE } from './google.ts';
import { openInBrowser } from './sign-in.ts';

const args = process.argv.slice(2);

/** Says a line where it is to be read: in the log, with when, if one is given, or in the Terminal. */
let out = (line: string): void => console.log(line);
let err = (line: string): void => console.error(line);
/** Why it could not start, or ended: to the log, if it was opened, with when, as a service started again and again says it each time. */
let fail = err;

async function main(): Promise<void> {
  const log = logOf(args);
  if (log) {
    out = (line) => log.write(`${new Date().toISOString()} ${line}`);
    // A fault says when itself.
    err = (line) => log.write(line);
    fail = out;
  }
  const running = await command(args, { endpoints: GOOGLE, out, err, openBrowser: openInBrowser });
  if (!running) return;
  let stopping = false;
  const stop = (): void => {
    // Told again, as when stopping has hung, it ends at once: Playwright ends Chrome as the program ends.
    if (stopping) {
      out('Told again to stop: ending now, without finishing what is under way.');
      process.exit(1);
    }
    stopping = true;
    running.stop().catch(() => {
      process.exitCode = 1;
    });
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((error: unknown) => {
  fail(error instanceof UsageError ? error.message : error instanceof Error ? (error.stack ?? error.message) : String(error));
  process.exitCode = 1;
});
