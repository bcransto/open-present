import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Engine } from '../../../cli/engine.ts';
import { ChangeLog } from '../../../mcp/change-log.ts';
import { startServer } from '../../../mcp/server.ts';
import type { RunningServer, ServerOptions } from '../../../mcp/server.ts';
import { FolderStore } from '../../../mcp/store.ts';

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
