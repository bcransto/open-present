import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import type { Endpoints } from '../../mcp/google.ts';

/**
 * A Google of the tests' own, on 127.0.0.1, for the MCP server's Drive store
 * and its sign-in: the token endpoint, the consent page as far as the
 * program sees it, and the calls to Drive the store makes, answered as
 * Drive's API answers them. As Drive does under the `drive.file` scope, it
 * answers for a file the app may not see as if there were none, and leaves
 * it out of a folder's list. As Drive does, it saves over a file with no
 * condition: there is none to give. And it can be told to misbehave as
 * Google can: to say it is busy or failing, to answer slowly or not at all,
 * to stop part way through an answer, or to do what was asked and lose the
 * answer.
 */

export const FOLDER = 'application/vnd.google-apps.folder';
export const SHORTCUT = 'application/vnd.google-apps.shortcut';
export const DOCUMENT = 'application/vnd.google-apps.document';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';

export interface FakeFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  trashed: boolean;
  /** Whether the app may see it, as it may a file it made or was given. */
  visible: boolean;
  /** Each version of what it holds, the last the one it holds now. A folder holds none. */
  revisions: Array<{ id: string; bytes: Uint8Array; modifiedTime: string }>;
  /** The shared drive it is in, if it is in one rather than in My Drive. */
  driveId?: string;
  /** What the app that made it set on it for itself alone, as Drive's `appProperties`. */
  appProperties?: Record<string, string>;
  /** When it was made. */
  createdTime: string;
  /** Whose it is, when it is not the teacher's own: someone else's, shared with them. */
  owner?: string;
  /** Set false for a file the teacher may look at and not change, as one shared with them to view. */
  canEdit?: boolean;
}

/** What the fake can be told to do in place of answering a request as Drive would. */
export type Misdeed =
  /** Answers with this status, as Drive says it is busy or has failed, with Drive's reason. */
  | { status: number; reason?: string; retryAfter?: string }
  /** Never answers. */
  | { hang: true }
  /** Answers only after so many milliseconds. */
  | { slow: number }
  /** Answers only once something else has happened, which it is told of as the request comes. */
  | { held: () => Promise<void> }
  /** Begins its answer, sends half of it and closes the connection. */
  | { cut: true }
  /** Does what was asked, then closes the connection with no answer. */
  | { lose: true }
  /** Has something happen just before it does what was asked, as another save coming at that moment. */
  | { before: () => void }
  /** Answers that what was asked is to be asked of another address. */
  | { redirect: string }
  /** Closes the connection with no answer, having done nothing of what was asked. */
  | { drop: true }
  /** Takes all of an upload but says only that all of it has come, and saves it at the next request to its address. */
  | { notYet: true }
  /** Takes only so many bytes of what an upload request sends, and says how many of all it has. */
  | { partly: number };

/** Which of the requests Drive answers. */
export type Route = 'token' | 'list' | 'ids' | 'about' | 'media' | 'revisions' | 'start' | 'upload';

export interface Asked {
  route: Route;
  method: string;
  url: string;
  /** The range an upload request said it sent or asked about, if any. */
  range?: string;
}

const id = (): string => randomBytes(21).toString('base64url');
/**
 * A time for each new version, each later than the one before, as Drive gives a version the time it was made: now, by
 * the clock of the Mac the tests run on, unless the one before was later.
 */
let clock = Date.parse('2026-12-01T00:00:00Z');
const later = (): string => new Date((clock = Math.max(clock + 1000, Date.now()))).toISOString();
const version = (bytes: Uint8Array) => ({ id: id(), bytes, modifiedTime: later() });
const md5 = (bytes: Uint8Array): string => createHash('md5').update(bytes).digest('hex');
const isGoogleKind = (mimeType: string): boolean => mimeType.startsWith('application/vnd.google-apps.');

/** A file's details, as Drive gives them, of the fields asked for, top-level names alone. */
function detailsOf(file: FakeFile, fields: string[]): Record<string, unknown> {
  const head = file.revisions.at(-1);
  const all: Record<string, unknown> = { kind: 'drive#file', id: file.id, name: file.name, mimeType: file.mimeType, parents: file.parents, trashed: file.trashed, createdTime: file.createdTime };
  if (head) all.modifiedTime = head.modifiedTime;
  if (file.appProperties) all.appProperties = file.appProperties;
  // Only a file with content of its own, not a folder, a shortcut or a Google Doc, has these.
  // The SHA-256 of what is in the file is among what Drive's own account of a file lists. It has not been seen here on Drive itself.
  if (head && !isGoogleKind(file.mimeType)) Object.assign(all, { size: String(head.bytes.byteLength), md5Checksum: md5(head.bytes), sha256Checksum: createHash('sha256').update(head.bytes).digest('hex'), headRevisionId: head.id });
  if (file.driveId) all.driveId = file.driveId;
  // A file in a shared drive is the drive's, and one shared with the teacher is its owner's.
  all.ownedByMe = !file.owner && !file.driveId;
  const given = Object.fromEntries(Object.entries(all).filter(([key]) => fields.includes(key)));
  // What the teacher may do with it, of which one part is asked for as `capabilities/canEdit`.
  if (fields.includes('capabilities/canEdit')) given.capabilities = { canEdit: file.canEdit !== false };
  return given;
}

/** The fields asked for of files in a list, as `nextPageToken,files(id,name)` asks them. */
const listFields = (fields: string): string[] => /files\(([^)]*)\)/.exec(fields)?.[1]?.split(',') ?? [];

/** What a sign-in session that the consent page gave a code for was. */
interface Consent {
  clientId: string;
  redirectUri: string;
  challenge: string;
}

interface Session {
  /** Whether all of it has come and it is not saved yet. */
  waiting?: boolean;
  fileId: string | null;
  /** The id a new file is to be made with, one Drive gave out to be used so. */
  newId: string | null;
  name: string | null;
  parents: string[];
  declared: number | null;
  fields: string[];
  received: Uint8Array;
  done: FakeFile | null;
  /** What a new file is made as, and what its maker sets on it for itself. */
  mimeType: string;
  /** What the sending said its bytes are, or `null` if it did not say. */
  declaredType: string | null;
  appProperties?: Record<string, string>;
}

export class FakeGoogle {
  readonly files = new Map<string, FakeFile>();
  readonly asked: Asked[] = [];
  readonly clientId = 'fake-client.apps.googleusercontent.com';
  /** Each secret is one of a kind, and says what it is, so that a test can look for it where none should be. */
  readonly clientSecret = `SECRET-client-${id()}`;
  /** The refresh tokens Google would take now. Taking one out of here is taking the sign-in back. */
  readonly refreshTokens = new Set<string>();
  /** How long an access token lasts, in seconds. */
  accessSeconds = 3600;
  /** The most files given in one page of a list, whatever is asked: Drive's is 1000. */
  pageMost = 1000;
  /** Whether a search says it could not look everywhere, as Drive's may. */
  searchIncomplete = false;
  /** The fields given in the answer to a finished upload, whatever was asked, if set: what Drive gives there is not written down. */
  uploadAnswerFields: string[] | null = null;
  /** The fields given in the answer to a status query of a finished upload, whatever was asked, if set. */
  statusAnswerFields: string[] | null = null;
  /** Whether a file is made under an id of Drive's own, whatever id it was asked to be made with: Drive does not say that it keeps to it. */
  ignoreChosenIds = false;
  /** The MD5 the answer to a finished sending says, if set, whatever was saved. */
  uploadAnswerMd5: string | null = null;
  /** Every id Drive gave out for files to be made with. */
  readonly generated = new Set<string>();
  /** Versions left out when a file's versions are listed, by id, as Drive may not list every one. */
  readonly revisionsLeftOut = new Set<string>();
  /** Whether a file's versions are listed newest first: Drive does not say in which order it lists them. */
  revisionsBackwards = false;
  /** How many times, once a file is next saved by an upload, its details leave out its MD5, as they might just after it is saved. */
  md5Late = 0;
  /** Whether an upload has been saved since md5Late was set. */
  private md5LateFrom = false;
  /** Every refresh and access token given out, so that a test can look for them where none should be. */
  readonly issued: string[] = [];
  /** What the consent page grants, as a person can untick what they would not give. */
  granted = SCOPE;
  /** How far Google's clock, as each answer's `Date` says it, is from the clock of the Mac the tests run on, in milliseconds. */
  clockOff = 0;

  private readonly access = new Map<string, number>();
  private readonly codes = new Map<string, Consent>();
  private readonly sessions = new Map<string, Session>();
  private readonly misdeeds = new Map<Route, Misdeed[]>();
  private readonly sockets = new Set<Socket>();
  private readonly server: Server;
  readonly endpoints: Endpoints;

  private constructor(server: Server) {
    this.server = server;
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;
    this.endpoints = { signIn: `${base}/o/oauth2/v2/auth`, token: `${base}/token`, drive: base };
  }

  static async start(): Promise<FakeGoogle> {
    let google: FakeGoogle | null = null;
    const server = createServer((request, response) => {
      void google!.answer(request, response);
    });
    server.on('connection', (socket: Socket) => {
      google?.sockets.add(socket);
      socket.on('close', () => google?.sockets.delete(socket));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    google = new FakeGoogle(server);
    return google;
  }

  async close(): Promise<void> {
    for (const socket of this.sockets) socket.destroy();
    await new Promise((done) => this.server.close(done));
  }

  /** The client's secret and every token given out: what must never be logged, kept in the change log, given back by a tool or printed. */
  secrets(): string[] {
    return [this.clientSecret, ...this.issued];
  }

  /** The secrets in some text, as it should have none of them. */
  secretsIn(text: string): string[] {
    return this.secrets().filter((secret) => text.includes(secret));
  }

  /** A refresh token Google takes, as a sign-in would have given. */
  signedIn(): string {
    const token = `SECRET-refresh-${id()}`;
    this.refreshTokens.add(token);
    this.issued.push(token);
    return token;
  }

  /** An access token Google takes, as the browser's sign-in gives one straight back to the page. */
  accessToken(): string {
    const token = `SECRET-access-${id()}`;
    this.access.set(token, Date.now() + this.accessSeconds * 1000);
    this.issued.push(token);
    return token;
  }

  /** Whether Google would take this access token now. */
  takes(token: string): boolean {
    return (this.access.get(token) ?? 0) >= Date.now();
  }

  /** Turns down every access token given out so far, as Google does once they have run out. */
  expireAccessTokens(): void {
    this.access.clear();
  }

  /** Makes the next requests of a route misbehave, one misdeed to a request, in order. */
  misbehave(route: Route, ...misdeeds: Misdeed[]): void {
    this.misdeeds.set(route, [...(this.misdeeds.get(route) ?? []), ...misdeeds]);
  }

  /** Lets go of the misdeeds planned for a route that have not been done yet. */
  behave(route: Route): void {
    this.misdeeds.delete(route);
  }

  /** How many requests of a route have been asked. */
  count(route: Route): number {
    return this.asked.filter((each) => each.route === route).length;
  }

  /** The key Drive gives with a folder, by the folder's id, and then takes no request that names the folder without. */
  readonly resourceKeys = new Map<string, string>();

  /** Makes a folder. Its id is any that Drive might give, unless one is asked for: Drive's ids can begin with a dash. */
  folder(name: string, options: { parents?: string[]; visible?: boolean; trashed?: boolean; driveId?: string; id?: string } = {}): string {
    const made: FakeFile = {
      id: options.id ?? id(),
      name,
      mimeType: FOLDER,
      parents: options.parents ?? ['root'],
      trashed: options.trashed ?? false,
      visible: options.visible ?? true,
      revisions: [],
      createdTime: later(),
      ...(options.driveId ? { driveId: options.driveId } : {}),
    };
    this.files.set(made.id, made);
    return made.id;
  }

  /** Puts a file in Drive, as the app or the person would have. */
  file(
    name: string,
    bytes: Uint8Array,
    options: { parent: string; mimeType?: string; visible?: boolean; trashed?: boolean; appProperties?: Record<string, string>; owner?: string; driveId?: string },
  ): string {
    const first = version(bytes);
    const made: FakeFile = {
      id: id(),
      name,
      mimeType: options.mimeType ?? 'application/octet-stream',
      parents: [options.parent],
      trashed: options.trashed ?? false,
      visible: options.visible ?? true,
      revisions: [first],
      createdTime: first.modifiedTime,
      ...(options.appProperties ? { appProperties: options.appProperties } : {}),
      ...(options.owner ? { owner: options.owner } : {}),
      ...(options.driveId ? { driveId: options.driveId } : {}),
    };
    this.files.set(made.id, made);
    return made.id;
  }

  /** Saves new bytes into a file, as the app would. */
  saveElsewhere(fileId: string, bytes: Uint8Array): void {
    this.files.get(fileId)!.revisions.push(version(bytes));
  }

  /** Saves every upload that has all come and is not saved yet, as Drive may after saying its address has run out. */
  commitWaiting(): void {
    for (const session of this.sessions.values()) if (session.waiting) this.commit(session);
  }

  /** The files of a name in a folder, binned or not, seen or not. */
  named(name: string, parent: string): FakeFile[] {
    return [...this.files.values()].filter((file) => file.name === name && file.parents.includes(parent));
  }

  /**
   * Plays the person at Google's consent page, given the address the
   * program sent them to: if it asks as a sign-in should, gives back the
   * address Google would send the browser back to, with a code.
   */
  consent(address: string, options: { refuse?: string; state?: string } = {}): string {
    const asked = new URL(address);
    const query = asked.searchParams;
    const redirect = query.get('redirect_uri') ?? '';
    if (`${asked.origin}${asked.pathname}` !== this.endpoints.signIn) throw new Error(`The sign-in went to ${asked.origin}${asked.pathname}.`);
    if (query.get('client_id') !== this.clientId) throw new Error('The sign-in named another client.');
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(redirect)) throw new Error(`The sign-in is to come back to ${redirect}, which is not this Mac.`);
    if (query.get('response_type') !== 'code') throw new Error('The sign-in does not ask for a code.');
    if (query.get('scope') !== SCOPE) throw new Error(`The sign-in asks for ${query.get('scope')}.`);
    if (query.get('code_challenge_method') !== 'S256' || !query.get('code_challenge')) throw new Error('The sign-in has no PKCE challenge.');
    const back = new URL(redirect);
    back.searchParams.set('state', options.state ?? query.get('state') ?? '');
    if (options.refuse) {
      back.searchParams.set('error', options.refuse);
      return back.toString();
    }
    const code = `code-${id()}`;
    this.codes.set(code, { clientId: this.clientId, redirectUri: redirect, challenge: query.get('code_challenge')! });
    back.searchParams.set('code', code);
    back.searchParams.set('scope', this.granted);
    return back.toString();
  }

  private async answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? '/', this.endpoints.drive);
    const method = request.method ?? 'GET';
    const body = await new Promise<Uint8Array>((done) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => done(new Uint8Array(Buffer.concat(chunks))));
    });
    // As Google's API does, every answer says the time by Google's clock.
    response.setHeader('date', new Date(Date.now() + this.clockOff).toUTCString());
    const route = this.routeOf(method, url);
    if (!route) return void response.writeHead(404).end();
    const range = request.headers['content-range'];
    this.asked.push({ route, method, url: url.toString(), ...(range === undefined ? {} : { range }) });

    const misdeed = this.misdeeds.get(route)?.shift();
    if (misdeed && 'hang' in misdeed) return;
    // Fixed wait (stand-in): a Google that is slow on purpose, by as long as the test says.
    if (misdeed && 'slow' in misdeed) await new Promise((done) => setTimeout(done, misdeed.slow));
    if (misdeed && 'held' in misdeed) await misdeed.held();
    if (misdeed && 'status' in misdeed) {
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (misdeed.retryAfter) headers['retry-after'] = misdeed.retryAfter;
      const reason = misdeed.reason ?? 'backendError';
      return void response.writeHead(misdeed.status, headers).end(JSON.stringify({ error: { code: misdeed.status, message: `Drive said ${reason}.`, errors: [{ reason, message: `Drive said ${reason}.` }] } }));
    }
    if (misdeed && 'before' in misdeed) misdeed.before();
    if (misdeed && 'redirect' in misdeed) return void response.writeHead(302, { location: misdeed.redirect }).end();
    if (misdeed && 'drop' in misdeed) return void response.socket?.destroy();

    if (route !== 'token') {
      const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];
      const until = token === undefined ? undefined : this.access.get(token);
      if (until === undefined || until < Date.now()) return this.error(response, 401, 'authError', 'Invalid Credentials');
    }
    const taken = misdeed && 'partly' in misdeed ? body.subarray(0, misdeed.partly) : body;
    const answered = this.work(route, method, url, request, taken, misdeed !== undefined && 'notYet' in misdeed);
    if (misdeed && 'lose' in misdeed) return void response.socket?.destroy();
    if (misdeed && 'cut' in misdeed) {
      response.writeHead(answered.status, { ...answered.headers, 'content-length': String(answered.body.byteLength) });
      response.write(answered.body.subarray(0, Math.floor(answered.body.byteLength / 2)));
      // Fixed wait (stand-in): a Google that cuts its answer off part of the way through it.
      setTimeout(() => response.socket?.destroy(), 20);
      return;
    }
    response.writeHead(answered.status, answered.headers).end(answered.body);
  }

  private routeOf(method: string, url: URL): Route | null {
    const path = url.pathname;
    if (path === '/token' && method === 'POST') return 'token';
    if (path === '/drive/v3/files' && method === 'GET') return 'list';
    if (path === '/drive/v3/files/generateIds' && method === 'GET') return 'ids';
    if (/^\/drive\/v3\/files\/[^/]+\/revisions$/.test(path) && method === 'GET') return 'revisions';
    if (/^\/drive\/v3\/files\/[^/]+$/.test(path) && method === 'GET') return url.searchParams.get('alt') === 'media' ? 'media' : 'about';
    if (path.startsWith('/upload/drive/v3/files') && method === 'PUT' && url.searchParams.has('upload_id')) return 'upload';
    if (path.startsWith('/upload/drive/v3/files') && (method === 'POST' || method === 'PATCH')) return 'start';
    return null;
  }

  /** Saves what an upload brought: a new version of its file, or a new file. */
  private commit(session: Session): void {
    session.waiting = false;
    if (this.md5Late > 0) this.md5LateFrom = true;
    if (session.fileId) {
      const file = this.files.get(session.fileId)!;
      file.revisions.push(version(session.received));
      // Drive takes a file's kind from what a new version of it is sent as, where the sending says nothing else of it.
      // That is by Drive's own account of `mimeType`, and has not been shown here against Drive itself.
      if (session.declaredType !== null) file.mimeType = session.declaredType;
      session.done = file;
    } else {
      const first = version(session.received);
      const made: FakeFile = {
        id: session.newId ?? id(),
        name: session.name!,
        mimeType: session.mimeType,
        parents: session.parents,
        trashed: false,
        visible: true,
        revisions: [first],
        createdTime: first.modifiedTime,
        ...(session.appProperties ? { appProperties: session.appProperties } : {}),
      };
      this.files.set(made.id, made);
      session.done = made;
    }
  }

  private error(response: ServerResponse, status: number, reason: string, message: string): void {
    response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { code: status, message, errors: [{ reason, message }] } }));
  }

  private work(route: Route, method: string, url: URL, request: IncomingMessage, body: Uint8Array, notYet: boolean): { status: number; headers: Record<string, string>; body: Uint8Array } {
    /** Whether a request that names a folder came with the folder's key, if it has one: https://developers.google.com/workspace/drive/api/guides/resource-keys */
    const keyGiven = (folder: string): boolean => {
      const key = this.resourceKeys.get(folder);
      return key === undefined || String(request.headers['x-goog-drive-resource-keys'] ?? '').split(',').includes(`${folder}/${key}`);
    };
    const json = (status: number, value: unknown, headers: Record<string, string> = {}) => ({ status, headers: { 'content-type': 'application/json', ...headers }, body: new TextEncoder().encode(JSON.stringify(value)) });
    const failed = (status: number, reason: string) => json(status, { error: { code: status, message: `Drive said ${reason}.`, errors: [{ reason, message: `Drive said ${reason}.` }] } });
    // A file in a shared drive is answered for only to a request that says it can take one.
    const seen = (fileId: string): FakeFile | null => {
      const file = this.files.get(fileId);
      return file?.visible && (!file.driveId || url.searchParams.get('supportsAllDrives') === 'true') ? file : null;
    };
    // The part of the path after files/: /drive/v3/files/<id>, /drive/v3/files/<id>/revisions, /upload/drive/v3/files/<id>.
    const fileIdIn = (): string => decodeURIComponent(/\/files\/([^/]+)/.exec(url.pathname)?.[1] ?? '');

    switch (route) {
      case 'token': {
        const form = new URLSearchParams(new TextDecoder().decode(body));
        if (form.get('client_id') !== this.clientId || form.get('client_secret') !== this.clientSecret) return json(401, { error: 'invalid_client', error_description: 'The OAuth client was not found.' });
        const give = (): string => {
          const token = `SECRET-access-${id()}`;
          this.access.set(token, Date.now() + this.accessSeconds * 1000);
          this.issued.push(token);
          return token;
        };
        if (form.get('grant_type') === 'refresh_token') {
          if (!this.refreshTokens.has(form.get('refresh_token') ?? '')) return json(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' });
          return json(200, { access_token: give(), expires_in: this.accessSeconds, scope: this.granted, token_type: 'Bearer' });
        }
        if (form.get('grant_type') === 'authorization_code') {
          const consent = this.codes.get(form.get('code') ?? '');
          this.codes.delete(form.get('code') ?? '');
          const verifier = form.get('code_verifier') ?? '';
          if (!consent || consent.redirectUri !== form.get('redirect_uri') || createHash('sha256').update(verifier).digest('base64url') !== consent.challenge) {
            return json(400, { error: 'invalid_grant', error_description: 'Bad Request' });
          }
          return json(200, { access_token: give(), expires_in: this.accessSeconds, refresh_token: this.signedIn(), scope: this.granted, token_type: 'Bearer' });
        }
        return json(400, { error: 'unsupported_grant_type' });
      }
      case 'list': {
        const q = url.searchParams.get('q') ?? '';
        // A folder's files, all of them or those of one name, in which a quote and a backslash are written with a backslash before them.
        const inFolder = /^'([A-Za-z0-9_-]+)' in parents(?: and name = '((?:[^'\\]|\\['\\])*)')? and trashed = false$/.exec(q);
        const parent = inFolder?.[1];
        const called = inFolder?.[2]?.replace(/\\(.)/g, '$1');
        const everywhere = url.searchParams.get('supportsAllDrives') === 'true' && url.searchParams.get('includeItemsFromAllDrives') === 'true';
        // The teacher's own files the app set a property on for itself, or of a name, as the app's settings are looked for.
        const kept = /^\(appProperties has \{ key='([^']+)' and value='([^']+)' \} or name = '([^']+)'\) and 'me' in owners and trashed = false$/.exec(q);
        if (!parent && !kept) return failed(400, 'invalidQuery');
        if (parent && !keyGiven(parent)) return failed(404, 'notFound');
        // A file in a shared drive is the drive's, and no one's own.
        const asked = (file: FakeFile): boolean =>
          parent ? file.parents.includes(parent) && (called === undefined || (file.name === called && (!file.driveId || everywhere))) : (file.appProperties?.[kept![1]!] === kept![2] || file.name === kept![3]) && !file.owner && !file.driveId;
        // In no order of its own, as Drive promises none, unless asked for the oldest first.
        const found = [...this.files.values()].filter((file) => file.visible && !file.trashed && asked(file)).reverse();
        const orderBy = url.searchParams.get('orderBy');
        if (orderBy !== null && orderBy !== 'createdTime') return failed(400, 'invalidParameter');
        const children = orderBy ? found.sort((one, other) => one.createdTime.localeCompare(other.createdTime)) : found;
        const size = Math.min(Number(url.searchParams.get('pageSize') ?? 100), this.pageMost);
        const from = Number(url.searchParams.get('pageToken') ?? 0);
        const fields = listFields(url.searchParams.get('fields') ?? '');
        const page = children.slice(from, from + size).map((file) => detailsOf(file, fields));
        return json(200, {
          files: page,
          ...(from + size < children.length ? { nextPageToken: String(from + size) } : {}),
          ...(this.searchIncomplete ? { incompleteSearch: true } : {}),
        });
      }
      case 'ids': {
        const count = Number(url.searchParams.get('count') ?? 10);
        if (url.searchParams.get('space') !== 'drive' || url.searchParams.get('type') !== 'files') return failed(400, 'invalidParameter');
        const ids = Array.from({ length: count }, () => id());
        for (const each of ids) this.generated.add(each);
        return json(200, { kind: 'drive#generatedIds', space: 'drive', ids });
      }
      case 'about': {
        const file = seen(fileIdIn());
        if (!file) return failed(404, 'notFound');
        const details = detailsOf(file, (url.searchParams.get('fields') ?? 'id,name,mimeType').split(','));
        if (this.md5Late > 0 && this.md5LateFrom) {
          this.md5Late -= 1;
          if (this.md5Late === 0) this.md5LateFrom = false;
          delete details.md5Checksum;
        }
        return json(200, details);
      }
      case 'media': {
        const file = seen(fileIdIn());
        if (!file) return failed(404, 'notFound');
        if (isGoogleKind(file.mimeType)) return failed(403, 'fileNotDownloadable');
        return { status: 200, headers: { 'content-type': file.mimeType }, body: file.revisions.at(-1)!.bytes };
      }
      case 'revisions': {
        const file = seen(fileIdIn());
        if (!file) return failed(404, 'notFound');
        const size = Math.min(Number(url.searchParams.get('pageSize') ?? 200), this.pageMost);
        const from = Number(url.searchParams.get('pageToken') ?? 0);
        const fields = listFields((url.searchParams.get('fields') ?? '').replace('revisions(', 'files('));
        const listed = file.revisions.filter((revision) => !this.revisionsLeftOut.has(revision.id));
        const all = this.revisionsBackwards ? listed.reverse() : listed;
        const page = all.slice(from, from + size).map((revision) => {
          const known: Record<string, unknown> = { id: revision.id, md5Checksum: md5(revision.bytes), modifiedTime: revision.modifiedTime };
          return Object.fromEntries(Object.entries(known).filter(([key]) => fields.includes(key)));
        });
        return json(200, { revisions: page, ...(from + size < all.length ? { nextPageToken: String(from + size) } : {}) });
      }
      case 'start': {
        if (url.searchParams.get('uploadType') !== 'resumable') return failed(400, 'badRequest');
        const fields = (url.searchParams.get('fields') ?? 'id,name,mimeType').split(',');
        const declared = request.headers['x-upload-content-length'] === undefined ? null : Number(request.headers['x-upload-content-length']);
        const declaredType = request.headers['x-upload-content-type'];
        const session: Session = { fileId: null, newId: null, name: null, parents: [], declared, fields, received: new Uint8Array(), done: null, mimeType: typeof declaredType === 'string' ? declaredType : 'application/octet-stream', declaredType: typeof declaredType === 'string' ? declaredType : null };
        if (method === 'PATCH') {
          const file = seen(fileIdIn());
          if (!file) return failed(404, 'notFound');
          // A file the teacher may only look at is not saved over.
          if (file.canEdit === false) return failed(403, 'insufficientFilePermissions');
          session.fileId = file.id;
        } else {
          const meta = JSON.parse(new TextDecoder().decode(body)) as { id?: string; name?: string; parents?: string[]; mimeType?: string; appProperties?: Record<string, string> };
          if (meta.mimeType) session.mimeType = meta.mimeType;
          if (meta.appProperties) session.appProperties = meta.appProperties;
          if (meta.id !== undefined && !this.ignoreChosenIds) {
            if (!this.generated.has(meta.id)) return failed(400, 'invalidParameter');
            // Made with it already: Drive says so, and makes no second file.
            if (this.files.has(meta.id)) return failed(409, 'conflict');
            session.newId = meta.id;
          }
          const parents = meta.parents ?? ['root'];
          // Under drive.file, a file is made only in a folder the app may see.
          if (parents.some((parent) => parent !== 'root' && !(seen(parent) && keyGiven(parent)))) return failed(404, 'notFound');
          session.name = meta.name ?? 'Untitled';
          session.parents = parents;
        }
        const upload = id();
        this.sessions.set(upload, session);
        const at = new URL(url.pathname, this.endpoints.drive);
        at.searchParams.set('uploadType', 'resumable');
        at.searchParams.set('upload_id', upload);
        return { status: 200, headers: { location: at.toString(), 'content-length': '0' }, body: new Uint8Array() };
      }
      case 'upload': {
        const session = this.sessions.get(url.searchParams.get('upload_id') ?? '');
        if (!session) return failed(404, 'notFound');
        const range = request.headers['content-range'];
        const finished = (fields: string[] | null = this.uploadAnswerFields): ReturnType<typeof json> => json(200, detailsOf(session.done!, fields ?? session.fields));
        if (session.done) return finished(this.statusAnswerFields ?? this.uploadAnswerFields);
        let total: number;
        if (range === undefined) {
          session.received = body;
          total = body.byteLength;
        } else {
          const asking = /^bytes \*\/(\d+)$/.exec(range);
          const sending = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
          if (asking) {
            if (session.waiting) {
              this.commit(session);
              return finished(this.statusAnswerFields ?? this.uploadAnswerFields);
            }
            const have = session.received.byteLength;
            return { status: 308, headers: have > 0 ? { range: `bytes=0-${have - 1}`, 'content-length': '0' } : { 'content-length': '0' }, body: new Uint8Array() };
          }
          if (!sending || Number(sending[1]) !== session.received.byteLength || Number(sending[1]) > Number(sending[2])) return failed(400, 'badContentRange');
          const joined = new Uint8Array(session.received.byteLength + body.byteLength);
          joined.set(session.received);
          joined.set(body, session.received.byteLength);
          session.received = joined;
          total = Number(sending[3]);
          if (session.received.byteLength < total) return { status: 308, headers: { range: `bytes=0-${session.received.byteLength - 1}`, 'content-length': '0' }, body: new Uint8Array() };
        }
        if (session.declared !== null && session.declared !== total) return failed(400, 'badContentLength');
        if (notYet) {
          session.waiting = true;
          return { status: 308, headers: { range: `bytes=0-${total - 1}`, 'content-length': '0' }, body: new Uint8Array() };
        }
        this.commit(session);
        const answered = finished();
        if (this.uploadAnswerMd5 === null) return answered;
        // An answer to the sending that says other bytes were saved than were sent, as Drive is not known to give.
        const told = JSON.parse(new TextDecoder().decode(answered.body)) as Record<string, unknown>;
        return json(200, { ...told, md5Checksum: this.uploadAnswerMd5 });
      }
    }
  }
}
