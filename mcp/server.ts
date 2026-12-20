/**
 * The OpenPresent MCP server: what lets Claude build and change lessons. It
 * holds no lesson logic of its own. It takes lessons from a store, asks the
 * command line tool's engine (cli/engine.ts) to describe, draw and change
 * them, and gives back what the engine says.
 *
 * It is served over streamable HTTP, on this Mac alone: it listens on
 * 127.0.0.1, and turns away a request that names another host or comes from
 * a page of another site. It has no sign-in of its own. It must not be
 * reached from anywhere else except through one: Cloudflare Access, in front
 * of a Cloudflare Tunnel to it, when it is given its public name and how to
 * check that Access let a request through.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import type { IncomingMessage } from 'node:http';
import { localhostHostValidation, localhostOriginValidation, toNodeHandler } from '@modelcontextprotocol/node';
import { McpServer, createMcpHandler, localhostAllowedOrigins, validateOriginHeader } from '@modelcontextprotocol/server';
import { startEngine } from '../cli/engine.ts';
import type { AccessCheck } from './access.ts';
import { quoted } from './quoted.ts';
import { RefusalLog } from './refusal-log.ts';
import type { Engine } from '../cli/engine.ts';
import type { ChangeLog } from './change-log.ts';
import { EngineKeeper, STOPPING } from './keeper.ts';
import { Gone, Refused, readRequest } from './request.ts';
import { readStepKinds } from './step-shapes.ts';
import { offeredSteps } from './steps.ts';
import type { LessonStore } from './store.ts';
import { addTools } from './tools.ts';
import type { Limits } from './tools.ts';

export type { Limits };

/** What a request through Cloudflare is told when it is turned away. */
const NOT_SIGNED_IN = 'This request did not come through Cloudflare Access, signed in.';

/** The path the server answers on. */
const PATH = '/mcp';

const INSTRUCTIONS = `This server keeps a teacher's OpenPresent lessons: pages of text boxes, shapes, polygons, pictures and ink that are shown in class, with buttons that show and hide things.
Find a lesson with list_lessons and look at it with describe_lesson and draw_pages. Read list_steps before writing steps. Try steps with try_steps, and look at the pictures, before saving them with change_lesson or create_lesson.`;

export interface ServerOptions {
  /** The port to listen on, on 127.0.0.1. 0 takes any that is free. */
  port: number;
  store: LessonStore;
  changes: ChangeLog;
  limits: Limits;
  /** Where a fault is logged, with all that is known of it. */
  logFault: (line: string) => void;
  /** Starts an engine: the command line tool's, unless another is given. */
  startEngine?: () => Promise<Engine>;
  /**
   * For a server reached through a Cloudflare Tunnel: its public name; the port of its own, on 127.0.0.1,
   * that the tunnel is pointed at; and the check that Cloudflare Access let a request through. With no
   * check, as while Cloudflare is being set up, the tools are only listed through it.
   */
  tunnel?: { host: string; port: number; access?: AccessCheck };
}

/**
 * Whether a request bears the marks of having come through Cloudflare: what
 * Cloudflare's edge puts on all it sends on, or the server's public name,
 * which nothing on this Mac has cause to send. The port for this Mac refuses
 * such a request, as a second check that the tunnel is pointed at its own.
 */
function markedByCloudflare(request: IncomingMessage, host: string | undefined): boolean {
  return Object.keys(request.headers).some((name) => name.startsWith('cf-') || name === 'cdn-loop') || (host !== undefined && hostnameOf(request) === host);
}

/**
 * The name a request asks for, from its Host, without the port; or null for a
 * Host that is no name of a host and port alone, such as one with a user or a
 * path in it, which the URL of the request could not be made from.
 */
function hostnameOf(request: IncomingMessage): string | null {
  const host = request.headers.host ?? '';
  if (!/^(?:[a-z0-9.-]+|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i.test(host)) return null;
  try {
    return new URL(`http://${host}`).hostname;
  } catch {
    return null;
  }
}

/**
 * Why a request through Cloudflare is not to be taken at all, as the end of a
 * sentence for the log, or null if it may be: it must name the public name,
 * and come from no page of another site.
 */
function placeRefusal(request: IncomingMessage, tunnel: NonNullable<ServerOptions['tunnel']>): string | null {
  const hostname = hostnameOf(request);
  if (hostname !== tunnel.host) return `it names the host ${quoted(hostname)}, not ${tunnel.host}: the tunnel is to send the Host it was asked for`;
  if (!validateOriginHeader(request.headers.origin, localhostAllowedOrigins()).ok) return `it comes from a page of ${quoted(request.headers.origin)}`;
  return null;
}

/**
 * What a request through Cloudflare may ask while the server has no way to
 * check Access's token, as while Cloudflare is being set up: to begin and to
 * list the tools, which is all that Cloudflare's first sync of the server
 * asks, and which comes before the Access application, and so its audience
 * tag, is there. A client of the 2026-07-28 revision begins with
 * `server/discover` where one of an earlier revision begins with
 * `initialize`, and is given the same: the revisions served, what the server
 * can do and its instructions. It takes a refusal of it as final, falling
 * back to `initialize` only on an answer that is not 401 or 403. What all
 * this gives is in the repository, which is public: no lesson, and nothing of
 * this Mac. Once the token can be checked, nothing at all is taken without it.
 */
const LISTING = new Set(['initialize', 'notifications/initialized', 'server/discover', 'ping', 'tools/list']);

export interface RunningServer {
  /** Where an MCP client on this Mac reaches it. */
  url: string;
  /** Where the tunnel is to send what comes through it, if it is to be reached so. */
  tunnelUrl?: string;
  /** Stops taking requests, waits for those already taken, and closes the engine. */
  close(): Promise<void>;
}

/** Starts the engine and then the server. Either failing, nothing is left running. */
export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const { limits } = options;
  // Every line logged says when, so that a fault can be found by the time it was told to the caller.
  const logFault = (line: string): void => options.logFault(`${new Date().toISOString()} ${line}`);
  const steps = offeredSteps(readStepKinds());
  // Whoever runs the server closes it when told to end, which closes the engine: nothing in the engine is to end the program first.
  const keeper = new EngineKeeper(options.startEngine ?? (() => startEngine({ endsOnSignal: false })), { seconds: limits.callSeconds, waiting: limits.waiting }, logFault);
  await keeper.ready();

  // A server for each request, as the library would have it: what lasts from one request to the next is
  // what the tools are given, the engine and the store, and nothing of the request.
  const handler = createMcpHandler(
    (serving) => {
      const server = new McpServer({ name: 'openpresent', version: '1.0.0' }, { instructions: INSTRUCTIONS });
      // The request's own signal is aborted when its connection closes before it is answered.
      addTools(server, { store: options.store, keeper, steps, changes: options.changes, limits, logFault, gone: serving.requestInfo?.signal });
      return server;
    },
    // The body of each request is read before the library has it (see below): this bounds any it reads itself.
    { maxRequestBodySize: limits.requestBytes },
  );
  const serve = toNodeHandler(handler, { maxRequestBodySize: limits.requestBytes, onerror: (error) => logFault(`A request could not be served: ${error.stack ?? error.message}`) });
  const hostIsThisMac = localhostHostValidation();
  const fromThisMac = localhostOriginValidation();
  /** Said as JSON-RPC says that a request is not one it can take, which is how the library says the same. */
  const refuse = (response: ServerResponse, status: number, message: string): void => {
    response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message } }));
  };
  /**
   * A request through Cloudflare as the log names it: by its ray, which is how Cloudflare's own logs know
   * it, and which says nothing of who sent it. All that comes from the request is quoted in the log.
   */
  const throughCloudflareAs = (request: IncomingMessage): string => {
    const ray = request.headers['cf-ray'];
    return `A request through Cloudflare${typeof ray === 'string' ? ` (Cf-Ray ${quoted(ray, 64)})` : ''}`;
  };
  // Anyone who can reach a door can send as many requests as they like: those turned away there are
  // logged ten to a minute, and the rest counted, so that they never push the lines worth keeping out of the log.
  const refusals = new RefusalLog(logFault, { most: 10, seconds: 60 });
  let stopping = false;
  /** The requests being served, which stopping waits for. */
  const serving = new Set<ServerResponse>();

  /** The door for this Mac: it takes only this Mac's names, from no page of another site, and nothing that came through Cloudflare. */
  const fromHere = (request: IncomingMessage, response: ServerResponse): void => {
    if (markedByCloudflare(request, options.tunnel?.host)) {
      refusals.write(
        `${throughCloudflareAs(request)} came to the port for this Mac, and was refused: ${options.tunnel ? `the tunnel is to be pointed at the port of its own, ${options.tunnel.port}` : 'the server was not started with --public-host and --tunnel-port to be reached through Cloudflare'}.`,
      );
      refuse(response, 403, NOT_SIGNED_IN);
      return;
    }
    // Each answers 403 itself to what it turns away.
    if (!hostIsThisMac(request, response) || !fromThisMac(request, response)) return;
    take(request, response);
  };

  /** The tunnel's door: all that comes to it is taken to have come through Cloudflare, whatever it carries. */
  const throughTunnel = (tunnel: NonNullable<ServerOptions['tunnel']>) => (request: IncomingMessage, response: ServerResponse): void => {
    const misplaced = placeRefusal(request, tunnel);
    if (misplaced !== null) {
      refusals.write(`${throughCloudflareAs(request)} was refused, as ${misplaced}.`);
      refuse(response, 403, NOT_SIGNED_IN);
      return;
    }
    if (!tunnel.access) {
      take(request, response, 'the server was not given --access-team and --access-audience to check its token by');
      return;
    }
    const token = request.headers['cf-access-jwt-assertion'];
    tunnel.access
      .refusal(Array.isArray(token) ? undefined : token)
      .then((why) => {
        if (why === null) return take(request, response);
        refusals.write(`${throughCloudflareAs(request)} was refused, as ${why}.`);
        refuse(response, 403, NOT_SIGNED_IN);
      })
      .catch((error: unknown) => {
        // A fault in the check itself, not a refusal: keys that cannot be had are a refusal of their own, so this comes only of a mistake here, and each is kept.
        logFault(`A request through Cloudflare could not be checked: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
        response.destroy();
      });
  };

  /** Serves a request from where it may come; one through Cloudflare while there is no way to check Access's token, for why there is none, only to list. */
  function take(request: IncomingMessage, response: ServerResponse, unsigned: string | null = null): void {
    // One sent once stopping has begun, on a connection that was open already, is not taken.
    if (stopping) {
      refuse(response, 503, STOPPING);
      return;
    }
    serving.add(response);
    response.on('close', () => serving.delete(response));
    if (new URL(request.url ?? '/', 'http://127.0.0.1').pathname !== PATH) {
      response.writeHead(404).end();
      return;
    }
    if (request.method !== 'POST') {
      void serve(request, response);
      return;
    }
    readRequest(request, limits.requestBytes, limits.listItems)
      .then((body) => {
        // All of it came only once stopping had begun: it is not taken, as nothing is once stopping begins.
        if (stopping) refuse(response, 503, STOPPING);
        else if (unsigned === null) return serve(request, response, body);
        else {
          const method = (body as { method?: unknown }).method;
          if (typeof method !== 'string' || !LISTING.has(method)) {
            refusals.write(`${throughCloudflareAs(request)} was refused, as ${unsigned}, and it asks for ${quoted(method, 100)}: without it only the tools are listed.`);
            refuse(response, 403, NOT_SIGNED_IN);
            return;
          }
          refusals.write(`${throughCloudflareAs(request)} was only given the list of tools, as ${unsigned}.`);
          return serve(request, response, body);
        }
      })
      .catch((error: unknown) => {
        // There is nobody to answer.
        if (error instanceof Gone) {
          response.destroy();
          return;
        }
        if (!(error instanceof Refused)) {
          logFault(`A request could not be read: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
          response.destroy();
          return;
        }
        refuse(response, error.status, error.message);
      });
  }

  const tooMany = JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'The server has as many connections open as it may. Ask again in a while.' } });
  /**
   * Opens a door: a port on 127.0.0.1 alone, answered as given. Each door
   * holds its own connections, up to the most: so those held through the
   * tunnel never keep this Mac's own requests out.
   */
  const door = async (port: number, answer: (request: IncomingMessage, response: ServerResponse) => void, as: (request: IncomingMessage) => string) => {
    // Node looks at how long each request has been coming only so often: by default, every thirty seconds.
    const http = createServer({ requestTimeout: limits.sendingSeconds * 1000, headersTimeout: limits.sendingSeconds * 1000, connectionsCheckingInterval: 1000 }, (request, response) => {
      // Answered already, on a connection past the most the door holds: what it sends is not taken.
      if (turnedAway.has(request.socket)) return;
      // The library would make the request's URL of it, and fail with a fault logged in full, for anyone to cause at will.
      if (hostnameOf(request) === null) {
        refusals.write(`${as(request)} was refused, as its Host, ${quoted(request.headers.host)}, is not the name of a host.`);
        refuse(response, 403, 'The Host of this request is not the name of a host.');
        return;
      }
      answer(request, response);
    });
    // Each connection held open holds what has come of its request, and a sender that is slow on purpose
    // could hold enough to keep any other from being served. One past the most is answered and closed.
    const open = new Set<Socket>();
    const turnedAway = new WeakSet<Socket>();
    http.on('connection', (socket: Socket) => {
      if (open.size >= limits.connections) {
        turnedAway.add(socket);
        socket.on('error', () => undefined);
        socket.end(`HTTP/1.1 503 Service Unavailable\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(tooMany)}\r\nConnection: close\r\n\r\n${tooMany}`);
        return;
      }
      open.add(socket);
      socket.on('close', () => open.delete(socket));
    });
    await new Promise<void>((listening, failed) => {
      http.once('error', failed);
      http.listen(port, '127.0.0.1', () => listening());
    });
    return http;
  };

  const doors: Server[] = [];
  try {
    doors.push(await door(options.port, fromHere, () => 'A request to the port for this Mac'));
    if (options.tunnel) doors.push(await door(options.tunnel.port, throughTunnel(options.tunnel), throughCloudflareAs));
  } catch (error) {
    for (const http of doors) http.close();
    await keeper.close();
    throw error;
  }
  const urlOf = (http: Server): string => `http://127.0.0.1:${(http.address() as AddressInfo).port}${PATH}`;

  return {
    url: urlOf(doors[0]!),
    ...(doors[1] ? { tunnelUrl: urlOf(doors[1]) } : {}),
    async close() {
      // No request is taken from now on, at either door, on a new connection or an open one; those taken are
      // finished; and those still being sent are answered that they are not taken, once they have come or for so long.
      stopping = true;
      const stopped = Promise.all(doors.map((http) => new Promise((done) => http.close(done))));
      for (const http of doors) http.closeIdleConnections();
      await keeper.close();
      await new Promise<void>((done) => {
        // None is still coming past this, by when it would have been let go as too long coming.
        const timer = setTimeout(done, limits.sendingSeconds * 1000).unref();
        const look = (): void => {
          if (serving.size > 0) return;
          clearTimeout(timer);
          done();
        };
        for (const response of serving) response.on('close', look);
        look();
      });
      await handler.close();
      for (const http of doors) http.closeAllConnections();
      await stopped;
      refusals.close();
    },
  };
}
