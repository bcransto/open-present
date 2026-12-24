/**
 * Runs the MCP server on this Mac as a service of the user's own: a launchd
 * agent, started when the user logs in, as Taurus does by itself after a
 * restart, and started again if it dies. It is the user's, not the
 * system's, as the server needs the user's sign-in file and Chrome.
 *
 *   npm run mcp:service -- update                  makes or brings up to date the copy it runs from
 *   npm run mcp:service -- install --drive-folder <id> [options]
 *   npm run mcp:service -- start | stop | restart | status | uninstall
 *
 * It runs from a copy of the repository of its own, made from GitHub's
 * `main`, never from the folder work is done in: there a change half made,
 * another branch checked out or packages installed would change or break
 * the running server, and macOS keeps a service from reading ~/Documents.
 * `update` makes the copy beside the one running and puts it in place only
 * once it is whole, and puts the one before back if it does not start.
 *
 * The agent's file is written here, for this Mac, from the options given:
 * it holds no secret, only where things are and how the server is reached.
 * One there already that this did not write is never written over.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, realpathSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { UsageError, pageMessage } from '../cli/engine.ts';
import { AccessCheck } from './access.ts';
import { movedIntoPlace, writtenBeside } from './beside.ts';
import { SERVICE_ONLY_OPTIONS, STOPPING_DEFAULTS, folderIdOf, publicHostOf, withDashedFolder } from './command.ts';
import { isDriveId } from './drive-store.ts';
import { signInFileIn } from './google.ts';

/** The agent's name in launchd. */
export const LABEL = 'org.openpresent.mcp-server';
/** Where the copy it runs from is made from, unless another is given. */
const REPOSITORY = 'https://github.com/bcransto/open-present.git';
/** What the server prints once it is listening. */
const LISTENING = 'The OpenPresent MCP server is at ';
/** The first line of the agent's file, by which it is known as written here. */
const WRITTEN_HERE = '<!-- Written by npm run mcp:service -- install. It is written again, from its options, each time that is run. -->';

/** What the command reaches outside itself: launchd, git and npm, the disk, the clock. A test gives its own. */
export interface ServiceIo {
  /** The user's home folder. */
  home: string;
  /** The user's id, whose launchd domain the agent is in. */
  uid: number;
  /** The Node it runs the server with, unless another is given: the one running this. */
  node: string;
  /** Runs a program and waits for it, giving back how it ended and what it printed. */
  run: (program: string, args: string[], cwd?: string) => Promise<{ code: number; out: string; err: string }>;
  out: (line: string) => void;
  wait: (ms: number) => Promise<void>;
}

/** Where the service keeps everything, outside the repository. */
export function placesOf(home: string) {
  const support = join(home, 'Library', 'Application Support', 'OpenPresent');
  const logs = join(home, 'Library', 'Logs', 'OpenPresent');
  return {
    copy: join(support, 'mcp-server'),
    agent: join(home, 'Library', 'LaunchAgents', `${LABEL}.plist`),
    signIn: signInFileIn(home),
    changes: join(support, 'lesson-changes.log'),
    logs,
    log: join(logs, 'mcp-server.log'),
    // What Node itself says, outside the server's own log: only what goes wrong before or beneath it.
    launchdLog: join(logs, 'mcp-server.launchd.log'),
  };
}

/** The server's options the service passes on as given, and those of them that bound how long it takes to stop. */
const PASSED_ON = ['drive-seconds', 'max-request-bytes', 'max-list', 'max-steps', 'max-pages', 'max-lesson-bytes', 'max-connections', 'max-sending-seconds', 'max-waiting', 'max-megapixels', 'max-seconds', 'log-bytes'] as const;
/**
 * The most requests that wait their turn, for the service, unless another is
 * given: one teacher asks one thing at a time, and claude.ai gives up on a
 * call long before twenty would have had their turns, so more only make
 * stopping slower.
 */
const SERVICE_WAITING = 4;

/** What the agent is written from. */
export interface Settings {
  node: string;
  copy: string;
  /** The server's options, in order: the store, the change log, the port, its log, the tunnel, and those passed on. */
  serverArgs: string[];
  /** How long launchd lets it take to stop, in seconds, before it is ended. */
  stopSeconds: number;
}

/**
 * The longest the server can take to stop, in seconds, from its own limits:
 * every call taken is finished, the one running and those waiting, each
 * with its time at the engine and, on Drive, a read and a save; then those
 * still being sent have their time to come; then Chrome is closed, which is
 * given half a minute.
 */
export function stopSecondsOf(options: { seconds: number; waiting: number; driveSeconds: number | null; sendingSeconds: number }): number {
  return (options.waiting + 1) * (options.seconds + 2 * (options.driveSeconds ?? 0)) + options.sendingSeconds + 30;
}

const escaped = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The agent's file, a property list, for these settings. */
export function agentOf(settings: Settings, places: ReturnType<typeof placesOf>): string {
  const strings = (values: string[]): string => values.map((value) => `\n    <string>${escaped(value)}</string>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
${WRITTEN_HERE}
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>${strings([settings.node, join(settings.copy, 'mcp', 'main.ts'), ...settings.serverArgs])}
  </array>
  <key>WorkingDirectory</key>
  <string>${escaped(settings.copy)}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${escaped(`${dirname(settings.node)}:/usr/bin:/bin:/usr/sbin:/sbin`)}</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <!-- Started again if it ends in any way but stopping when told to: so after a fault, or when it could not start, until it can. -->
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>ThrottleInterval</key>
  <integer>30</integer>
  <!-- Told to stop, it finishes what it has taken: this is the longest that can take, from its limits, before launchd ends it. -->
  <key>ExitTimeOut</key>
  <integer>${settings.stopSeconds}</integer>
  <!-- What it writes, its log and the change log among them, only the user can read. -->
  <key>Umask</key>
  <integer>63</integer>
  <key>StandardOutPath</key>
  <string>${escaped(places.launchdLog)}</string>
  <key>StandardErrorPath</key>
  <string>${escaped(places.launchdLog)}</string>
</dict>
</plist>
`;
}

/** The path as it really is, links followed, as far as it is there; the rest of it, still to be made, as given. */
function realOf(path: string): string {
  const rest: string[] = [];
  for (let at = resolve(path); ; at = dirname(at)) {
    try {
      return join(realpathSync.native(at), ...rest.reverse());
    } catch {
      if (dirname(at) === at) return resolve(path);
      rest.push(basename(at));
    }
  }
}

/** The settings the options given to install come to, or a refusal that says what is wrong with them. */
export function settingsOf(args: string[], io: ServiceIo): Settings {
  const places = placesOf(io.home);
  let values;
  try {
    const options = {
      'drive-folder': { type: 'string' },
      lessons: { type: 'string' },
      'sign-in': { type: 'string' },
      changes: { type: 'string' },
      port: { type: 'string' },
      'public-host': { type: 'string' },
      'tunnel-port': { type: 'string' },
      'access-team': { type: 'string' },
      'access-audience': { type: 'string' },
      ...SERVICE_ONLY_OPTIONS,
      ...Object.fromEntries(PASSED_ON.map((name) => [name, { type: 'string' as const }])),
    } as const;
    values = parseArgs({ args: withDashedFolder(args), options }).values as Record<string, string | undefined>;
  } catch (error) {
    throw new UsageError(`${pageMessage(error)}\n\n${USAGE}`);
  }
  if ((values['drive-folder'] === undefined) === (values.lessons === undefined)) throw new UsageError(`Say which lessons the service keeps, with --drive-folder or --lessons.\n\n${USAGE}`);
  if ((values['access-team'] === undefined) !== (values['access-audience'] === undefined) || (values['access-team'] !== undefined && values['public-host'] === undefined)) throw new UsageError('--access-team and --access-audience go together, with --public-host.');
  const node = resolve(values.node ?? io.node);
  if (!existsSync(node)) throw new UsageError(`There is no Node at ${node}.`);

  // macOS keeps these folders from what launchd starts, unless it is given leave in System Settings, which Node is not to be:
  // the server would be refused its files there, and started again every thirty seconds.
  // A folder is found as the file system finds it: through links, and in any capitals where it takes those as the same.
  const real = realOf(io.home);
  const anyCapitals = real !== real.toUpperCase() && existsSync(real.toUpperCase());
  const asFound = (path: string): string => (anyCapitals ? realOf(path).toLowerCase() : realOf(path));
  const kept = ['Documents', 'Desktop', 'Downloads'].map((folder) => join(io.home, folder));
  for (const name of ['lessons', 'changes', 'sign-in']) {
    const given = values[name] === undefined ? undefined : asFound(values[name]);
    const within = kept.find((folder) => given === asFound(folder) || given?.startsWith(`${asFound(folder)}/`));
    if (within) throw new UsageError(`--${name} is in ${within}, and macOS keeps what launchd starts out of ${within}: put it elsewhere, such as in ${join(io.home, 'OpenPresent')}.`);
  }
  // The folder is Drive's id or address, and nothing else: no value that carries an option of the server's with it, as
  // --drive-folder=--public-host=... would. Drive's ids can begin with a dash. One that does is given to the server
  // joined to its option, in one piece, where it is read as the folder whatever it looks like.
  const folder = values['drive-folder'] === undefined ? undefined : folderIdOf(values['drive-folder']);
  if (folder !== undefined && !isDriveId(folder)) throw new UsageError("--drive-folder must be the id of a folder in Google Drive, the last part of its address in Drive, or that address.");
  const store = folder !== undefined ? [...(folder.startsWith('-') ? [`--drive-folder=${folder}`] : ['--drive-folder', folder]), '--sign-in', resolve(values['sign-in'] ?? places.signIn)] : ['--lessons', resolve(values.lessons!)];
  if (values['tunnel-port'] !== undefined && values['public-host'] === undefined) throw new UsageError('--tunnel-port is for --public-host.');
  // What the server would refuse is refused now, once, and not by a service that launchd starts again every thirty seconds.
  const portOf = (name: string, given: string): string => {
    if (!/^\d+$/.test(given) || Number(given) < 1 || Number(given) > 65535) throw new UsageError(`--${name} must be a whole number from 1 to 65535.`);
    return String(Number(given));
  };
  const port = portOf('port', values.port ?? '8787');
  const tunnelPort = portOf('tunnel-port', values['tunnel-port'] ?? '8788');
  if (values['public-host'] !== undefined && tunnelPort === port) throw new UsageError('--tunnel-port must be another port than --port.');
  if (values['access-team'] !== undefined) new AccessCheck({ team: values['access-team'], audience: values['access-audience']! });
  const tunnel = [
    ...(values['public-host'] !== undefined ? ['--public-host', publicHostOf(values['public-host']), '--tunnel-port', tunnelPort] : []),
    ...(values['access-team'] !== undefined ? ['--access-team', values['access-team'], '--access-audience', values['access-audience']!] : []),
  ];
  const passed = { 'max-waiting': String(SERVICE_WAITING), ...Object.fromEntries(PASSED_ON.filter((name) => values[name] !== undefined).map((name) => [name, values[name]!])) } as Record<string, string>;
  const wholeOf = (name: string, given: string): number => {
    if (!/^\d+$/.test(given) || Number(given) < 1) throw new UsageError(`--${name} must be a whole number from 1.`);
    return Number(given);
  };
  for (const [name, given] of Object.entries(passed)) wholeOf(name, given);
  const number = (name: keyof typeof STOPPING_DEFAULTS): number => wholeOf(name, passed[name] ?? String(STOPPING_DEFAULTS[name]));
  return {
    node,
    copy: places.copy,
    serverArgs: [
      ...store,
      '--changes',
      resolve(values.changes ?? places.changes),
      '--port',
      port,
      '--log',
      places.log,
      ...tunnel,
      ...Object.entries(passed).flatMap(([name, value]) => [`--${name}`, value]),
    ],
    stopSeconds: stopSecondsOf({
      seconds: number('max-seconds'),
      waiting: number('max-waiting'),
      driveSeconds: values['drive-folder'] !== undefined ? number('drive-seconds') : null,
      sendingSeconds: number('max-sending-seconds'),
    }),
  };
}

const USAGE = `Usage:
  npm run mcp:service -- update [--from <repository>] [--ref main]
  npm run mcp:service -- install --drive-folder <id> [options]
  npm run mcp:service -- install --lessons <folder> [options]
  npm run mcp:service -- start | stop | restart | status | uninstall

update makes the copy of the repository the service runs from, or brings it up to date, from
--ref (main) of --from (${REPOSITORY}): it is made beside the one running, its packages installed,
and put in place once it is whole, and the service restarted on it if it is installed.

install writes the agent, ~/Library/LaunchAgents/${LABEL}.plist, and starts it. It takes:
  --drive-folder <id>, --sign-in <file>, or --lessons <folder>   the lessons it keeps, as the server takes them
  --changes <file>       the change log (~/Library/Application Support/OpenPresent/lesson-changes.log)
  --port 8787            the port it listens on, on 127.0.0.1 alone
  --public-host <name> [--tunnel-port 8788] [--access-team <name> --access-audience <tag>]
                         to be reached through a Cloudflare Tunnel, pointed at --tunnel-port, behind Cloudflare
                         Access (see the README): without the team and tag it lists its tools there and calls none
  --node <path>          the Node to run it with (the one running this: ${process.execPath})
  and the server's limits, passed on as given: ${PASSED_ON.map((name) => `--${name}`).join(', ')}
  (--max-waiting is ${SERVICE_WAITING} unless given)

stop stops it until it is started again or the user logs in again; uninstall stops it and takes
the agent away, and leaves the copy, the logs and the change log.`;

/**
 * How the service is reached, from the server's arguments: from this Mac
 * alone, or through Cloudflare too, in set-up mode or with Access's token
 * checked. Set-up mode is said as a warning, so that an install that left out
 * the team and the tag, as after Node was upgraded, is not passed over.
 */
function reachOf(serverArgs: string[]): string {
  const value = (name: string): string | undefined => {
    const at = serverArgs.indexOf(`--${name}`);
    return at === -1 ? undefined : serverArgs[at + 1];
  };
  const [port, host, tunnelPort, team] = [value('port'), value('public-host'), value('tunnel-port'), value('access-team')];
  if (host === undefined) return `It is reached from this Mac alone, at port ${port}: nothing reaches it through Cloudflare.`;
  if (team === undefined)
    return `Warning: it is in set-up mode. Through Cloudflare, for ${host} at port ${tunnelPort}, it lists its tools and calls none, as it was not given --access-team and --access-audience. Once Cloudflare Access is in front of that name, install it again with them.`;
  return `Through Cloudflare, for ${host} at port ${tunnelPort}, it takes only what Cloudflare Access signed in, for the team ${team}; and this Mac at port ${port}.`;
}

/** The server's arguments as the agent's file has them, after the Node and the server it runs. */
function serverArgsIn(path: string): string[] {
  const array = /<key>ProgramArguments<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(readFileSync(path, 'utf8'))?.[1] ?? '';
  // As escaped wrote them.
  const unescaped = (text: string): string => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return [...array.matchAll(/<string>([^<]*)<\/string>/g)].map((found) => unescaped(found[1]!)).slice(2);
}

/** The agent's state in launchd: not loaded, or loaded and running as a process, or loaded and not running. */
async function stateOf(io: ServiceIo): Promise<{ loaded: false } | { loaded: true; pid: number | null; lastExit: string | null }> {
  const { code, out } = await io.run('launchctl', ['print', `gui/${io.uid}/${LABEL}`]);
  if (code !== 0) return { loaded: false };
  const pid = /^\s*pid = (\d+)$/m.exec(out)?.[1];
  return { loaded: true, pid: pid === undefined ? null : Number(pid), lastExit: /^\s*last exit code = (.+)$/m.exec(out)?.[1] ?? null };
}

/** Whether the agent at that place was written here: one that was not is never written over or taken away. */
function writtenHere(path: string): boolean {
  return readFileSync(path, 'utf8').split('\n')[1] === WRITTEN_HERE;
}

/** The ExitTimeOut the agent's file gives, to know how long to wait for it to stop. */
function stopSecondsIn(path: string): number {
  return Number(/<key>ExitTimeOut<\/key>\s*<integer>(\d+)<\/integer>/.exec(readFileSync(path, 'utf8'))?.[1] ?? 60);
}

async function stop(io: ServiceIo): Promise<void> {
  const places = placesOf(io.home);
  if (!(await stateOf(io)).loaded) {
    io.out('The service is not running.');
    return;
  }
  const seconds = existsSync(places.agent) ? stopSecondsIn(places.agent) : 60;
  io.out(`Stopping the service: it finishes what it has taken first, which can take up to ${seconds} seconds.`);
  // launchd sends it SIGTERM once, and ends it if it has not stopped by the ExitTimeOut.
  await io.run('launchctl', ['bootout', `gui/${io.uid}/${LABEL}`]);
  for (let waited = 0; (await stateOf(io)).loaded; waited += 1) {
    if (waited > seconds + 15) throw new UsageError(`The service has not stopped after ${waited} seconds. See ${places.log}.`);
    await io.wait(1000);
  }
  io.out('Stopped.');
}

const LAUNCHD_LOG_BYTES = 1024 * 1024;

/** Starts the agent from its file, and waits to see the server listening, or says why it is not. */
async function start(io: ServiceIo): Promise<boolean> {
  const places = placesOf(io.home);
  if (!existsSync(places.agent)) throw new UsageError(`The service is not installed: install it with npm run mcp:service -- install.`);
  if ((await stateOf(io)).loaded) {
    io.out('The service is running already.');
    return true;
  }
  // launchd's own log has only what Node says itself, a warning or a fault past catching that ends it, and what is said before the server's log is open:
  // a few lines a start, and starts are 30 seconds apart at the least. Past a mebibyte it is set aside as the service starts.
  if (existsSync(places.launchdLog) && statSync(places.launchdLog).size > LAUNCHD_LOG_BYTES) renameSync(places.launchdLog, `${places.launchdLog}.1`);
  const from = existsSync(places.log) ? statSync(places.log).size : 0;
  const loaded = await io.run('launchctl', ['bootstrap', `gui/${io.uid}`, places.agent]);
  if (loaded.code !== 0) throw new UsageError(`launchd did not take the service: ${(loaded.err || loaded.out).trim()}`);
  // Starting Chrome and reading the steps takes some seconds; one that cannot start says why in its log and ends.
  for (let waited = 0; waited < 120; waited += 1) {
    await io.wait(1000);
    const said = sinceIn(places.log, from);
    const listening = said.find((line) => line.includes(LISTENING));
    if (listening) {
      io.out(`Started: ${listening.slice(listening.indexOf(LISTENING) + LISTENING.length)}`);
      return true;
    }
    const state = await stateOf(io);
    if (state.loaded && state.pid === null && said.length > 0) {
      io.out(`It did not start. It says:\n${said.map((line) => `  ${line}`).join('\n')}\nlaunchd starts it again every 30 seconds until it can, or until it is stopped.`);
      return false;
    }
  }
  io.out(`It has not said it is listening after two minutes. See ${places.log} and ${places.launchdLog}.`);
  return false;
}

/** The bytes of a file from one place in it to another, and no more of it. */
function bytesIn(path: string, from: number, to: number): Buffer {
  const file = openSync(path, 'r');
  try {
    const bytes = Buffer.alloc(Math.max(0, to - from));
    let read = 0;
    while (read < bytes.length) {
      const came = readSync(file, bytes, read, bytes.length - read, from + read);
      // Shorter than it was when it was looked at.
      if (came === 0) break;
      read += came;
    }
    return bytes.subarray(0, read);
  } finally {
    closeSync(file);
  }
}

const linesOf = (bytes: Buffer): string[] =>
  bytes
    .toString('utf8')
    .split('\n')
    .filter((line) => line !== '');

/** The log's lines from the given byte on, or all of it if it has been begun again since. What came before is not read. */
function sinceIn(path: string, from: number): string[] {
  if (!existsSync(path)) return [];
  const size = statSync(path).size;
  return linesOf(bytesIn(path, size >= from ? from : 0, size));
}

/** How much of the log's end is read first for its last lines, in bytes: twice as much each time it does not hold them. */
const LOG_END_BYTES = 64 * 1024;

/**
 * The last lines of the log, so many of them. The log may be as large as
 * the server keeps it, 10 MiB unless it is told another size, so only its
 * end is read, and more of it only if that does not hold the lines.
 */
function lastIn(path: string, count: number): string[] {
  if (!existsSync(path)) return [];
  const size = statSync(path).size;
  for (let most = LOG_END_BYTES; ; most *= 2) {
    const from = Math.max(0, size - most);
    const end = bytesIn(path, from, size);
    // Read from part way through the log, what comes before the first line end is the rest of a line, and not a line.
    const firstEnd = end.indexOf(0x0a);
    const lines = from === 0 ? linesOf(end) : firstEnd === -1 ? [] : linesOf(end.subarray(firstEnd + 1));
    if (from === 0 || lines.length >= count) return lines.slice(-count);
  }
}

async function install(args: string[], io: ServiceIo): Promise<void> {
  const places = placesOf(io.home);
  const settings = settingsOf(args, io);
  if (!existsSync(join(settings.copy, 'mcp', 'main.ts'))) throw new UsageError(`There is no copy of the server to run at ${settings.copy}: make it with npm run mcp:service -- update.`);
  if (existsSync(places.agent) && !writtenHere(places.agent)) throw new UsageError(`There is an agent at ${places.agent} that this did not write: it is not written over. Move it away first if it is to be replaced.`);
  await stop(io);
  mkdirSync(dirname(places.agent), { recursive: true });
  mkdirSync(places.logs, { recursive: true, mode: 0o700 });
  // Written beside its place and moved there, so that launchd never reads half of one.
  const beside = await writtenBeside(dirname(places.agent), agentOf(settings, places), 0o644);
  const checked = await io.run('plutil', ['-lint', beside]);
  if (checked.code !== 0) {
    rmSync(beside, { force: true });
    throw new Error(`The agent written is not a property list launchd can read: ${checked.out.trim()}`);
  }
  await movedIntoPlace(beside, places.agent);
  io.out(`Wrote ${places.agent}: it runs ${settings.copy} with Node at ${settings.node}, and is given ${settings.stopSeconds} seconds to stop.`);
  io.out(reachOf(settings.serverArgs));
  await start(io);
}

async function uninstall(io: ServiceIo): Promise<void> {
  const places = placesOf(io.home);
  if (!existsSync(places.agent)) {
    io.out('The service is not installed.');
    return;
  }
  if (!writtenHere(places.agent)) throw new UsageError(`The agent at ${places.agent} was not written by this: it is not taken away.`);
  await stop(io);
  rmSync(places.agent);
  io.out(`Took away ${places.agent}. Left as they are: the copy it ran from, ${places.copy}; its logs, in ${places.logs}; and the change log.`);
}

async function status(io: ServiceIo): Promise<void> {
  const places = placesOf(io.home);
  if (!existsSync(places.agent)) io.out(`The service is not installed: there is no ${places.agent}.`);
  else {
    const state = await stateOf(io);
    io.out(
      !state.loaded
        ? 'The service is installed, and stopped: npm run mcp:service -- start starts it.'
        : state.pid !== null
          ? `The service is running, as process ${state.pid}.`
          : state.lastExit === '0'
            ? // Ended as told to, by a signal from outside launchd: launchd leaves it so.
              'The service is installed and not running: it was told to stop, and did. npm run mcp:service -- restart starts it.'
            : `The service is installed and not running: it ended${state.lastExit === null ? '' : ` with ${state.lastExit}`}, and launchd starts it again every 30 seconds.`,
    );
    const node = /<key>ProgramArguments<\/key>\s*<array>\s*<string>([^<]*)<\/string>/.exec(readFileSync(places.agent, 'utf8'))?.[1];
    if (node && !existsSync(node)) io.out(`The Node it runs with, ${node}, is not there any more: install it again, which takes the Node running this.`);
    else if (node) io.out(`It runs with Node at ${node}.`);
    io.out(reachOf(serverArgsIn(places.agent)));
  }
  const commit = await io.run('git', ['-C', places.copy, 'log', '-1', '--format=%h %cs %s']);
  io.out(commit.code === 0 ? `It runs from ${places.copy}, at ${commit.out.trim()}.` : `There is no copy to run at ${places.copy}.`);
  const last = lastIn(places.log, 5);
  if (last.length > 0) io.out(`The last of its log, ${places.log}:\n${last.map((line) => `  ${line}`).join('\n')}`);
}

/** Runs a step of making the copy, refusing in plain words with what it printed if it fails. */
async function step(io: ServiceIo, what: string, program: string, args: string[], cwd?: string): Promise<string> {
  io.out(`${what}...`);
  const { code, out, err } = await io.run(program, args, cwd);
  if (code !== 0) throw new UsageError(`${what} failed:\n${(err || out).trim()}`);
  return out;
}

async function update(args: string[], io: ServiceIo): Promise<void> {
  const places = placesOf(io.home);
  let values;
  try {
    values = parseArgs({ args, options: { from: { type: 'string' }, ref: { type: 'string' } } }).values;
  } catch (error) {
    throw new UsageError(`${pageMessage(error)}\n\n${USAGE}`);
  }
  const from = values.from ?? REPOSITORY;
  const ref = values.ref ?? 'main';
  const made = `${places.copy}.new`;
  const before = `${places.copy}.before`;
  // Left by an update that went wrong part way: it was never run.
  rmSync(made, { recursive: true, force: true });
  mkdirSync(dirname(places.copy), { recursive: true });
  // After --, what --from gives is the place to copy from, even one that begins as an option would.
  await step(io, `Copying ${ref} of ${from}`, 'git', ['clone', '--quiet', '--depth', '1', '--branch', ref, '--', from, made]);
  // At the commit itself rather than on a branch, as nothing is to be done in it.
  await step(io, 'Leaving it at its commit', 'git', ['-C', made, 'checkout', '--quiet', '--detach']);
  await step(io, 'Installing its packages', 'npm', ['ci', '--no-audit', '--no-fund'], made);
  await step(io, "Installing the Chrome its Playwright uses, if it is not there yet", 'npx', ['playwright', 'install', 'chromium'], made);
  const commit = (await step(io, 'Reading its commit', 'git', ['-C', made, 'log', '-1', '--format=%h %cs %s'])).trim();

  const installed = existsSync(places.agent);
  const running = (await stateOf(io)).loaded;
  if (running) await stop(io);
  rmSync(before, { recursive: true, force: true });
  if (existsSync(places.copy)) renameSync(places.copy, before);
  renameSync(made, places.copy);
  if (installed && running && !(await start(io))) {
    io.out(`The copy at ${commit} did not start: putting the one before back.`);
    await stop(io);
    renameSync(places.copy, made);
    if (existsSync(before)) renameSync(before, places.copy);
    await start(io);
    throw new UsageError(`The service was not brought up to ${commit}: what that copy said is above, and it is kept at ${made}.`);
  }
  rmSync(before, { recursive: true, force: true });
  io.out(`The copy at ${places.copy} is at ${commit}.${installed && !running ? ' The service is installed and stopped: start it with npm run mcp:service -- start.' : installed ? '' : ' Install the service with npm run mcp:service -- install.'}`);
}

/** Runs the service command. */
export async function service(args: string[], io: ServiceIo): Promise<void> {
  const [verb, ...rest] = args;
  switch (verb) {
    case 'update':
      return update(rest, io);
    case 'install':
      return install(rest, io);
    case 'uninstall':
      return uninstall(io);
    case 'start':
      await start(io);
      return;
    case 'stop':
      return stop(io);
    case 'restart':
      await stop(io);
      await start(io);
      return;
    case 'status':
      return status(io);
    default:
      throw new UsageError(USAGE);
  }
}
