import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
function ask(running: RunningServer, method: string, headers: Record<string, string> = {}): Promise<{ status: number; message: { result?: unknown; error?: { message: string } } | null }> {
  const url = new URL(running.url);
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
    asked.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: {} }));
  });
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
  const tunnel = { host: HOST, access: new AccessCheck({ team: TEAM, audience: AUDIENCE, fetch: (async () => new Response(certsOf({ one: team.publicKey }))) as typeof fetch }) };

  it('takes a request for its public name, signed in through Access, and one from this Mac as before', async () => {
    const running = await serve({ tunnel });
    expect((await ask(running, 'tools/list', { host: HOST, ...cloudflare, 'cf-access-jwt-assertion': signedIn() })).status).toBe(200);
    expect((await ask(running, 'tools/list')).status).toBe(200);
    expect(faults).toEqual([]);
  });

  it('refuses every request not signed in, a list of the tools among them, and logs why but never the token', async () => {
    const running = await serve({ tunnel });
    for (const method of ['initialize', 'tools/list', 'tools/call']) {
      const refused = await ask(running, method, { host: HOST, ...cloudflare });
      expect(refused.status, method).toBe(403);
      expect(refused.message?.error?.message).toBe('This request did not come through Cloudflare Access, signed in.');
    }
    const forged = `${signedIn().slice(0, -4)}AAAA`;
    expect((await ask(running, 'tools/list', { host: HOST, ...cloudflare, 'cf-access-jwt-assertion': forged })).status).toBe(403);
    // Named by its public name alone, without what Cloudflare adds, it is as one through the tunnel.
    expect((await ask(running, 'tools/list', { host: HOST })).status).toBe(403);
    expect(faults.length).toBe(5);
    expect(faults[0]).toMatch(/A request through Cloudflare \(Cf-Ray 8f00000000000000-BOS\) was refused, as it carries no Access token\.$/);
    expect(faults[3]).toContain('was refused, as its Access token is not signed by the key it names.');
    expect(faults.join('\n')).not.toContain(forged.slice(0, 40));
    // Signed in, it is served.
    expect((await ask(running, 'tools/call', { host: HOST, ...cloudflare, 'cf-access-jwt-assertion': signedIn() })).status).toBe(200);
  });

  it('refuses every request when the team\u2019s keys cannot be had', async () => {
    const unreachable = { host: HOST, access: new AccessCheck({ team: TEAM, audience: AUDIENCE, fetch: (async () => new Response('', { status: 503 })) as typeof fetch }) };
    const running = await serve({ tunnel: unreachable });
    expect((await ask(running, 'tools/list', { host: HOST, ...cloudflare, 'cf-access-jwt-assertion': signedIn() })).status).toBe(403);
    expect(faults[0]).toContain("could not be checked: the team's keys could not be fetched (Cloudflare answered 503)");
  });

  it('refuses one through the tunnel that names another host, as one would if the tunnel changed it', async () => {
    const running = await serve({ tunnel });
    const rewritten = await ask(running, 'tools/list', { host: 'localhost', ...cloudflare, 'cf-access-jwt-assertion': signedIn() });
    expect(rewritten.status).toBe(403);
    expect(faults[0]).toContain(`was refused, as it names the host localhost, not ${HOST}: the tunnel is to send the Host it was asked for.`);
    expect((await ask(running, 'tools/list', { host: 'somewhere.example', 'cf-access-jwt-assertion': signedIn() })).status).toBe(403);
    expect((await ask(running, 'tools/list', { host: 'localhost', ...cloudflare })).status).toBe(403);
  });

  it('refuses one from a page of another site, signed in or not', async () => {
    const running = await serve({ tunnel });
    expect((await ask(running, 'tools/list', { host: HOST, ...cloudflare, 'cf-access-jwt-assertion': signedIn(), origin: 'https://somewhere.example' })).status).toBe(403);
    expect((await ask(running, 'tools/list', { host: HOST, ...cloudflare, origin: 'https://somewhere.example' })).status).toBe(403);
    expect(faults[0]).toContain('was refused, as it comes from a page of https://somewhere.example.');
  });

  it('lists its tools through Cloudflare and calls none when it has no way to check the token yet', async () => {
    const running = await serve({ tunnel: { host: HOST } });
    expect((await ask(running, 'tools/list', { host: HOST, ...cloudflare, 'cf-access-jwt-assertion': signedIn() })).status).toBe(200);
    expect((await ask(running, 'tools/call', { host: HOST, ...cloudflare, 'cf-access-jwt-assertion': signedIn() })).status).toBe(403);
    expect(faults[1]).toContain('was refused, as the server was not given --access-team and --access-audience to check its token by, and it asks for tools/call');
  });

  it('refuses anything through Cloudflare when it was not started to be reached so', async () => {
    const running = await serve();
    expect((await ask(running, 'tools/list', { ...cloudflare, 'cf-access-jwt-assertion': signedIn() })).status).toBe(403);
    expect((await ask(running, 'tools/list', cloudflare)).status).toBe(403);
    expect(faults[0]).toContain('was refused, as the server was not started with --public-host to be reached through Cloudflare.');
    expect((await ask(running, 'tools/list', { host: HOST })).status).toBe(403);
  });
});
