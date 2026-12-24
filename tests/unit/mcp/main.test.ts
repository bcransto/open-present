import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeSignIn } from '../../../mcp/google.ts';

/**
 * The MCP server's command line, run as npm runs it, for what it refuses
 * before it reaches Google or starts an engine. Serving, on a folder, is
 * tested in tests/render/mcp.spec.ts; on Drive, in mcp-drive.spec.ts.
 */

let place: string;
beforeEach(() => {
  place = mkdtempSync(join(tmpdir(), 'op-main-'));
});
afterEach(() => rmSync(place, { recursive: true, force: true }));

function run(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  return new Promise((done) => {
    execFile(process.execPath, ['mcp/main.ts', ...args], { timeout: 30_000 }, (error, out, err) => done({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, out, err }));
  });
}

describe('the MCP server from the command line', () => {
  it('says how to keep the lessons in Google Drive and how to sign in', async () => {
    const { code, out } = await run('--help');
    expect(code).toBe(0);
    expect(out).toContain('npm run mcp -- --drive-folder <id> --changes <file> [options]');
    expect(out).toContain('npm run mcp -- sign-in [--client <file>]');
    expect(out).toContain('--drive-seconds 60');
  });

  it('keeps the lessons in one place, and asks which', async () => {
    const changes = join(place, 'changes.log');
    expect((await run('--lessons', place, '--drive-folder', 'abc', '--changes', changes)).err).toContain('Give --lessons or --drive-folder, not both.');
    expect((await run('--changes', changes)).err).toContain('Say which folder of lessons to keep, with --lessons or --drive-folder.');
  });

  it('takes a Drive folder whose id begins with a dash, given after --drive-folder as any id is', async () => {
    const changes = join(place, 'changes.log');
    // It gets as far as looking for its sign-in, which is past reading what it was given.
    for (const id of ['-abc_D-1', '--abc', '-h1']) {
      const dashed = await run('--drive-folder', id, '--changes', changes, '--sign-in', join(place, 'none.json'));
      expect(dashed.err, id).toContain('The server has no sign-in to Google Drive');
      expect(dashed.err, id).not.toContain('ambiguous');
    }
    // An option of its own after --drive-folder is still an option, and the folder still missing.
    expect((await run('--drive-folder', '--changes', changes)).err).toContain("Option '--drive-folder' argument is ambiguous.");
    expect((await run('--drive-folder', '-h')).err).toContain("Option '--drive-folder' argument is ambiguous.");
  });

  it('signs in for a Drive folder whose id begins with a dash, given the same way', async () => {
    // It gets as far as asking for the client file, which is past reading what it was given.
    const dashed = await run('sign-in', '--drive-folder', '-abc_D-1', '--sign-in', join(place, 'none.json'));
    expect(dashed.code).toBe(1);
    expect(dashed.err).toContain('say which client file from Google to sign in with');
    expect(dashed.err).not.toContain('ambiguous');
  });

  it('takes an option of any of its commands after --drive-folder as that option, mistyped there, and not as the folder', async () => {
    const none = join(place, 'none.json');
    // Signing in has no --lessons, --help or --log of its own. They are the server's, and no folder.
    for (const slip of ['--lessons', '--help', '--log', '--node', '--changes']) {
      const slipped = await run('sign-in', '--drive-folder', slip, '--sign-in', none);
      expect(slipped.err, slip).toContain("Option '--drive-folder' argument is ambiguous.");
    }
    // And the server has no --client or --node.
    for (const slip of ['--client', '--node']) {
      expect((await run('--drive-folder', slip, '--changes', join(place, 'changes.log'))).err, slip).toContain("Option '--drive-folder' argument is ambiguous.");
    }
  });

  it('refuses as a Drive folder anything that is not an id of Drive\u2019s, before it goes to Google', async () => {
    const signIn = join(place, 'sign-in.json');
    await writeSignIn(signIn, { clientId: 'client', clientSecret: 'secret', refreshToken: 'token' });
    const hostile = ['folder id', 'a"b', "a'b", 'a$b', 'a`b', 'a;b', 'a\nb', 'a=b', '--public-host=evil.example.org', 'x'.repeat(201)];
    for (const id of hostile) {
      const server = await run('--drive-folder', id, '--changes', join(place, 'changes.log'), '--sign-in', signIn);
      expect(server.code, id).toBe(1);
      expect(server.err, id).toMatch(/is not the id of a folder in Google Drive|Option '--drive-folder' argument is ambiguous\./);
      // Signing in for the folder says so before it asks for a client or opens a browser.
      const signing = await run('sign-in', '--drive-folder', id, '--sign-in', join(place, 'none.json'));
      expect(signing.code, id).toBe(1);
      expect(signing.err, id).toMatch(/is not the id of a folder in Google Drive|Option '--drive-folder' argument is ambiguous\./);
    }
    // Each is a start of the command, and there are twenty.
  }, 60_000);

  it('does not start on Drive without a sign-in, or with one that others could read, and says what to do', async () => {
    const changes = join(place, 'changes.log');
    const none = await run('--drive-folder', 'abc', '--changes', changes, '--sign-in', join(place, 'none.json'));
    expect(none.code).toBe(1);
    expect(none.err).toContain(`The server has no sign-in to Google Drive: none is kept at ${join(place, 'none.json')}. Whoever runs the server must sign it in, on the Mac it runs on, with: npm run mcp -- sign-in --client`);
    const open = join(place, 'open.json');
    writeFileSync(open, '{}', { mode: 0o644 });
    expect((await run('--drive-folder', 'abc', '--changes', changes, '--sign-in', open)).err).toContain('could be read or changed by someone other than you');
  });

  it('signs in only with a client file of the kind Desktop app', async () => {
    expect((await run('sign-in', '--sign-in', join(place, 'none.json'))).err).toContain('The first time the server is signed in, say which client file from Google to sign in with, with --client');
    expect((await run('sign-in', '--client', join(place, 'none.json'))).err).toContain('There is no client file at');
    const web = join(place, 'web.json');
    writeFileSync(web, JSON.stringify({ web: { client_id: 'x.apps.googleusercontent.com', client_secret: 'y' } }));
    expect((await run('sign-in', '--client', web)).err).toContain('is for a client of the kind Web application');
  });

  it('is reached through Cloudflare on a name that is not this Mac\'s, with the Access team and application together', async () => {
    const changes = join(place, 'changes.log');
    const lessons = ['--lessons', place, '--changes', changes];
    const audience = 'a'.repeat(64);
    const door = ['--tunnel-port', '8788'];
    expect((await run(...lessons, '--public-host', 'openpresent.example.org')).err).toContain('--public-host and --tunnel-port go together: the tunnel is pointed at a port of its own.');
    expect((await run(...lessons, ...door)).err).toContain('--public-host and --tunnel-port go together');
    expect((await run(...lessons, '--public-host', 'openpresent.example.org', '--tunnel-port', '8787')).err).toContain('--tunnel-port must be another port than --port.');
    expect((await run(...lessons, '--public-host', 'openpresent.example.org', ...door, '--access-team', 'school')).err).toContain('--access-team and --access-audience go together.');
    expect((await run(...lessons, '--access-team', 'school', '--access-audience', audience)).err).toContain('--access-team and --access-audience are for --public-host');
    const hosts = ['localhost', '127.0.0.1', 'openpresent', 'https://openpresent.example.org', 'openpresent.example.org:443'];
    const said = await Promise.all(hosts.map((host) => run(...lessons, '--public-host', host, ...door, '--access-team', 'school', '--access-audience', audience)));
    for (const [at, { err }] of said.entries()) expect(err, hosts[at]).toContain('--public-host must be the name the server is reached at through Cloudflare, such as openpresent.example.org');
    expect((await run(...lessons, '--public-host', 'openpresent.example.org', ...door, '--access-team', 'school', '--access-audience', 'xyz')).err).toContain('--access-audience must be');
  }, 30_000);

  it('writes what it says to its log, when given one, and why it could not start, with when', async () => {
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
