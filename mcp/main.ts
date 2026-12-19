/**
 * Starts the OpenPresent MCP server on this Mac, on a folder of lessons:
 *
 *   npm run mcp -- --lessons ~/Lessons --changes ~/Lessons-changes.log
 *
 * It runs until it is stopped, with Control-C or a signal to end, when it
 * finishes the requests it has taken and closes its engine. Its faults are
 * written to its standard error, with all that is known of them.
 *
 * It has no sign-in. It must not be reached from anywhere but this Mac
 * except through one: see the README.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { UsageError, pageMessage } from '../cli/engine.ts';
import { ChangeLog } from './change-log.ts';
import { startServer } from './server.ts';
import type { Limits } from './server.ts';
import { FolderStore } from './store.ts';

const USAGE = `Usage:
  npm run mcp -- --lessons <folder> --changes <file> [options]

  --lessons <folder>         the folder of lesson files the server keeps
  --changes <file>           the log of every change it makes, added to as it goes
  --port 8787                the port it listens on, on 127.0.0.1 alone: 0 for any that is free
  --max-request-bytes ${String(4 * 1024 * 1024).padEnd(8)}the largest request it takes
  --max-list 10000           the most in any one list in a request, such as a stroke's points
  --max-steps 1000           the most steps in one call
  --max-pages 10             the most pages drawn in one call
  --max-lesson-bytes 33554432  the largest lesson it saves (32 MiB)
  --max-connections 50       the most connections it holds open at once
  --max-sending-seconds 30   the longest a request may take to come, all of it
  --max-waiting 20           the most requests that may wait for their turn at once
  --max-megapixels 16        the most pixels drawn in one call, in millions, for all its pictures
  --max-seconds 120          the longest a call may take, from when its turn comes`;

/** A whole number above 0, from the command line, or what it is if not given. */
function whole(text: string | undefined, fallback: number, what: string, least = 1, most = Number.MAX_SAFE_INTEGER): number {
  if (text === undefined) return fallback;
  const value = Number(text);
  if (!/^\d+$/.test(text) || value < least || value > most) throw new UsageError(`${what} must be a whole number from ${least} to ${most}.`);
  return value;
}

/** What was given on the command line, or a refusal that says what was wrong with it. */
function given() {
  try {
    return parseArgs({
      args: process.argv.slice(2),
      options: {
        lessons: { type: 'string' },
        changes: { type: 'string' },
        port: { type: 'string' },
        'max-request-bytes': { type: 'string' },
        'max-list': { type: 'string' },
        'max-steps': { type: 'string' },
        'max-pages': { type: 'string' },
        'max-lesson-bytes': { type: 'string' },
        'max-connections': { type: 'string' },
        'max-sending-seconds': { type: 'string' },
        'max-waiting': { type: 'string' },
        'max-megapixels': { type: 'string' },
        'max-seconds': { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    }).values;
  } catch (error) {
    throw new UsageError(`${pageMessage(error)}\n\n${USAGE}`);
  }
}

async function main(): Promise<void> {
  const values = given();
  if (values.help) return console.log(USAGE);
  if (!values.lessons) throw new UsageError(`Say which folder of lessons to keep, with --lessons.\n\n${USAGE}`);
  if (!values.changes) throw new UsageError(`Say where to log the changes made, with --changes.\n\n${USAGE}`);

  const limits: Limits = {
    requestBytes: whole(values['max-request-bytes'], 4 * 1024 * 1024, '--max-request-bytes'),
    listItems: whole(values['max-list'], 10_000, '--max-list'),
    steps: whole(values['max-steps'], 1000, '--max-steps'),
    pages: whole(values['max-pages'], 10, '--max-pages'),
    lessonBytes: whole(values['max-lesson-bytes'], 32 * 1024 * 1024, '--max-lesson-bytes'),
    connections: whole(values['max-connections'], 50, '--max-connections'),
    sendingSeconds: whole(values['max-sending-seconds'], 30, '--max-sending-seconds'),
    waiting: whole(values['max-waiting'], 20, '--max-waiting'),
    megapixels: whole(values['max-megapixels'], 16, '--max-megapixels'),
    callSeconds: whole(values['max-seconds'], 120, '--max-seconds'),
  };
  // 0 takes any port that is free, as a test does: the address the server prints says which.
  const port = whole(values.port, 8787, '--port', 0, 65535);
  const store = await FolderStore.open(resolve(values.lessons)).catch((error: unknown) => {
    throw new UsageError(pageMessage(error));
  });
  const changes = await ChangeLog.open(resolve(values.changes)).catch((error: unknown) => {
    throw new UsageError(`The changes cannot be logged to ${values.changes}: ${pageMessage(error)}`);
  });

  const server = await startServer({ port, store, changes, limits, logFault: (line) => console.error(line) });
  console.log(`The OpenPresent MCP server is at ${server.url}, keeping the lessons in ${resolve(values.lessons)}.`);
  console.log('It has no sign-in: it answers this Mac alone, and must not be reached from anywhere else but through one.');

  let stopping = false;
  const stop = (): void => {
    // Told again, as when stopping has hung, it ends at once: Playwright ends Chrome as the program ends.
    if (stopping) {
      console.log('Told again to stop: ending now, without finishing what is under way.');
      process.exit(1);
    }
    stopping = true;
    console.log('Stopping: finishing the requests taken, then closing the engine.');
    server.close().then(
      () => console.log('Stopped.'),
      (error: unknown) => {
        console.error(`It did not stop cleanly: ${pageMessage(error)}`);
        process.exitCode = 1;
      },
    );
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((error: unknown) => {
  console.error(error instanceof UsageError ? error.message : error instanceof Error ? (error.stack ?? error.message) : String(error));
  process.exitCode = 1;
});
