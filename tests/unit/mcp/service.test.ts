import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LIMITS } from '../../../mcp/command.ts';
import { LABEL, agentOf, placesOf, service, settingsOf, stopSecondsOf } from '../../../mcp/service.ts';
import type { ServiceIo } from '../../../mcp/service.ts';

/**
 * The command that runs the MCP server as a launchd agent, run against a
 * home folder made for each test and a launchd, git and npm of the test's
 * own, so that nothing here touches the user's own launchd or packages.
 */

let home: string;
let places: ReturnType<typeof placesOf>;
let said: string[];
let ran: string[];
/** The test's launchd: whether the agent is loaded, its process, and whether the server it starts can start. */
let launchd: { loaded: boolean; pid: number | null; starts: boolean; lastExit: string };
/** Whether the copy made by update is one that starts. */
let madeStarts: boolean;

const NODE = process.execPath;
const io = (): ServiceIo => ({
  home,
  uid: 501,
  node: NODE,
  out: (line) => said.push(line),
  wait: () => Promise.resolve(),
  run: (program, args, cwd) => {
    ran.push([program, ...args].join(' ') + (cwd ? ` (in ${cwd})` : ''));
    const done = (code = 0, out = '') => Promise.resolve({ code, out, err: code === 0 ? '' : 'it failed' });
    if (program === 'launchctl' && args[0] === 'print') return launchd.loaded ? done(0, `${LABEL} = {\n\tstate = ${launchd.pid ? 'running' : 'not running'}\n${launchd.pid ? `\tpid = ${launchd.pid}\n` : ''}\tlast exit code = ${launchd.lastExit}\n}`) : done(113);
    if (program === 'launchctl' && args[0] === 'bootstrap') {
      launchd.loaded = true;
      // As the server does: it says where it is listening, or why it cannot start, and ends.
      const starts = launchd.starts && !readFileSync(join(places.copy, 'mcp', 'main.ts'), 'utf8').includes('fails');
      appendFileSync(places.log, starts ? `2026-12-20T10:00:00.000Z The OpenPresent MCP server is at http://127.0.0.1:8787/mcp, keeping the lessons in somewhere.\n` : '2026-12-20T10:00:00.000Z Say where to log the changes made, with --changes.\n');
      launchd.pid = starts ? 4242 : null;
      launchd.lastExit = starts ? '(never exited)' : '1';
      return done();
    }
    if (program === 'launchctl' && args[0] === 'bootout') {
      launchd.loaded = false;
      launchd.pid = null;
      return done();
    }
    if (program === 'git' && args[0] === 'clone') {
      const made = args.at(-1)!;
      mkdirSync(join(made, 'mcp'), { recursive: true });
      writeFileSync(join(made, 'mcp', 'main.ts'), madeStarts ? 'the new server' : 'a server that fails');
      return done();
    }
    if (program === 'git' && args.includes('log')) return existsSync(args[1]!) ? done(0, 'abc1234 2026-12-20 The latest\n') : done(128);
    return done();
  },
});

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'op-service-'));
  places = placesOf(home);
  said = [];
  ran = [];
  launchd = { loaded: false, pid: null, starts: true, lastExit: '(never exited)' };
  madeStarts = true;
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

/** A copy to run from, as update makes. */
function makeCopy(content = 'the server'): void {
  mkdirSync(join(places.copy, 'mcp'), { recursive: true });
  writeFileSync(join(places.copy, 'mcp', 'main.ts'), content);
}

const DRIVE = ['--drive-folder', 'folder-id'];
const TUNNEL = ['--public-host', 'openpresent.example.org', '--access-team', 'school', '--access-audience', 'a'.repeat(64)];

describe('the agent written', () => {
  it('runs the copy with the Node given, on the store, change log, port and log, and passes on the limits', () => {
    const settings = settingsOf([...DRIVE, ...TUNNEL, '--max-seconds', '90', '--port', '8797'], io());
    expect(settings.serverArgs).toEqual([
      '--drive-folder',
      'folder-id',
      '--sign-in',
      places.signIn,
      '--changes',
      places.changes,
      '--port',
      '8797',
      '--log',
      places.log,
      '--public-host',
      'openpresent.example.org',
      '--tunnel-port',
      '8788',
      ...TUNNEL.slice(2),
      '--max-waiting',
      '4',
      '--max-seconds',
      '90',
    ]);
    const agent = agentOf(settings, places);
    expect(agent).toContain(`<string>${NODE}</string>\n    <string>${places.copy}/mcp/main.ts</string>`);
    expect(agent).toContain(`<key>WorkingDirectory</key>\n  <string>${places.copy}</string>`);
    expect(agent).toContain('<key>KeepAlive</key>\n  <dict>\n    <key>SuccessfulExit</key>\n    <false/>');
    expect(agent).toContain(`<key>StandardErrorPath</key>\n  <string>${places.launchdLog}</string>`);
    expect(agent).toContain('<key>Umask</key>\n  <integer>63</integer>');
    // Waiting four, ninety seconds each, and a read and a save in Drive.
    expect(agent).toContain(`<key>ExitTimeOut</key>\n  <integer>${5 * (90 + 120) + 30 + 30}</integer>`);
    // Nothing of the repository's working folder: it runs from the copy alone.
    expect(agent).not.toContain(process.cwd());
  });

  it('is given as long to stop as the server can take, from its limits', () => {
    expect(stopSecondsOf({ seconds: 120, waiting: 4, driveSeconds: 60, sendingSeconds: 30 })).toBe(1260);
    expect(stopSecondsOf({ seconds: 120, waiting: 4, driveSeconds: null, sendingSeconds: 30 })).toBe(660);
    expect(settingsOf(['--lessons', home, '--max-waiting', '1'], io()).stopSeconds).toBe(2 * 120 + 30 + 30);
  });

  it('is refused without the lessons it keeps, or with half of how Access is checked', () => {
    // In the server's own words, as it is the server's check that refuses them, and with how the service is used after.
    expect(() => settingsOf([], io())).toThrow('Say which folder of lessons to keep, with --lessons or --drive-folder.\n\nUsage:\n  npm run mcp:service -- update');
    expect(() => settingsOf([...DRIVE, '--lessons', home], io())).toThrow('Give --lessons or --drive-folder, not both.');
    expect(() => settingsOf([...DRIVE, '--public-host', 'openpresent.example.org', '--access-team', 'school'], io())).toThrow('--access-team and --access-audience go together.');
    expect(() => settingsOf([...DRIVE, '--access-team', 'school', '--access-audience', 'a'.repeat(64)], io())).toThrow('--access-team and --access-audience are for --public-host.');
    expect(settingsOf([...DRIVE, '--public-host', 'openpresent.example.org', '--tunnel-port', '9000'], io()).serverArgs.join(' ')).toContain('--public-host openpresent.example.org --tunnel-port 9000 --max-waiting');
    expect(() => settingsOf([...DRIVE, '--tunnel-port', '9000'], io())).toThrow('--tunnel-port is for --public-host.');
    expect(() => settingsOf([...DRIVE, '--node', join(home, 'no-node')], io())).toThrow(`There is no Node at ${join(home, 'no-node')}.`);
    expect(() => settingsOf([...DRIVE, '--max-seconds', 'soon'], io())).toThrow('--max-seconds must be a whole number from 1 to 9007199254740991.');
    // A number past what the server takes is one it would refuse at every start.
    expect(() => settingsOf([...DRIVE, '--max-seconds', '9007199254740992'], io())).toThrow('--max-seconds must be a whole number from 1 to 9007199254740991.');
  });

  it('is refused a name, team, tag or port the server would refuse, rather than leave launchd starting it again every thirty seconds', () => {
    const host = ['--public-host', 'openpresent.example.org'];
    expect(() => settingsOf([...DRIVE, '--public-host', 'https://openpresent.example.org'], io())).toThrow('--public-host must be the name the server is reached at through Cloudflare');
    expect(settingsOf([...DRIVE, '--public-host', 'OpenPresent.Example.org'], io()).serverArgs.join(' ')).toContain('--public-host openpresent.example.org ');
    expect(() => settingsOf([...DRIVE, ...host, '--access-team', 'school.cloudflareaccess.com', '--access-audience', 'a'.repeat(64)], io())).toThrow('--access-team must be the team name alone');
    expect(() => settingsOf([...DRIVE, ...host, '--access-team', 'school', '--access-audience', 'not-a-tag'], io())).toThrow("--access-audience must be the application's audience tag");
    expect(() => settingsOf([...DRIVE, '--port', '80000'], io())).toThrow('--port must be a whole number from 1 to 65535.');
    expect(() => settingsOf([...DRIVE, ...host, '--tunnel-port', 'next'], io())).toThrow('--tunnel-port must be a whole number from 1 to 65535.');
    expect(() => settingsOf([...DRIVE, ...host, '--tunnel-port', '8787'], io())).toThrow('--tunnel-port must be another port than --port.');
  });

  it('is refused every limit that is no whole number, whichever kind of lessons it keeps', () => {
    for (const name of Object.keys(LIMITS)) {
      for (const store of [DRIVE, ['--lessons', home]]) {
        for (const wrong of ['soon', '0', '1.5']) expect(() => settingsOf([...store, `--${name}`, wrong], io()), `${name} ${wrong}`).toThrow(`--${name} must be a whole number from 1 to 9007199254740991.`);
      }
    }
  });

  it('is refused what the server takes and a service cannot be run with: any port that is free, and a limit that is no number for a store that does not use it', () => {
    // The server takes 0 for any port that is free, as a test asks of it. A service is reached at the port it was installed with.
    expect(() => settingsOf([...DRIVE, '--port', '0'], io())).toThrow('--port must be a whole number from 1 to 65535.');
    expect(() => settingsOf([...DRIVE, '--public-host', 'openpresent.example.org', '--tunnel-port', '0'], io())).toThrow('--tunnel-port must be a whole number from 1 to 65535.');
    // The server does not read --drive-seconds when the lessons are in a folder on this Mac.
    expect(() => settingsOf(['--lessons', home, '--drive-seconds', 'soon'], io())).toThrow('--drive-seconds must be a whole number from 1 to 9007199254740991.');
  });

  it('is refused a value that the server would take as an option, or a folder that is not Drive\u2019s, and writes a Drive address as its id', () => {
    expect(() => settingsOf(['--drive-folder=--public-host=evil.example.org'], io())).toThrow('--drive-folder must be the id of a folder in Google Drive');
    expect(() => settingsOf(['--drive-folder', 'folder id'], io())).toThrow('--drive-folder must be the id of a folder in Google Drive');
    expect(settingsOf(['--drive-folder', 'https://drive.google.com/drive/folders/abc_D-1?usp=sharing'], io()).serverArgs.slice(0, 2)).toEqual(['--drive-folder', 'abc_D-1']);
    // A folder whose id begins with a dash is given to the server joined to its option, where it can be read as nothing else.
    expect(settingsOf(['--drive-folder', '-abc_D-1'], io()).serverArgs[0]).toBe('--drive-folder=-abc_D-1');
    expect(settingsOf(['--drive-folder=-abc_D-1'], io()).serverArgs[0]).toBe('--drive-folder=-abc_D-1');
    expect(settingsOf(['--drive-folder', 'https://drive.google.com/drive/folders/-abc_D-1'], io()).serverArgs[0]).toBe('--drive-folder=-abc_D-1');
    expect(settingsOf(['--drive-folder=--public-host'], io()).serverArgs[0]).toBe('--drive-folder=--public-host');
    expect(() => settingsOf(['--drive-folder', '--public-host'], io())).toThrow("Option '--drive-folder' argument is ambiguous.");
    // An id longer than Drive's are is one the server would refuse at every start.
    expect(settingsOf([`--drive-folder=${'x'.repeat(200)}`], io()).serverArgs[1]).toBe('x'.repeat(200));
    expect(() => settingsOf([`--drive-folder=${'x'.repeat(201)}`], io())).toThrow('--drive-folder must be the id of a folder in Google Drive');
    expect(() => settingsOf([`--drive-folder=https://drive.google.com/drive/folders/${'x'.repeat(201)}`], io())).toThrow('--drive-folder must be the id of a folder in Google Drive');
    // An option of the server's or of signing in, mistyped after --drive-folder, is no folder here either.
    for (const slip of ['--help', '--log', '--client']) expect(() => settingsOf(['--drive-folder', slip], io()), slip).toThrow("Option '--drive-folder' argument is ambiguous.");
    expect(() => settingsOf(['--drive-folder', '--changes', '/tmp/changes.log'], io())).toThrow("Option '--drive-folder' argument is ambiguous.");
    expect(() => settingsOf([...DRIVE, '--max-steps=--public-host=evil.example.org'], io())).toThrow('--max-steps must be a whole number from 1 to 9007199254740991.');
    expect(() => settingsOf([...DRIVE, '--log-bytes', '1e9'], io())).toThrow('--log-bytes must be a whole number from 1 to 9007199254740991.');
  });

  it('is refused lessons in Documents, Desktop or Downloads, which macOS keeps from what launchd starts', () => {
    for (const folder of ['Documents', 'Desktop', 'Downloads']) {
      expect(() => settingsOf(['--lessons', join(home, folder, 'Lessons')], io()), folder).toThrow(`macOS keeps what launchd starts out of ${join(home, folder)}`);
    }
    expect(() => settingsOf([...DRIVE, '--changes', join(home, 'Documents', 'changes.log')], io())).toThrow('--changes is in');
    expect(settingsOf(['--lessons', join(home, 'Lessons')], io()).serverArgs).toContain(join(home, 'Lessons'));
  });

  it('is refused lessons that reach Documents by a link', () => {
    mkdirSync(join(home, 'Documents', 'Lessons'), { recursive: true });
    symlinkSync(join(home, 'Documents', 'Lessons'), join(home, 'Lessons'));
    expect(() => settingsOf(['--lessons', join(home, 'Lessons')], io())).toThrow(`--lessons is in ${join(home, 'Documents')}`);
    expect(() => settingsOf(['--lessons', join(home, 'Lessons', 'new', 'deeper')], io())).toThrow(`--lessons is in ${join(home, 'Documents')}`);
  });

  // The disk of a Mac, as macOS makes it, takes a name in any capitals as the same.
  it.runIf(process.platform === 'darwin')('is refused lessons in Documents named in other capitals, as the file system takes them as the same', () => {
    mkdirSync(join(home, 'Documents'), { recursive: true });
    expect(() => settingsOf(['--lessons', join(home, 'documents', 'Lessons')], io())).toThrow(`--lessons is in ${join(home, 'Documents')}`);
    expect(() => settingsOf(['--lessons', join(home, 'DESKTOP')], io())).toThrow(`--lessons is in ${join(home, 'Desktop')}`);
  });

  it.runIf(process.platform === 'darwin')('is a property list launchd can read', () => {
    const path = join(home, 'agent.plist');
    writeFileSync(path, agentOf(settingsOf([...DRIVE, ...TUNNEL], io()), places));
    expect(execFileSync('plutil', ['-lint', path], { encoding: 'utf8' })).toContain('OK');
    expect(JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', path], { encoding: 'utf8' })).Label).toBe(LABEL);
  });
});

describe('installing it', () => {
  it('writes the agent and starts it, and says where it is listening', async () => {
    makeCopy();
    await service(['install', ...DRIVE], io());
    expect(readFileSync(places.agent, 'utf8')).toContain('<string>folder-id</string>');
    expect(ran).toContain(`launchctl bootstrap gui/501 ${places.agent}`);
    expect(said.at(-1)).toBe('Started: http://127.0.0.1:8787/mcp, keeping the lessons in somewhere.');
    // Nothing is left of the file it was written to, beside its place.
    expect(readdirSync(dirname(places.agent))).toEqual([`${LABEL}.plist`]);
  });

  it('sets launchd\u2019s own log aside as it starts the service, once that is past a mebibyte, keeping one before it', async () => {
    makeCopy();
    mkdirSync(dirname(places.launchdLog), { recursive: true });
    writeFileSync(places.launchdLog, 'x'.repeat(1024 * 1024 + 1));
    writeFileSync(`${places.launchdLog}.1`, 'older');
    await service(['install', ...DRIVE], io());
    expect(statSync(`${places.launchdLog}.1`).size).toBe(1024 * 1024 + 1);
    expect(existsSync(places.launchdLog)).toBe(false);
    await service(['stop'], io());
    writeFileSync(places.launchdLog, 'Node said this as it ended\n');
    await service(['start'], io());
    expect(readFileSync(places.launchdLog, 'utf8')).toBe('Node said this as it ended\n');
  });

  it('writes its own agent again, stopping it first, but never one it did not write', async () => {
    makeCopy();
    await service(['install', ...DRIVE], io());
    ran = [];
    await service(['install', ...DRIVE, '--port', '8797'], io());
    expect(ran.indexOf(`launchctl bootout gui/501/${LABEL}`)).toBeLessThan(ran.indexOf(`launchctl bootstrap gui/501 ${places.agent}`));
    expect(readFileSync(places.agent, 'utf8')).toContain('<string>8797</string>');

    writeFileSync(places.agent, '<?xml version="1.0"?>\n<plist>someone else\'s</plist>\n');
    await expect(service(['install', ...DRIVE], io())).rejects.toThrow('that this did not write: it is not written over');
    await expect(service(['uninstall'], io())).rejects.toThrow('was not written by this: it is not taken away');
    expect(readFileSync(places.agent, 'utf8')).toContain("someone else's");
  });

  it('is refused with no copy to run', async () => {
    await expect(service(['install', ...DRIVE], io())).rejects.toThrow(`There is no copy of the server to run at ${places.copy}: make it with npm run mcp:service -- update.`);
    expect(existsSync(places.agent)).toBe(false);
  });

  it('says why the server did not start, as its log has it', async () => {
    makeCopy();
    launchd.starts = false;
    await service(['install', ...DRIVE], io());
    expect(said.at(-1)).toContain('It did not start. It says:\n  2026-12-20T10:00:00.000Z Say where to log the changes made, with --changes.');
  });
});

describe('stopping, starting and taking it away', () => {
  it('says how it is reached, as it is installed and in its status, and warns of set-up mode plainly', async () => {
    makeCopy();
    const lastSaid = async (args: string[]): Promise<string[]> => {
      said = [];
      await service(args, io());
      return said;
    };
    const LOCAL = 'It is reached from this Mac alone, at port 8787: nothing reaches it through Cloudflare.';
    expect(await lastSaid(['install', ...DRIVE])).toContain(LOCAL);
    expect(await lastSaid(['status'])).toContain(LOCAL);
    const SETTING_UP =
      'Warning: it is in set-up mode. Through Cloudflare, for openpresent.example.org at port 8788, it lists its tools and calls none, as it was not given --access-team and --access-audience. Once Cloudflare Access is in front of that name, install it again with them.';
    expect(await lastSaid(['install', ...DRIVE, '--public-host', 'openpresent.example.org'])).toContain(SETTING_UP);
    expect(await lastSaid(['status'])).toContain(SETTING_UP);
    const STRICT = 'Through Cloudflare, for openpresent.example.org at port 8788, it takes only what Cloudflare Access signed in, for the team school; and this Mac at port 8787.';
    expect(await lastSaid(['install', ...DRIVE, ...TUNNEL])).toContain(STRICT);
    expect(await lastSaid(['status'])).toContain(STRICT);
  });

  it('stops and starts it, and says what it is', async () => {
    makeCopy();
    await service(['install', ...DRIVE], io());
    await service(['status'], io());
    expect(said).toContain('The service is running, as process 4242.');
    expect(said).toContain(`It runs with Node at ${NODE}.`);
    expect(said).toContain(`It runs from ${places.copy}, at abc1234 2026-12-20 The latest.`);
    await service(['stop'], io());
    expect(said).toContain('Stopping the service: it finishes what it has taken first, which can take up to 1260 seconds.');
    expect(launchd.loaded).toBe(false);
    said = [];
    await service(['status'], io());
    expect(said[0]).toBe('The service is installed, and stopped: npm run mcp:service -- start starts it.');
    await service(['start'], io());
    expect(launchd.loaded).toBe(true);

    // Ended by a signal from outside launchd, it is not started again; ended by a fault, it is.
    Object.assign(launchd, { pid: null, lastExit: '0' });
    said = [];
    await service(['status'], io());
    expect(said[0]).toBe('The service is installed and not running: it was told to stop, and did. npm run mcp:service -- restart starts it.');
    Object.assign(launchd, { lastExit: '1' });
    said = [];
    await service(['status'], io());
    expect(said[0]).toBe('The service is installed and not running: it ended with 1, and launchd starts it again every 30 seconds.');
  });

  it('says the last five lines of its log in its status, however long the log and its lines are', async () => {
    makeCopy();
    await service(['install', ...DRIVE], io());
    // Longer than is read of the log at once, with one line longer than that again, and a letter of more than one byte at a line's start.
    const long = `long ${'x'.repeat(200 * 1024)}`;
    writeFileSync(places.log, [...Array.from({ length: 5000 }, (_, at) => `line ${at} ${'y'.repeat(40)}`), 'fifth from last', long, '', 'é third from last', 'second from last', 'last', ''].join('\n'));
    said = [];
    await service(['status'], io());
    expect(said.at(-1)).toBe(`The last of its log, ${places.log}:\n  fifth from last\n  ${long}\n  é third from last\n  second from last\n  last`);
    // The end of a line that the part read begins in the middle of is no line: the fifth from last is said whole, however long.
    writeFileSync(places.log, ['before', long, 'fourth', 'third', 'second', 'last', ''].join('\n'));
    await service(['status'], io());
    expect(said.at(-1)).toBe(`The last of its log, ${places.log}:\n  ${long}\n  fourth\n  third\n  second\n  last`);
    // A log shorter than five lines is said whole, and one with nothing in it not at all.
    writeFileSync(places.log, 'only\n');
    await service(['status'], io());
    expect(said.at(-1)).toBe(`The last of its log, ${places.log}:\n  only`);
    writeFileSync(places.log, '');
    await service(['status'], io());
    expect(said.at(-1)).toContain('It runs from');
  });

  it('says why it did not start from what its log has said since, and from all of a log begun again', async () => {
    makeCopy();
    await service(['install', ...DRIVE], io());
    await service(['stop'], io());
    launchd.starts = false;
    writeFileSync(places.log, 'said before\n'.repeat(1000));
    await service(['start'], io());
    expect(said.at(-1)).toBe('It did not start. It says:\n  2026-12-20T10:00:00.000Z Say where to log the changes made, with --changes.\nlaunchd starts it again every 30 seconds until it can, or until it is stopped.');
    // The log set aside as full while it started: what is said is all of the new one.
    await service(['stop'], io());
    const starting: ServiceIo = {
      ...io(),
      run: (program, args, cwd) => {
        if (program === 'launchctl' && args[0] === 'bootstrap') writeFileSync(places.log, 'the new log begins\n');
        return io().run(program, args, cwd);
      },
    };
    await service(['start'], starting);
    expect(said.at(-1)).toContain('It did not start. It says:\n  the new log begins\n  2026-12-20T10:00:00.000Z Say where to log the changes made, with --changes.\nlaunchd');
  });

  it('takes away the agent it wrote, and leaves the copy, the logs and the change log', async () => {
    makeCopy();
    await service(['install', ...DRIVE], io());
    await service(['uninstall'], io());
    expect(launchd.loaded).toBe(false);
    expect(existsSync(places.agent)).toBe(false);
    expect(existsSync(places.copy)).toBe(true);
    expect(existsSync(places.log)).toBe(true);
    said = [];
    await service(['status'], io());
    expect(said[0]).toBe(`The service is not installed: there is no ${places.agent}.`);
  });
});

describe('bringing the copy up to date', () => {
  it('makes the copy from main of GitHub, its packages and its Chrome, at its commit', async () => {
    await service(['update'], io());
    expect(ran).toEqual([
      `git clone --quiet --depth 1 --branch main -- https://github.com/bcransto/open-present.git ${places.copy}.new`,
      `git -C ${places.copy}.new checkout --quiet --detach`,
      `npm ci --no-audit --no-fund (in ${places.copy}.new)`,
      `npx playwright install chromium (in ${places.copy}.new)`,
      `git -C ${places.copy}.new log -1 --format=%h %cs %s`,
      `launchctl print gui/501/${LABEL}`,
    ]);
    expect(readFileSync(join(places.copy, 'mcp', 'main.ts'), 'utf8')).toBe('the new server');
    expect(said.at(-1)).toBe(`The copy at ${places.copy} is at abc1234 2026-12-20 The latest. Install the service with npm run mcp:service -- install.`);
  });

  it('puts the new copy in place of the running one, and restarts the service on it', async () => {
    makeCopy();
    await service(['install', ...DRIVE], io());
    ran = [];
    await service(['update', '--from', '/somewhere/open-present', '--ref', 'phase-3'], io());
    expect(ran[0]).toBe(`git clone --quiet --depth 1 --branch phase-3 -- /somewhere/open-present ${places.copy}.new`);
    expect(readFileSync(join(places.copy, 'mcp', 'main.ts'), 'utf8')).toBe('the new server');
    expect(launchd.pid).toBe(4242);
    expect(existsSync(`${places.copy}.before`)).toBe(false);
  });

  it('puts the one before back if the new one does not start, and keeps the new one to look at', async () => {
    makeCopy();
    await service(['install', ...DRIVE], io());
    madeStarts = false;
    await expect(service(['update'], io())).rejects.toThrow('The service was not brought up to abc1234 2026-12-20 The latest');
    expect(readFileSync(join(places.copy, 'mcp', 'main.ts'), 'utf8')).toBe('the server');
    expect(readFileSync(join(`${places.copy}.new`, 'mcp', 'main.ts'), 'utf8')).toBe('a server that fails');
    expect(launchd.pid).toBe(4242);
  });

  it('leaves the running copy as it is when the new one cannot be made', async () => {
    makeCopy();
    const failing: ServiceIo = { ...io(), run: (program, args, cwd) => (program === 'npm' ? Promise.resolve({ code: 1, out: '', err: 'npm ERR! no network' }) : io().run(program, args, cwd)) };
    await expect(service(['update'], failing)).rejects.toThrow('Installing its packages failed:\nnpm ERR! no network');
    expect(readFileSync(join(places.copy, 'mcp', 'main.ts'), 'utf8')).toBe('the server');
  });
});
