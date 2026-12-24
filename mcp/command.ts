/**
 * The MCP server's command line, as `main.ts` runs it: what it is given,
 * where it reaches Google and where it prints are passed in, so that a test
 * can run it against a Google of its own and read all it prints.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { ParseArgsOptionsConfig } from 'node:util';
import { UsageError, pageMessage } from '../cli/engine.ts';
import { AccessCheck } from './access.ts';
import { ChangeLog } from './change-log.ts';
import { DriveStore, isDriveId } from './drive-store.ts';
import { LogFile } from './log-file.ts';
import { GoogleAccess, SIGN_IN_FILE, readSignIn } from './google.ts';
import type { Endpoints } from './google.ts';
import { startServer } from './server.ts';
import type { Limits } from './server.ts';
import { signIn } from './sign-in.ts';
import { FolderStore, Unavailable } from './store.ts';
import type { LessonStore } from './store.ts';

/** Where the command reaches Google, and what it prints: Google's own, and the Terminal, but for a test. */
export interface Io {
  endpoints: Endpoints;
  out: (line: string) => void;
  err: (line: string) => void;
  openBrowser: (address: string) => void;
  /** How long to wait before Google is first asked again, in milliseconds: a test's own, as nothing on the command line sets it. */
  firstWait?: number;
}

/** The server, running. */
export interface Running {
  /** Finishes the requests taken, closes the engine and says so. */
  stop: () => Promise<void>;
}

const MIB = 1024 * 1024;

/** The port the server listens on unless it is given another. */
export const PORT = 8787;

/**
 * The server's limits as they are when not given, each by the option that
 * sets it. They are said here and nowhere else: the help below, the server,
 * signing in and the service all read them.
 */
export const LIMITS = {
  'drive-seconds': 60,
  'max-request-bytes': 4 * MIB,
  'max-list': 10_000,
  'max-steps': 1000,
  'max-pages': 10,
  'max-lesson-bytes': 32 * MIB,
  'max-connections': 50,
  'max-sending-seconds': 30,
  'max-waiting': 20,
  'max-megapixels': 16,
  'max-seconds': 120,
  'log-bytes': 10 * MIB,
} as const;

const USAGE = `Usage:
  npm run mcp -- --lessons <folder> --changes <file> [options]
  npm run mcp -- --drive-folder <id> --changes <file> [options]
  npm run mcp -- sign-in [--client <file>] [--sign-in <file>] [--drive-folder <id>]

  --lessons <folder>         the folder of lesson files on this Mac the server keeps
  --drive-folder <id>        in place of --lessons, the folder in Google Drive the server keeps the lessons
                             in: its id, the last part of its address in Drive, or the address
  --sign-in <file>           where the server's sign-in to Google Drive is kept
                             (${SIGN_IN_FILE})
  --drive-seconds ${LIMITS['drive-seconds']}         the longest it takes to list, read or save a lesson in Drive, asking again included
  --changes <file>           the log of every change it makes, added to as it goes
  --port ${PORT}                the port it listens on, on 127.0.0.1 alone: 0 for any that is free
  --max-request-bytes ${LIMITS['max-request-bytes']} the largest request it takes
  --max-list ${LIMITS['max-list']}           the most in any one list in a request, such as a stroke's points
  --max-steps ${LIMITS['max-steps']}           the most steps in one call
  --max-pages ${LIMITS['max-pages']}             the most pages drawn in one call
  --max-lesson-bytes ${LIMITS['max-lesson-bytes']}  the largest lesson it saves (${LIMITS['max-lesson-bytes'] / MIB} MiB)
  --max-connections ${LIMITS['max-connections']}       the most connections it holds open at once
  --max-sending-seconds ${LIMITS['max-sending-seconds']}   the longest a request may take to come, all of it
  --max-waiting ${LIMITS['max-waiting']}           the most requests that may wait for their turn at once
  --max-megapixels ${LIMITS['max-megapixels']}        the most pixels drawn in one call, in millions, for all its pictures
  --max-seconds ${LIMITS['max-seconds']}          the longest a call may take at the engine, from when its turn comes
  --log <file>               write what it says, and its faults, to this file in place of the Terminal,
                             as a service does: kept to --log-bytes, with the one before beside it as <file>.1
  --log-bytes ${LIMITS['log-bytes']}       the most the log file holds (${LIMITS['log-bytes'] / MIB} MiB)
  --public-host <name>       the name it is reached at through a Cloudflare Tunnel, behind Cloudflare Access,
                             such as openpresent.example.org, with
  --tunnel-port <port>       the port of its own the tunnel is pointed at, on 127.0.0.1 alone: all that comes
                             to it is taken to be through Cloudflare, is taken only for the public name, and
                             only with a token Access signed, checked by both of:
  --access-team <name>       the Cloudflare Zero Trust team, the part before .cloudflareaccess.com
  --access-audience <tag>    the audience tag of the Access application in front of the server
                             (without them, it lists its tools through the tunnel and calls none)
                             The --port for this Mac then refuses anything that came through Cloudflare.

sign-in opens the browser at Google's page to sign the server in to Google Drive, and keeps
the sign-in in --sign-in's file, which only you can read:

  --client <file>            the client file Google gave for the server's client, of the kind Desktop app:
                             needed the first time, and not again, as the client is kept with the sign-in
  --drive-folder <id>        a folder to look for once signed in, to say how many lessons it can see there`;

/** A whole number from the command line, above 0 unless another least is said, or what it is if not given. */
export function whole(text: string | undefined, fallback: number, what: string, least = 1, most = Number.MAX_SAFE_INTEGER): number {
  if (text === undefined) return fallback;
  const value = Number(text);
  if (!/^\d+$/.test(text) || value < least || value > most) throw new UsageError(`${what} must be a whole number from ${least} to ${most}.`);
  return value;
}

/** A Drive folder's id, from the id or from the folder's address in Drive. What is no address with an id of Drive's in it is given back as it came. */
export function folderIdOf(given: string): string {
  const inAddress = /^https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([^/?#]+)(?:[?#].*)?$/.exec(given)?.[1];
  return inAddress !== undefined && isDriveId(inAddress) ? inAddress : given;
}

/**
 * What was given on the command line, with a Drive folder whose id begins
 * with a dash joined to its option, as `--drive-folder=-abc`. Drive's ids are
 * letters, digits, dashes and underscores, as `isDriveId` says, and one can begin with a dash;
 * given after `--drive-folder` as any other id is, it would be refused as
 * ambiguous, as if it might be an option. It is taken as the folder unless
 * it is an option of the server's, of signing in or of installing the
 * service, which is that option mistyped there, and the folder still
 * missing: `--drive-folder --help` asks for no folder called `--help`,
 * whichever of the three it is said to.
 */
export function withDashedFolder(args: string[]): string[] {
  const options = new Set([OPTIONS, SIGN_IN_OPTIONS, SERVICE_ONLY_OPTIONS].flatMap((each) => Object.keys(each)));
  const joined: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const next = args[at + 1];
    const isFolder = next !== undefined && next.startsWith('-') && isDriveId(next) && next !== '-h' && !(next.startsWith('--') && options.has(next.slice(2)));
    if (args[at] === '--drive-folder' && isFolder) joined.push(`--drive-folder=${args[++at]}`);
    else joined.push(args[at]!);
  }
  return joined;
}

/** What a command was given on the command line, of the options it has, or a refusal that says what was wrong with it. */
function given<O extends ParseArgsOptionsConfig>(args: string[], options: O) {
  try {
    return parseArgs({ args: withDashedFolder(args), options }).values;
  } catch (error) {
    throw new UsageError(`${pageMessage(error)}\n\n${USAGE}`);
  }
}

/** The options of the server. Installing the service takes them too, but for those it sets itself. */
export const OPTIONS = {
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
  // Read by logOf, before the rest, so that what is wrong with the rest is logged.
  log: { type: 'string' },
  'log-bytes': { type: 'string' },
  'public-host': { type: 'string' },
  'tunnel-port': { type: 'string' },
  'access-team': { type: 'string' },
  'access-audience': { type: 'string' },
  help: { type: 'boolean', short: 'h' },
} as const;

/** What the server was given on the command line. */
export type Given = ReturnType<typeof given<typeof OPTIONS>>;

/** The options that installing the service has and the server has not. The rest of its options are the server's. */
export const SERVICE_ONLY_OPTIONS = { node: { type: 'string' } } as const;

/** The options of signing in. */
const SIGN_IN_OPTIONS = { client: { type: 'string' }, 'sign-in': { type: 'string' }, 'drive-folder': { type: 'string' } } as const;

async function signingIn(args: string[], io: Io): Promise<void> {
  const values = given(args, SIGN_IN_OPTIONS);
  const signInFile = resolve(values['sign-in'] ?? SIGN_IN_FILE);
  // A folder that is no id of Drive's is refused here, before anyone is sent to Google to sign in for it.
  const store =
    values['drive-folder'] === undefined
      ? null
      : DriveStore.on({ folder: folderIdOf(values['drive-folder']), access: new GoogleAccess(signInFile, io.endpoints, io.firstWait), drive: io.endpoints.drive, seconds: LIMITS['drive-seconds'], maxBytes: LIMITS['max-lesson-bytes'] });
  await signIn({ clientFile: values.client === undefined ? undefined : resolve(values.client), signInFile, endpoints: io.endpoints, openBrowser: io.openBrowser, say: io.out, waitSeconds: 300 });
  if (store) {
    const name = await store.checkFolder();
    const lessons = await store.list();
    io.out(`It can see the Google Drive folder ${JSON.stringify(name)}, and ${lessons.length === 1 ? '1 lesson' : `${lessons.length} lessons`} in it.`);
  }
}

/**
 * The log the server is to write to in place of the Terminal, if it is given
 * one, opened before anything else is looked at: so that why it did not start
 * is in it, as it is all that is read of a service.
 */
export function logOf(args: string[]): LogFile | null {
  if (args[0] === 'sign-in') return null;
  const { values } = parseArgs({ args, strict: false, options: { log: OPTIONS.log, 'log-bytes': OPTIONS['log-bytes'] } });
  if (typeof values.log !== 'string') return null;
  const most = whole(typeof values['log-bytes'] === 'string' ? values['log-bytes'] : undefined, LIMITS['log-bytes'], '--log-bytes', 64 * 1024);
  try {
    return LogFile.open(resolve(values.log), most);
  } catch (error) {
    throw new UsageError(`The server cannot log to ${values.log}: ${pageMessage(error)}`);
  }
}

/**
 * How the server is reached through Cloudflare, if it is to be: given its
 * public name alone, as while Cloudflare is being set up, it lists its tools
 * there and calls none; given the Access team and application too, it calls
 * them for a request that Access signed in.
 */
function tunnelOf(values: Given, port: number, usage: string): { host: string; port: number; access?: AccessCheck } | undefined {
  const [host, team, audience] = [values['public-host'], values['access-team'], values['access-audience']];
  if ((host === undefined) !== (values['tunnel-port'] === undefined)) throw new UsageError(`--public-host and --tunnel-port go together: the tunnel is pointed at a port of its own.\n\n${usage}`);
  if ((team === undefined) !== (audience === undefined)) throw new UsageError(`--access-team and --access-audience go together.\n\n${usage}`);
  if (host === undefined) {
    if (team !== undefined) throw new UsageError(`--access-team and --access-audience are for --public-host.\n\n${usage}`);
    return undefined;
  }
  // 0 takes any port that is free, as a test does, for each door.
  const tunnelPort = whole(values['tunnel-port'], 0, '--tunnel-port', 0, 65535);
  if (tunnelPort === port && port !== 0) throw new UsageError('--tunnel-port must be another port than --port.');
  return { host: publicHostOf(host), port: tunnelPort, ...(team !== undefined && audience !== undefined ? { access: new AccessCheck({ team, audience }) } : {}) };
}

/** The public name given, as a request's Host would have it, or a refusal: a name of a site, not this Mac's, nor an address, nor with a scheme or a port. */
export function publicHostOf(given: string): string {
  const name = given.toLowerCase();
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(name) || name.endsWith('.localhost')) throw new UsageError('--public-host must be the name the server is reached at through Cloudflare, such as openpresent.example.org, with no scheme or port.');
  return name;
}

/** What the server is to be started with: what it was given, read and found sound, and what it is when not given. */
export interface Asked {
  limits: Limits;
  port: number;
  tunnel?: { host: string; port: number; access?: AccessCheck };
  /** Where the lessons are kept: a folder on this Mac, or one in Google Drive, with its sign-in and how long Drive is given. */
  store: { lessons: string } | { folder: string; signInFile: string; seconds: number };
  /** The file the changes are logged to. */
  changes: string;
}

/**
 * Reads what the server was given, and refuses what is wrong with it, as
 * far as can be said without looking at a disk, at Google or for a port.
 * The server asks here as it starts, and installing the service asks here of
 * the options it writes for the server: so what one refuses the other does,
 * in the same words.
 *
 * @param usage how the command that was given them is used, said after a refusal of options that go together or are missing
 */
export function serverOptions(values: Given, usage = USAGE): Asked {
  if (!values.changes) throw new UsageError(`Say where to log the changes made, with --changes.\n\n${usage}`);
  const limit = (name: Exclude<keyof typeof LIMITS, 'drive-seconds' | 'log-bytes'>): number => whole(values[name], LIMITS[name], `--${name}`);
  const limits: Limits = {
    requestBytes: limit('max-request-bytes'),
    listItems: limit('max-list'),
    steps: limit('max-steps'),
    pages: limit('max-pages'),
    lessonBytes: limit('max-lesson-bytes'),
    connections: limit('max-connections'),
    sendingSeconds: limit('max-sending-seconds'),
    waiting: limit('max-waiting'),
    megapixels: limit('max-megapixels'),
    callSeconds: limit('max-seconds'),
  };
  // 0 takes any port that is free, as a test does: the address the server prints says which.
  const port = whole(values.port, PORT, '--port', 0, 65535);
  const tunnel = tunnelOf(values, port, usage);
  if (values.lessons && values['drive-folder']) throw new UsageError(`Give --lessons or --drive-folder, not both.\n\n${usage}`);
  const changes = resolve(values.changes);
  if (values.lessons) return { limits, port, tunnel, store: { lessons: resolve(values.lessons) }, changes };
  if (!values['drive-folder']) throw new UsageError(`Say which folder of lessons to keep, with --lessons or --drive-folder.\n\n${usage}`);
  const store = { folder: folderIdOf(values['drive-folder']), signInFile: resolve(values['sign-in'] ?? SIGN_IN_FILE), seconds: whole(values['drive-seconds'], LIMITS['drive-seconds'], '--drive-seconds') };
  return { limits, port, tunnel, store, changes };
}

/** The store of lessons asked for: a folder on this Mac, or one in Google Drive, which is looked at if it can be. */
async function storeOf(asked: Asked['store'], lessonBytes: number, io: Io): Promise<{ store: LessonStore; called: string }> {
  if ('lessons' in asked) {
    const store = await FolderStore.open(asked.lessons).catch((error: unknown) => {
      throw new UsageError(pageMessage(error));
    });
    return { store, called: asked.lessons };
  }
  // A sign-in that is not there, or that others could read, is said at once: it is not to be started so.
  await readSignIn(asked.signInFile).catch((error: unknown) => {
    throw new UsageError(pageMessage(error));
  });
  const { folder } = asked;
  const store = DriveStore.on({ folder, access: new GoogleAccess(asked.signInFile, io.endpoints, io.firstWait), drive: io.endpoints.drive, seconds: asked.seconds, maxBytes: lessonBytes });
  try {
    return { store, called: `the Google Drive folder ${JSON.stringify(await store.checkFolder())} (${folder})` };
  } catch (error) {
    // A sign-in turned down, or Drive out of reach, may come right while it runs: each call says so till then.
    if (!(error instanceof Unavailable)) throw error;
    io.err(`${new Date().toISOString()} The folder in Google Drive could not be looked at yet. ${error.message} (${error.detail})`);
    return { store, called: `the Google Drive folder ${folder}` };
  }
}

/**
 * Runs the command line: signs the server in, says how it is used, or starts
 * it, giving back the server then running.
 */
export async function command(args: string[], io: Io): Promise<Running | null> {
  if (args[0] === 'sign-in') {
    await signingIn(args.slice(1), io);
    return null;
  }
  const values = given(args, OPTIONS);
  if (values.help) {
    io.out(USAGE);
    return null;
  }
  const { limits, port, tunnel, ...asked } = serverOptions(values);
  const { store, called } = await storeOf(asked.store, limits.lessonBytes, io);
  const changes = await ChangeLog.open(asked.changes).catch((error: unknown) => {
    throw new UsageError(`The changes cannot be logged to ${values.changes}: ${pageMessage(error)}`);
  });

  const server = await startServer({ port, store, changes, limits, logFault: io.err, tunnel });
  io.out(`The OpenPresent MCP server is at ${server.url}, keeping the lessons in ${called}.`);
  if (server.tunnelUrl) io.out(`The tunnel is to send what comes through it for ${tunnel!.host} to ${server.tunnelUrl}.`);
  io.out(
    !tunnel
      ? 'It has no sign-in: it answers this Mac alone, and must not be reached from anywhere else but through one.'
      : tunnel.access
        ? `It answers this Mac, and through Cloudflare requests for ${tunnel.host} alone that Cloudflare Access signed in.`
        : `It answers this Mac; through Cloudflare, for ${tunnel.host}, it lists its tools and calls none until it is given --access-team and --access-audience.`,
  );

  return {
    stop: async () => {
      io.out('Stopping: finishing the requests taken, then closing the engine.');
      try {
        await server.close();
      } catch (error) {
        io.err(`${new Date().toISOString()} It did not stop cleanly: ${pageMessage(error)}`);
        throw error;
      }
      io.out('Stopped.');
    },
  };
}
