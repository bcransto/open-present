import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { connect } from 'node:net';
import type { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Engine } from '../../../cli/engine.ts';
import { AccessCheck } from '../../../mcp/access.ts';
import { ChangeLog } from '../../../mcp/change-log.ts';
import { startServer } from '../../../mcp/server.ts';
import type { RunningServer, ServerOptions } from '../../../mcp/server.ts';
import { FolderStore } from '../../../mcp/store.ts';
import { AUDIENCE, TEAM, certsOf, keyPair, tokenOf } from '../../helpers/access-tokens.ts';

/**
 * The MCP server's HTTP side, asked as a proxy in front of it would ask it:
 * what it lists, and which requests it takes. Nothing here needs the
 * engine, so it is given one that does nothing; the tools at work are
 * tested in tests/render/mcp.spec.ts.
 */

const idle: Engine = {
  withLesson: () => Promise.reject(new Error('Not drawn in these tests.')),
  run: () => Promise.reject(new Error('Not run in these tests.')),
  close: () => Promise.resolve(),
};

// Each start of the server reads the kinds of step out of the app's own source, with TypeScript's own compiler: a
// fifth of a second of work on a quiet machine, and many times that on one running other tests on every core. A test
// here starts one or two, so five seconds is short of what a busy machine needs, and no start waits on anything.
vi.setConfig({ testTimeout: 30_000 });

let place: string;
let server: RunningServer | null;
let faults: string[];
beforeEach(() => {
  place = mkdtempSync(join(tmpdir(), 'op-server-'));
  server = null;
  faults = [];
});
afterEach(async () => {
  await server?.close();
  rmSync(place, { recursive: true, force: true });
});

async function serve(options: Partial<ServerOptions> = {}): Promise<RunningServer> {
  server = await startServer({
    port: 0,
    store: await FolderStore.open(place),
    changes: await ChangeLog.open(join(place, '.changes.log')),
    limits: { requestBytes: 256 * 1024, listItems: 10_000, steps: 50, pages: 3, waiting: 20, megapixels: 16, callSeconds: 60, connections: 50, sendingSeconds: 30, lessonBytes: 32 * 1024 * 1024 },
    logFault: (line) => faults.push(line),
    startEngine: () => Promise.resolve(idle),
    ...options,
  });
  return server;
}

/** Sends one MCP request with the headers given, and gives back the status and the message the answer carries, if any. */
function ask(
  to: RunningServer | string,
  method: string,
  headers: Record<string, string> = {},
  params: Record<string, unknown> = {},
): Promise<{ status: number; message: { result?: unknown; error?: { message: string } } | null }> {
  const url = new URL(typeof to === 'string' ? to : to.url);
  return new Promise((done, failed) => {
    const asked = request(
      { host: url.hostname, port: url.port, path: url.pathname, method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18', ...headers } },
      (answer) => {
        let text = '';
        answer.on('data', (chunk: Buffer) => (text += chunk.toString()));
        answer.on('end', () => {
          // Answered as a stream of events, or as plain JSON when refused.
          const json = /^data: (.*)$/m.exec(text)?.[1] ?? (text.trim() === '' ? null : text);
          done({ status: answer.statusCode ?? 0, message: json === null ? null : JSON.parse(json) });
        });
      },
    );
    asked.on('error', failed);
    asked.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }));
  });
}

/**
 * Asks as a client of the 2026-07-28 revision asks, which begins with
 * `server/discover` in place of `initialize`: the revision in a header and
 * in each request's own `_meta`, as the library's client sends them.
 */
function askAsOfNow(to: RunningServer | string, method: string, headers: Record<string, string> = {}): ReturnType<typeof ask> {
  const meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientInfo': { name: 'a client', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': {} };
  return ask(to, method, { 'mcp-protocol-version': '2026-07-28', 'mcp-method': method, ...headers }, { _meta: meta });
}

describe('the tools it lists', () => {
  it('lists each with its name, description, input and hints alone, as the MCP portal in front of it takes them', async () => {
    const { status, message } = await ask(await serve(), 'tools/list');
    expect(status).toBe(200);
    const { tools } = message!.result as { tools: Array<Record<string, unknown>> };
    expect(tools.length).toBe(7);
    for (const tool of tools) expect(Object.keys(tool).sort(), String(tool.name)).toEqual(['annotations', 'description', 'inputSchema', 'name']);
  });
});

describe('reached through Cloudflare', () => {
  const HOST = 'openpresent.example.org';
  const team = keyPair();
  const signedIn = (): string => tokenOf(team.privateKey, 'one', Date.now());
  /** The headers Cloudflare's edge puts on what it sends down the tunnel. */
  const cloudflare = { 'cf-ray': '8f00000000000000-BOS', 'cf-connecting-ip': '192.0.2.1' };
  const access = new AccessCheck({ team: TEAM, audience: AUDIENCE, fetch: (async () => new Response(certsOf({ one: team.publicKey }))) as typeof fetch });
  const tunnel = { host: HOST, port: 0, access };
  /** The server, with the tunnel's door, and where that is. */
  const serveTunnel = async (given: NonNullable<ServerOptions['tunnel']> = tunnel, options: Partial<ServerOptions> = {}): Promise<{ running: RunningServer; door: string }> => {
    const running = await serve({ tunnel: given, ...options });
    return { running, door: running.tunnelUrl! };
  };

  it('opens a door of its own for the tunnel, beside the one for this Mac, both on 127.0.0.1', async () => {
    const { running, door } = await serveTunnel();
    expect(new URL(door).hostname).toBe('127.0.0.1');
    expect(new URL(door).port).not.toBe(new URL(running.url).port);
    // The one that was started is closed before another is: only the last started is closed when a test is over.
    await running.close();
    expect((await serve()).tunnelUrl).toBeUndefined();
  });

  it('serves what comes to the tunnel\u2019s door for its public name signed in, whatever else it carries, and this Mac as before', async () => {
    const { running, door } = await serveTunnel();
    expect((await ask(door, 'tools/list', { host: HOST, ...cloudflare, 'cf-access-jwt-assertion': signedIn() })).status).toBe(200);
    // Without the headers Cloudflare adds: the door alone says where it came from.
    expect((await ask(door, 'tools/call', { host: HOST, 'cf-access-jwt-assertion': signedIn() })).status).toBe(200);
    expect((await ask(running, 'tools/list')).status).toBe(200);
    expect(faults).toEqual([]);
  });

  it('refuses everything at the tunnel\u2019s door not signed in, a list of the tools among them, and logs why but never the token', async () => {
    const { door } = await serveTunnel();
    for (const method of ['initialize', 'tools/list', 'tools/call']) {
      const refused = await ask(door, method, { host: HOST, ...cloudflare });
      expect(refused.status, method).toBe(403);
      expect(refused.message?.error?.message).toBe('This request did not come through Cloudflare Access, signed in.');
    }
    const forged = `${signedIn().slice(0, -4)}AAAA`;
    expect((await ask(door, 'tools/list', { host: HOST, ...cloudflare, 'cf-access-jwt-assertion': forged })).status).toBe(403);
    expect(faults.length).toBe(4);
    expect(faults[0]).toMatch(/A request through Cloudflare \(Cf-Ray "8f00000000000000-BOS"\) was refused, as it carries no Access token\.$/);
    expect(faults[3]).toContain('was refused, as its Access token is not signed by the key it names.');
    expect(faults.join('\n')).not.toContain(forged.slice(0, 40));
  });

  it('refuses everything at the tunnel\u2019s door when the team\u2019s keys cannot be had', async () => {
    const { door } = await serveTunnel({ host: HOST, port: 0, access: new AccessCheck({ team: TEAM, audience: AUDIENCE, fetch: (async () => new Response('', { status: 503 })) as typeof fetch }) });
    expect((await ask(door, 'tools/list', { host: HOST, 'cf-access-jwt-assertion': signedIn() })).status).toBe(403);
    expect(faults[0]).toContain("could not be checked: the team's keys could not be fetched (Cloudflare answered 503)");
  });

  it('logs every request whose token could not be checked as the fault it is, never counted among those turned away', async () => {
    const broken = { refusal: () => Promise.reject(new Error('the check broke')) } as unknown as AccessCheck;
    const { running, door } = await serveTunnel({ host: HOST, port: 0, access: broken });
    for (let sent = 0; sent < 12; sent += 1) await expect(ask(door, 'tools/list', { host: HOST, 'cf-access-jwt-assertion': signedIn() })).rejects.toThrow();
    await running.close();
    server = null;
    expect(faults.length).toBe(12);
    for (const fault of faults) expect(fault).toContain('A request through Cloudflare could not be checked: Error: the check broke');
  });

  it('only lists its tools at the tunnel\u2019s door, and calls none, while it has no way to check the token', async () => {
    const { door } = await serveTunnel({ host: HOST, port: 0 });
    expect((await ask(door, 'tools/list', { host: HOST })).status).toBe(200);
    expect((await ask(door, 'initialize', { host: HOST })).status).toBe(200);
    expect((await ask(door, 'tools/call', { host: HOST, 'cf-access-jwt-assertion': signedIn() })).status).toBe(403);
    expect(faults[0]).toContain('was only given the list of tools, as the server was not given --access-team and --access-audience to check its token by.');
    expect(faults[2]).toContain('was refused, as the server was not given --access-team and --access-audience to check its token by, and it asks for "tools/call": without it only the tools are listed.');
  });

  it('answers a client of the newest revision, which begins with server/discover, as it answers one that begins with initialize, while it has no way to check the token', async () => {
    const { door } = await serveTunnel({ host: HOST, port: 0 });
    const discovered = await askAsOfNow(door, 'server/discover', { host: HOST });
    expect(discovered.status).toBe(200);
    // No more than initialize gives: the revisions, what it can do, what it says of itself, and how the answer may be kept.
    const result = discovered.message!.result as Record<string, unknown>;
    expect(Object.keys(result).sort()).toEqual(['_meta', 'cacheScope', 'capabilities', 'instructions', 'resultType', 'supportedVersions', 'ttlMs']);
    expect(Object.keys(result._meta as object)).toEqual(['io.modelcontextprotocol/serverInfo']);
    expect((discovered.message!.result as { supportedVersions: string[] }).supportedVersions).toContain('2026-07-28');
    const listed = await askAsOfNow(door, 'tools/list', { host: HOST });
    expect(listed.status).toBe(200);
    expect((listed.message!.result as { tools: unknown[] }).tools.length).toBe(7);
    expect((await askAsOfNow(door, 'tools/call', { host: HOST, 'mcp-name': 'list_lessons' })).status).toBe(403);
    expect(faults[2]).toContain('it asks for "tools/call": without it only the tools are listed.');
  });

  it('refuses server/discover at the tunnel’s door not signed in, as it refuses everything, once it can check the token', async () => {
    const { door } = await serveTunnel();
    expect((await askAsOfNow(door, 'server/discover', { host: HOST, ...cloudflare })).status).toBe(403);
    expect((await askAsOfNow(door, 'server/discover', { host: HOST, ...cloudflare, 'cf-access-jwt-assertion': signedIn() })).status).toBe(200);
  });

  it('writes what a caller sent into the log quoted, so that no line of the log can be forged', async () => {
    const { door } = await serveTunnel({ host: HOST, port: 0 });
    const forged = 'tools/call\n2026-12-20T10:00:00.000Z The OpenPresent MCP server is at http://elsewhere.example/mcp\u2028';
    expect((await ask(door, forged, { host: HOST })).status).toBe(403);
    expect(faults.length).toBe(1);
    expect(faults[0]).not.toMatch(/[\n\r\u2028\u2029]/);
    expect(faults[0]).toContain('and it asks for "tools/call\\n2026-12-20T10:00:00.000Z The OpenPresent MCP server is at http://elsewhere.example/mcp\\u2028"');
  });

  it('refuses at the tunnel\u2019s door one that names another host, as one would if the tunnel changed it, or comes from a page of another site', async () => {
    const { door } = await serveTunnel();
    for (const host of ['localhost', '127.0.0.1', 'somewhere.example']) expect((await ask(door, 'tools/list', { host, 'cf-access-jwt-assertion': signedIn() })).status, host).toBe(403);
    expect(faults[0]).toContain(`was refused, as it names the host "localhost", not ${HOST}: the tunnel is to send the Host it was asked for.`);
    expect((await ask(door, 'tools/list', { host: HOST, 'cf-access-jwt-assertion': signedIn(), origin: 'https://somewhere.example' })).status).toBe(403);
    expect(faults[3]).toContain('was refused, as it comes from a page of "https://somewhere.example".');
  });

  it('refuses a Host that is no name of a host as an ordinary refusal, at either door, before the library sees it', async () => {
    const { running, door } = await serveTunnel({ host: HOST, port: 0 });
    for (const host of [`x@${HOST}`, `${HOST}/mcp`, `${HOST}:80:80`, `${HOST}?x`]) {
      expect((await ask(door, 'tools/list', { host })).status, host).toBe(403);
    }
    expect((await ask(running, 'tools/list', { host: 'x@localhost' })).status).toBe(403);
    expect(faults.length).toBe(5);
    expect(faults[4]).toContain('A request to the port for this Mac was refused');
    for (const fault of faults) expect(fault).toMatch(/was refused, as its Host, ".*", is not the name of a host\.$/);
  });

  it('refuses at the door for this Mac anything that came through Cloudflare, or names the public name', async () => {
    const { running } = await serveTunnel();
    expect((await ask(running, 'tools/list', { ...cloudflare, 'cf-access-jwt-assertion': signedIn() })).status).toBe(403);
    expect((await ask(running, 'tools/list', { host: HOST, 'cf-access-jwt-assertion': signedIn() })).status).toBe(403);
    expect((await ask(running, 'tools/list', { 'cdn-loop': 'cloudflare' })).status).toBe(403);
    expect(faults[0]).toContain('came to the port for this Mac, and was refused: the tunnel is to be pointed at the port of its own');
    // And with no tunnel at all, the same.
    faults = [];
    expect((await ask(await serve(), 'tools/list', cloudflare)).status).toBe(403);
    expect(faults[0]).toContain('the server was not started with --public-host and --tunnel-port to be reached through Cloudflare');
  });

  it('logs ten refusals a minute and counts the rest, so that a flood of them never fills the log', async () => {
    const { running, door } = await serveTunnel();
    for (let sent = 0; sent < 25; sent += 1) expect((await ask(door, 'tools/list', { host: HOST, ...cloudflare })).status).toBe(403);
    expect(faults.length).toBe(10);
    await running.close();
    server = null;
    expect(faults.length).toBe(11);
    expect(faults[10]).toMatch(/ 15 more requests were turned away in that minute, and not logged one by one\.$/);
  });

  it('holds the connections of each door apart, so that those held through the tunnel never keep this Mac out', async () => {
    const { running, door } = await serveTunnel(tunnel, { limits: { requestBytes: 256 * 1024, listItems: 10_000, steps: 50, pages: 3, waiting: 20, megapixels: 16, callSeconds: 60, connections: 2, sendingSeconds: 30, lessonBytes: 32 * 1024 * 1024 } });
    const url = new URL(door);
    const held = await Promise.all([0, 1].map(() => new Promise<Socket>((done) => { const socket = connect(Number(url.port), '127.0.0.1', () => done(socket)); })));
    // Fixed wait (guess): for the server to have counted both connections, which it does not say. Later than this, the test fails with the server not at fault.
    await new Promise((done) => setTimeout(done, 100));
    expect((await ask(door, 'tools/list', { host: HOST, 'cf-access-jwt-assertion': signedIn() })).status).toBe(503);
    expect((await ask(running, 'tools/list')).status).toBe(200);
    for (const socket of held) socket.destroy();
  });
});
