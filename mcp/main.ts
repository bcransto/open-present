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
 * written to its standard error, with all that is known of them.
 *
 * It has no sign-in of its own for those who ask it. It must not be reached
 * from anywhere but this Mac except through one: see the README.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { UsageError, pageMessage } from '../cli/engine.ts';
import { ChangeLog } from './change-log.ts';
import { DriveStore } from './drive-store.ts';
import { GOOGLE, GoogleAccess, SIGN_IN_FILE, readSignIn } from './google.ts';
import { startServer } from './server.ts';
import type { Limits } from './server.ts';
import { openInBrowser, signIn } from './sign-in.ts';
import { FolderStore, Unavailable } from './store.ts';
import type { LessonStore } from './store.ts';

const USAGE = `Usage:
  npm run mcp -- --lessons <folder> --changes <file> [options]
  npm run mcp -- --drive-folder <id> --changes <file> [options]
  npm run mcp -- sign-in [--client <file>] [--sign-in <file>] [--drive-folder <id>]

  --lessons <folder>         the folder of lesson files on this Mac the server keeps
  --drive-folder <id>        in place of --lessons, the folder in Google Drive the server keeps the lessons
                             in: its id, the last part of its address in Drive, or the address
  --sign-in <file>           where the server's sign-in to Google Drive is kept
                             (${SIGN_IN_FILE})
  --drive-seconds 60         the longest it takes to list, read or save a lesson in Drive, asking again included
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
  --max-seconds 120          the longest a call may take at the engine, from when its turn comes

sign-in opens the browser at Google's page to sign the server in to Google Drive, and keeps
the sign-in in --sign-in's file, which only you can read:

  --client <file>            the client file Google gave for the server's client, of the kind Desktop app:
                             needed the first time, and not again, as the client is kept with the sign-in
  --drive-folder <id>        a folder to look for once signed in, to say how many lessons it can see there`;

/** A whole number above 0, from the command line, or what it is if not given. */
function whole(text: string | undefined, fallback: number, what: string, least = 1, most = Number.MAX_SAFE_INTEGER): number {
  if (text === undefined) return fallback;
  const value = Number(text);
  if (!/^\d+$/.test(text) || value < least || value > most) throw new UsageError(`${what} must be a whole number from ${least} to ${most}.`);
  return value;
}

/** A Drive folder's id, from the id or from the folder's address in Drive. */
function folderIdOf(given: string): string {
  return /^https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]+)(?:[?#].*)?$/.exec(given)?.[1] ?? given;
}

/** What was given on the command line, or a refusal that says what was wrong with it. */
function given(args: string[]) {
  try {
    return parseArgs({
      args,
      options: {
        lessons: { type: 'string' },
        'drive-folder': { type: 'string' },
        'sign-in': { type: 'string' },
        'drive-seconds': { type: 'string' },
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

/** What sign-in was given on the command line, or a refusal that says what was wrong with it. */
function givenToSignIn(args: string[]) {
  try {
    return parseArgs({ args, options: { client: { type: 'string' }, 'sign-in': { type: 'string' }, 'drive-folder': { type: 'string' } } }).values;
  } catch (error) {
    throw new UsageError(`${pageMessage(error)}\n\n${USAGE}`);
  }
}

async function signingIn(args: string[]): Promise<void> {
  const values = givenToSignIn(args);
  const signInFile = resolve(values['sign-in'] ?? SIGN_IN_FILE);
  await signIn({ clientFile: values.client === undefined ? undefined : resolve(values.client), signInFile, endpoints: GOOGLE, openBrowser: openInBrowser, say: (line) => console.log(line), waitSeconds: 300 });
  if (values['drive-folder']) {
    const store = DriveStore.on({ folder: folderIdOf(values['drive-folder']), access: new GoogleAccess(signInFile, GOOGLE), drive: GOOGLE.drive, seconds: 60, maxBytes: 32 * 1024 * 1024 });
    const name = await store.checkFolder();
    const lessons = await store.list();
    console.log(`It can see the Google Drive folder ${JSON.stringify(name)}, and ${lessons.length === 1 ? '1 lesson' : `${lessons.length} lessons`} in it.`);
  }
}

/** The store of lessons asked for: a folder on this Mac, or one in Google Drive, which is looked at if it can be. */
async function storeOf(values: ReturnType<typeof given>, lessonBytes: number): Promise<{ store: LessonStore; called: string }> {
  if (values.lessons && values['drive-folder']) throw new UsageError(`Give --lessons or --drive-folder, not both.\n\n${USAGE}`);
  if (values.lessons) {
    const store = await FolderStore.open(resolve(values.lessons)).catch((error: unknown) => {
      throw new UsageError(pageMessage(error));
    });
    return { store, called: resolve(values.lessons) };
  }
  if (!values['drive-folder']) throw new UsageError(`Say which folder of lessons to keep, with --lessons or --drive-folder.\n\n${USAGE}`);
  const signInFile = resolve(values['sign-in'] ?? SIGN_IN_FILE);
  // A sign-in that is not there, or that others could read, is said at once: it is not to be started so.
  await readSignIn(signInFile).catch((error: unknown) => {
    throw new UsageError(pageMessage(error));
  });
  const folder = folderIdOf(values['drive-folder']);
  const store = DriveStore.on({
    folder,
    access: new GoogleAccess(signInFile, GOOGLE),
    drive: GOOGLE.drive,
    seconds: whole(values['drive-seconds'], 60, '--drive-seconds'),
    maxBytes: lessonBytes,
  });
  try {
    return { store, called: `the Google Drive folder ${JSON.stringify(await store.checkFolder())} (${folder})` };
  } catch (error) {
    // A sign-in turned down, or Drive out of reach, may come right while it runs: each call says so till then.
    if (!(error instanceof Unavailable)) throw error;
    console.error(`${new Date().toISOString()} The folder in Google Drive could not be looked at yet. ${error.message} (${error.detail})`);
    return { store, called: `the Google Drive folder ${folder}` };
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === 'sign-in') return signingIn(args.slice(1));
  const values = given(args);
  if (values.help) return console.log(USAGE);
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
  const { store, called } = await storeOf(values, limits.lessonBytes);
  const changes = await ChangeLog.open(resolve(values.changes)).catch((error: unknown) => {
    throw new UsageError(`The changes cannot be logged to ${values.changes}: ${pageMessage(error)}`);
  });

  const server = await startServer({ port, store, changes, limits, logFault: (line) => console.error(line) });
  console.log(`The OpenPresent MCP server is at ${server.url}, keeping the lessons in ${called}.`);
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
