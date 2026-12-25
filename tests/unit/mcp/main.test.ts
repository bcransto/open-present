import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UsageError } from '../../../cli/engine.ts';
import { LIMITS, OPTIONS, PORT, command, serverOptions, withDashedFolder } from '../../../mcp/command.ts';
import type { Io } from '../../../mcp/command.ts';
import { writeSignIn } from '../../../mcp/google.ts';

/**
 * The MCP server's command line, for what it refuses before it reaches
 * Google or starts an engine. Serving, on a folder, is tested in
 * tests/render/mcp.spec.ts; on Drive, in mcp-drive.spec.ts.
 *
 * Most of it is asked of `command` itself, as `mcp/main.ts` asks it, which
 * takes no time. A few tests start Node on `mcp/main.ts`, as npm does, for
 * what only a program of its own shows: what it prints and where, how it
 * ends, and its log.
 */

let place: string;
beforeEach(() => {
  place = mkdtempSync(join(tmpdir(), 'op-main-'));
});
afterEach(() => rmSync(place, { recursive: true, force: true }));

let started = 0;
function run(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  started += 1;
  return new Promise((done) => {
    execFile(process.execPath, ['mcp/main.ts', ...args], { timeout: 30_000 }, (error, out, err) => done({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, out, err }));
  });
}

/**
 * How long a test is given for each time it starts the command. A start is
 * Node reading all of the server's code, and waits on nothing: two thirds of
 * a second on a quiet Mac, a second or so on GitHub's machines, and past
 * five on a Mac that is running other tests on every core. So a test's
 * limit follows from how many starts it makes, and not from the five seconds
 * every test has.
 */
const A_START = 20_000;

/**
 * A test that starts the command so many times. The number is checked, so
 * that a start added to a test is added to its limit too.
 */
function starting(starts: number, name: string, body: () => Promise<void>): void {
  it(
    name,
    async () => {
      started = 0;
      await body();
      expect(started, 'how many times this test starts the command').toBe(starts);
    },
    starts * A_START,
  );
}

/**
 * A Google that is not there, and a browser that is never to be opened:
 * each thing asked here is refused before either is reached, and one that
 * was not would say so in place of the refusal looked for.
 */
const nowhere = 'http://127.0.0.1:1';
const io = (said: string[] = []): Io => ({
  endpoints: { signIn: nowhere, token: nowhere, drive: nowhere },
  out: (line) => said.push(line),
  err: (line) => said.push(line),
  openBrowser: () => {
    throw new Error('The browser was opened.');
  },
  firstWait: 1,
});

/**
 * What the command refuses these with: the refusal's words. One it takes is
 * stopped, and fails the test. Each is told where the sign-in is kept, a
 * place of the test's own with none in it, unless it says where itself: so
 * that nothing here, whatever it comes to, looks for the sign-in where the
 * owner's is kept.
 */
async function refusal(...args: string[]): Promise<string> {
  let running;
  try {
    running = await command(args.includes('--sign-in') ? args : [...args, '--sign-in', join(place, 'none.json')], io());
  } catch (error) {
    expect(error, args.join(' ')).toBeInstanceOf(UsageError);
    return (error as UsageError).message;
  }
  await running?.stop();
  throw new Error(`The command took: ${args.join(' ')}`);
}

describe('the MCP server, started from the command line as npm starts it', () => {
  starting(1, 'says how it is used, and ends well', async () => {
    const { code, out, err } = await run('--help');
    expect(code).toBe(0);
    expect(err).toBe('');
    expect(out).toContain('npm run mcp -- --drive-folder <id> --changes <file> [options]');
  });

  starting(1, 'says a refusal where faults are said, in its own words alone, and ends badly', async () => {
    const { code, out, err } = await run('--changes', join(place, 'changes.log'));
    expect(code).toBe(1);
    expect(out).toBe('');
    expect(err).toMatch(/^Say which folder of lessons to keep, with --lessons or --drive-folder\.\n\nUsage:/);
    // A refusal is no fault: nothing of where in the program it was made.
    expect(err).not.toContain('    at ');
  });

  starting(3, 'writes what it says to its log, when given one, and why it could not start, with when', async () => {
    const log = join(place, 'mcp-server.log');
    const { code, out, err } = await run('--changes', join(place, 'changes.log'), '--log', log);
    expect(code).toBe(1);
    expect(out + err).toBe('');
    expect(readFileSync(log, 'utf8')).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z Say which folder of lessons to keep, with --lessons or --drive-folder\./);
    // What cannot go to the log is said where it can be.
    expect((await run('--changes', join(place, 'changes.log'), '--log', log, '--log-bytes', '1000')).err).toContain('--log-bytes must be a whole number from 65536');
    expect((await run('--changes', join(place, 'changes.log'), '--log', join(place, 'none', 'mcp-server.log'))).err).toContain('The server cannot log to');
  });
});

describe('the MCP server from the command line', () => {
  it('says how to keep the lessons in Google Drive and how to sign in', async () => {
    const said: string[] = [];
    expect(await command(['--help'], io(said))).toBeNull();
    const [usage] = said;
    expect(usage).toContain('npm run mcp -- --drive-folder <id> --changes <file> [options]');
    expect(usage).toContain('npm run mcp -- sign-in [--client <file>]');
    expect(usage).toContain('--drive-seconds 60');
  });

  it('says in its help what each limit is when not given, as it is', async () => {
    const said: string[] = [];
    await command(['-h'], io(said));
    for (const [name, value] of Object.entries({ ...LIMITS, port: PORT })) expect(said[0], name).toMatch(new RegExp(`^  --${name} ${value} +the `, 'm'));
  });

  it('keeps the lessons in one place, and asks which, and where to log the changes', async () => {
    const changes = join(place, 'changes.log');
    expect(await refusal('--lessons', place, '--drive-folder', 'abc', '--changes', changes)).toContain('Give --lessons or --drive-folder, not both.');
    expect(await refusal('--changes', changes)).toContain('Say which folder of lessons to keep, with --lessons or --drive-folder.');
    expect(await refusal('--lessons', place)).toContain('Say where to log the changes made, with --changes.');
    expect(await refusal('--lessons', join(place, 'none'), '--changes', changes)).toBe(`There is no folder of lessons at ${join(place, 'none')}.`);
    // Refused, it has made no change log.
    expect(existsSync(changes)).toBe(false);
  });

  it('takes a Drive folder whose id begins with a dash, given after --drive-folder as any id is', async () => {
    const changes = join(place, 'changes.log');
    // It gets as far as looking for its sign-in, which is past reading what it was given.
    for (const id of ['-abc_D-1', '--abc', '-h1']) {
      const dashed = await refusal('--drive-folder', id, '--changes', changes, '--sign-in', join(place, 'none.json'));
      expect(dashed, id).toContain('The server has no sign-in to Google Drive');
      expect(dashed, id).not.toContain('ambiguous');
    }
    // An option of its own after --drive-folder is still an option, and the folder still missing.
    expect(await refusal('--drive-folder', '--changes', changes)).toContain("Option '--drive-folder' argument is ambiguous.");
    expect(await refusal('--drive-folder', '-h')).toContain("Option '--drive-folder' argument is ambiguous.");
  });

  it('signs in for a Drive folder whose id begins with a dash, given the same way', async () => {
    // It gets as far as asking for the client file, which is past reading what it was given.
    const dashed = await refusal('sign-in', '--drive-folder', '-abc_D-1', '--sign-in', join(place, 'none.json'));
    expect(dashed).toContain('say which client file from Google to sign in with');
    expect(dashed).not.toContain('ambiguous');
  });

  it('takes an option of any of its commands after --drive-folder as that option, mistyped there, and not as the folder', async () => {
    const none = join(place, 'none.json');
    // Signing in has no --lessons, --help or --log of its own. They are the server's, and no folder.
    for (const slip of ['--lessons', '--help', '--log', '--node', '--changes']) {
      expect(await refusal('sign-in', '--drive-folder', slip, '--sign-in', none), slip).toContain("Option '--drive-folder' argument is ambiguous.");
    }
    // And the server has no --client or --node.
    for (const slip of ['--client', '--node']) {
      expect(await refusal('--drive-folder', slip, '--changes', join(place, 'changes.log')), slip).toContain("Option '--drive-folder' argument is ambiguous.");
    }
  });

  it('joins to --drive-folder what comes after it only when that is a dashed id of Drive’s and no option of any command', () => {
    const joined = (...args: string[]): string[] => withDashedFolder(args);
    expect(joined('--drive-folder', '-abc_D-1', '--changes', 'log')).toEqual(['--drive-folder=-abc_D-1', '--changes', 'log']);
    expect(joined('--changes', 'log', '--drive-folder', '--abc')).toEqual(['--changes', 'log', '--drive-folder=--abc']);
    // Not an id of Drive's, not dashed, an option of the server's, of signing in or of the service, or the short way to ask for help.
    for (const next of ['-a b', '-a=b', 'abc', '--changes', '--client', '--node', '--help', '-h']) expect(joined('--drive-folder', next), next).toEqual(['--drive-folder', next]);
    // An option's name with more after it is no option, and is an id.
    expect(joined('--drive-folder', '--helper')).toEqual(['--drive-folder=--helper']);
    // Joined already, last of all, or after another option: left as given.
    expect(joined('--drive-folder=-abc')).toEqual(['--drive-folder=-abc']);
    expect(joined('--drive-folder')).toEqual(['--drive-folder']);
    expect(joined('--lessons', '-abc')).toEqual(['--lessons', '-abc']);
    // Every option of every command is known to it: one added to the server is no folder either.
    for (const name of Object.keys(OPTIONS)) expect(joined('--drive-folder', `--${name}`), name).toEqual(['--drive-folder', `--${name}`]);
  });

  it('refuses as a Drive folder anything that is not an id of Drive’s, before it goes to Google', async () => {
    const signIn = join(place, 'sign-in.json');
    await writeSignIn(signIn, { clientId: 'client', clientSecret: 'secret', refreshToken: 'token' });
    const hostile = ['folder id', 'a"b', "a'b", 'a$b', 'a`b', 'a;b', 'a\nb', 'a=b', '--public-host=evil.example.org', 'x'.repeat(201)];
    for (const id of hostile) {
      expect(await refusal('--drive-folder', id, '--changes', join(place, 'changes.log'), '--sign-in', signIn), id).toMatch(/is not the id of a folder in Google Drive|Option '--drive-folder' argument is ambiguous\./);
      // Signing in for the folder says so before it asks for a client or opens a browser.
      expect(await refusal('sign-in', '--drive-folder', id, '--sign-in', join(place, 'none.json')), id).toMatch(/is not the id of a folder in Google Drive|Option '--drive-folder' argument is ambiguous\./);
    }
  });

  it('does not start on Drive without a sign-in, or with one that others could read, and says what to do', async () => {
    const changes = join(place, 'changes.log');
    expect(await refusal('--drive-folder', 'abc', '--changes', changes, '--sign-in', join(place, 'none.json'))).toContain(
      `The server has no sign-in to Google Drive: none is kept at ${join(place, 'none.json')}. Whoever runs the server must sign it in, on the Mac it runs on, with: npm run mcp -- sign-in --client`,
    );
    const open = join(place, 'open.json');
    writeFileSync(open, '{}', { mode: 0o644 });
    expect(await refusal('--drive-folder', 'abc', '--changes', changes, '--sign-in', open)).toContain('could be read or changed by someone other than you');
  });

  it('signs in only with a client file of the kind Desktop app', async () => {
    expect(await refusal('sign-in', '--sign-in', join(place, 'none.json'))).toContain('The first time the server is signed in, say which client file from Google to sign in with, with --client');
    expect(await refusal('sign-in', '--client', join(place, 'none.json'))).toContain('There is no client file at');
    const web = join(place, 'web.json');
    writeFileSync(web, JSON.stringify({ web: { client_id: 'x.apps.googleusercontent.com', client_secret: 'y' } }));
    expect(await refusal('sign-in', '--client', web)).toContain('is for a client of the kind Web application');
  });

  it('is reached through Cloudflare on a name that is not this Mac\'s, with the Access team and application together', async () => {
    const changes = join(place, 'changes.log');
    const lessons = ['--lessons', place, '--changes', changes];
    const audience = 'a'.repeat(64);
    const door = ['--tunnel-port', '8788'];
    expect(await refusal(...lessons, '--public-host', 'openpresent.example.org')).toContain('--public-host and --tunnel-port go together: the tunnel is pointed at a port of its own.');
    expect(await refusal(...lessons, ...door)).toContain('--public-host and --tunnel-port go together');
    expect(await refusal(...lessons, '--public-host', 'openpresent.example.org', '--tunnel-port', '8787')).toContain('--tunnel-port must be another port than --port.');
    expect(await refusal(...lessons, '--public-host', 'openpresent.example.org', ...door, '--access-team', 'school')).toContain('--access-team and --access-audience go together.');
    expect(await refusal(...lessons, '--access-team', 'school', '--access-audience', audience)).toContain('--access-team and --access-audience are for --public-host');
    for (const host of ['localhost', '127.0.0.1', 'openpresent', 'https://openpresent.example.org', 'openpresent.example.org:443']) {
      expect(await refusal(...lessons, '--public-host', host, ...door, '--access-team', 'school', '--access-audience', audience), host).toContain(
        '--public-host must be the name the server is reached at through Cloudflare, such as openpresent.example.org',
      );
    }
    expect(await refusal(...lessons, '--public-host', 'openpresent.example.org', ...door, '--access-team', 'school', '--access-audience', 'xyz')).toContain('--access-audience must be');
  });
});

describe('what the MCP server is started with', () => {
  it('is what it was given, and for the rest what the help says', () => {
    const asked = serverOptions({ lessons: 'Lessons', changes: 'changes.log' });
    expect(asked).toEqual({
      limits: { requestBytes: 4 * 1024 * 1024, listItems: 10_000, steps: 1000, pages: 10, lessonBytes: 32 * 1024 * 1024, connections: 50, sendingSeconds: 30, waiting: 20, megapixels: 16, callSeconds: 120 },
      port: 8787,
      tunnel: undefined,
      store: { lessons: resolve('Lessons') },
      changes: resolve('changes.log'),
    });
    const given = serverOptions({ 'drive-folder': 'https://drive.google.com/drive/u/1/folders/abc_D-1?usp=sharing', 'sign-in': 'kept.json', changes: 'changes.log', 'max-steps': '7', 'max-seconds': '90', port: '9000' });
    expect(given.store).toEqual({ folder: 'abc_D-1', signInFile: resolve('kept.json'), seconds: 60 });
    expect(given.limits).toMatchObject({ steps: 7, callSeconds: 90 });
    expect(given.port).toBe(9000);
  });

  it('is refused a limit or a port that is no whole number, or is past what it can be', () => {
    const refused = (given: Record<string, string>): string => {
      try {
        serverOptions({ lessons: 'Lessons', changes: 'changes.log', ...given });
      } catch (error) {
        expect(error).toBeInstanceOf(UsageError);
        return (error as UsageError).message;
      }
      throw new Error(`Taken: ${JSON.stringify(given)}`);
    };
    for (const name of Object.keys(LIMITS).filter((each) => each !== 'drive-seconds' && each !== 'log-bytes')) {
      for (const wrong of ['0', '-1', '1.5', '1e3', 'ten', '', ' 5', '9007199254740992']) expect(refused({ [name]: wrong }), `${name} ${wrong}`).toBe(`--${name} must be a whole number from 1 to 9007199254740991.`);
    }
    expect(refused({ port: '65536' })).toBe('--port must be a whole number from 0 to 65535.');
    expect(refused({ 'public-host': 'openpresent.example.org', 'tunnel-port': '65536' })).toBe('--tunnel-port must be a whole number from 0 to 65535.');
    expect(refused({ 'drive-folder': 'abc', lessons: '', 'drive-seconds': 'soon' })).toBe('--drive-seconds must be a whole number from 1 to 9007199254740991.');
  });

  it('takes what installing the service refuses: any port that is free, and for lessons on this Mac a limit of Drive’s that is not read', () => {
    // A test asks for any port that is free, at both doors; a service is installed on ports that are named.
    const anyPort = serverOptions({ lessons: 'Lessons', changes: 'changes.log', port: '0', 'public-host': 'openpresent.example.org', 'tunnel-port': '0' });
    expect([anyPort.port, anyPort.tunnel?.port]).toEqual([0, 0]);
    expect(serverOptions({ lessons: 'Lessons', changes: 'changes.log', 'drive-seconds': 'soon' }).store).toEqual({ lessons: resolve('Lessons') });
  });
});
