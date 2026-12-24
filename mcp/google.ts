/**
 * Google, as the MCP server reaches it: where it asks, the sign-in it keeps
 * on this Mac, the access tokens it has for that sign-in, and asking within
 * a bounded time, again after a while when Google is busy or out of reach.
 *
 * The sign-in is the one secret the server holds. It is kept in a file only
 * whoever runs the server can read, and it, the client's secret and every
 * access token go to Google alone: none is logged, put in a reply or kept
 * anywhere else. What is logged of what went wrong is what Google said of
 * it, its status and reason, and never what was sent.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { UsageError } from '../cli/engine.ts';
import { inALine } from './error-text.ts';
import { Unavailable } from './store.ts';

/**
 * Only the files the OpenPresent app (its Google Cloud project) made or was
 * given by the person, and no others: the scope the app's Drive add-on has.
 */
export const SCOPE = 'https://www.googleapis.com/auth/drive.file';

/** Where Google is asked. Tests give a Google of their own: the server is never told another. */
export interface Endpoints {
  /** The page where a person signs in and agrees. */
  signIn: string;
  /** Where a sign-in is turned into tokens. */
  token: string;
  /** Where Drive's API is, without its path. */
  drive: string;
}

export const GOOGLE: Endpoints = {
  signIn: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  drive: 'https://www.googleapis.com',
};

/** Where the sign-in is kept if no other file is named: outside the repository, in the account of whoever runs the server. */
export const SIGN_IN_FILE = join(homedir(), 'Library', 'Application Support', 'OpenPresent', 'mcp-google-sign-in.json');

/** The sign-in the server keeps: the client it signs in as, and the standing permission it was given. */
export interface SignIn {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

/** What a sign-in file says it is, so that no other file is taken for one. */
const KIND = 'openpresent-mcp-google-sign-in';

/**
 * How to sign in, for a server that keeps its sign-in at `path`: the first
 * time, with the client's file, and again, with the client kept with the
 * sign-in. A sign-in kept anywhere but where it is kept if no other place is
 * named is named, so that the one made is the one the server reads.
 */
function signingIn(path: string, first: boolean): string {
  const named = resolve(path) === SIGN_IN_FILE ? '' : ` --sign-in ${JSON.stringify(path)}`;
  const command = `npm run mcp -- sign-in${first ? ' --client <the client file from Google>' : ''}${named}`;
  return first ? `Whoever runs the server must sign it in, on the Mac it runs on, with: ${command}` : `Whoever runs the server must sign it in again, on the Mac it runs on, with: ${command}`;
}

/** A sentence as it is said within another, after a colon or a comma: without its capital. */
const within = (sentence: string): string => sentence.charAt(0).toLowerCase() + sentence.slice(1);

/**
 * What is said when Google turns the sign-in down because the school's
 * Google Workspace admin has not allowed the client the access it asks for:
 * a new client of an internal app can be held back so until it is trusted.
 */
export const ADMIN_STOPPED =
  "The school's Google Workspace admin has not let this client of the OpenPresent app have the access to Google Drive it asks for (admin_policy_enforced). It is the admin who can allow it, in the Google Admin console's API controls (https://support.google.com/a/answer/7281227), by trusting the client or the app.";

/** A sign-in Google turned down, or none there is: told in plain words, with Google's word for why logged. */
export class SignedOut extends Unavailable {}

/** The sign-in file cannot be used as it is: a link, not a file, readable by others, or not one the server made. */
export class BadSignIn extends UsageError {}

/**
 * Where an answer sends its request on to, if it does: the host alone, as
 * the rest of the address may hold what is not to be logged. Null for an
 * answer that is no such sending on. Nothing of the server's follows one.
 */
export function sentOnTo(response: Response, from: string): string | null {
  if (response.status < 300 || response.status >= 400) return null;
  const to = response.headers.get('location');
  if (!to) return 'no address';
  try {
    return new URL(to, from).host;
  } catch {
    return 'an address that is not one';
  }
}

/** Reads the sign-in, if it is there and only its owner can read it. */
export async function readSignIn(path: string): Promise<SignIn> {
  // A link is not followed: the file is the one named, as it was written.
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') throw new SignedOut(`The server has no sign-in to Google Drive: none is kept at ${path}. ${signingIn(path, true)}`, `no sign-in file at ${path}`);
    if (error.code === 'ELOOP') {
      throw new BadSignIn(`The sign-in at ${path} is a link to another file, and the server follows no link to its sign-in, so it is not used. Remove the link, and then: ${within(signingIn(path, true))}`);
    }
    throw error;
  });
  try {
    const about = await file.stat();
    if (!about.isFile()) throw new BadSignIn(`${path} is not a file, so it holds no sign-in.`);
    // Anyone else on this Mac who could read it could reach the lessons, as the server does.
    if ((about.mode & 0o077) !== 0 || (process.getuid && about.uid !== process.getuid())) {
      throw new BadSignIn(
        `The sign-in at ${path} could be read or changed by someone other than you, so it is not used. If it is yours, make it yours alone, with: chmod 600 "${path}". If it is not, remove it, and then: ${within(signingIn(path, true))}`,
      );
    }
    const kept = JSON.parse(await file.readFile('utf8')) as Record<string, unknown>;
    const { kind, client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken } = kept;
    if (kind !== KIND || typeof clientId !== 'string' || typeof clientSecret !== 'string' || typeof refreshToken !== 'string') {
      throw new BadSignIn(`${path} is not a sign-in the server made. ${signingIn(path, true)}`);
    }
    return { clientId, clientSecret, refreshToken };
  } catch (error) {
    if (error instanceof SyntaxError) throw new BadSignIn(`${path} is not a sign-in the server made. ${signingIn(path, true)}`);
    throw error;
  } finally {
    await file.close();
  }
}

/**
 * Keeps a sign-in, readable by its owner alone, in place of any there was.
 * It is written beside its place and moved there, so that one cut short
 * leaves the one before as it was.
 */
export async function writeSignIn(path: string, signIn: SignIn): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const beside = join(dirname(path), `.${randomUUID()}.saving`);
  const file = await open(beside, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try {
    await file.writeFile(`${JSON.stringify({ kind: KIND, client_id: signIn.clientId, client_secret: signIn.clientSecret, refresh_token: signIn.refreshToken }, null, 2)}\n`);
    await file.sync();
    await file.close();
    await rename(beside, path);
  } catch (error) {
    await file.close().catch(() => undefined);
    await rm(beside, { force: true });
    throw error;
  }
}

/** A request that had no answer: Google could not be reached, or did not answer in time, or stopped part way. */
export class NoAnswer extends Error {}

/** One request, which is given up on at `by`, a time in milliseconds. It throws `NoAnswer` if there is none. */
export async function fetchBy(url: string, init: RequestInit, by: number): Promise<Response> {
  const left = by - Date.now();
  if (left <= 0) throw new NoAnswer('There was no time left to ask.');
  try {
    // The same signal bounds the answer's body as it comes, so whoever reads it is bounded too. A request
    // sent on elsewhere is not followed, as the token would go with it: the answer that sends it on is
    // given back as it is, as is Drive's 308, which says how much of a file has come and is no redirect.
    return await fetch(url, { ...init, signal: AbortSignal.timeout(left), redirect: 'manual' });
  } catch (error) {
    throw new NoAnswer(answerless(error));
  }
}

/** What is known of a request that had no answer, in a line: never what was sent. */
export function answerless(error: unknown): string {
  if (error instanceof NoAnswer) return error.message;
  if (error instanceof Error && error.name === 'TimeoutError') return 'It was not answered in time.';
  const cause = error instanceof Error && error.cause instanceof Error ? `: ${error.cause.message}` : '';
  return `${inALine(error)}${cause}`;
}

/** Google's word for why it refused, from an answer's body, such as `rateLimitExceeded` or `invalid_grant`. */
export async function reasonIn(response: Response): Promise<{ reason: string; message: string }> {
  const body = await response.text().catch(() => '');
  try {
    const said = JSON.parse(body) as { error?: unknown; error_description?: unknown };
    // Drive says { error: { errors: [{ reason }], message } }; signing in says { error: "invalid_grant" }.
    if (typeof said.error === 'string') return { reason: said.error, message: typeof said.error_description === 'string' ? said.error_description : '' };
    const error = said.error as { errors?: Array<{ reason?: unknown }>; message?: unknown; status?: unknown } | undefined;
    const reason = error?.errors?.[0]?.reason ?? error?.status;
    return { reason: typeof reason === 'string' ? reason : '', message: typeof error?.message === 'string' ? error.message : '' };
  } catch {
    return { reason: '', message: body.slice(0, 200) };
  }
}

/** Whether Google asks that a request be made again after a while: it is busy, or failed of itself. */
export function isPassing(status: number, reason: string): boolean {
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) return true;
  return status === 403 && (reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded');
}

/** The most times a request is made before it is given up on, however much time is left. */
export const TRIES = 5;

/**
 * Waits before a request is made again, longer each time and by a part
 * left to chance, so that requests that failed together do not come again
 * together, as Google asks. Gives back false, having waited for nothing, if
 * the wait would end after `by`.
 *
 * @param tried how many times it has been made already
 * @param first how long the first wait is at most, in milliseconds, each after twice the one before
 * @param asked how long Google asked to be left, in seconds, if it said
 */
export async function waitToTryAgain(tried: number, first: number, by: number, asked: string | null = null): Promise<boolean> {
  const backoff = Math.min(32 * first, first * 2 ** (tried - 1)) * (0.5 + Math.random() / 2);
  const wanted = asked !== null && /^\d+$/.test(asked) ? Math.max(backoff, Number(asked) * 1000) : backoff;
  if (Date.now() + wanted >= by) return false;
  await new Promise((done) => setTimeout(done, wanted));
  return true;
}

/** The longest a small request is waited for, such as one for a file's details, so that one that hangs leaves time to ask again. */
const SMALL_MS = 15_000;

/** What a request to Drive is. */
export interface Request {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: Uint8Array<ArrayBuffer> | string;
  /** Whether what it sends or brings back can be large, as a lesson is, and so may take all the time there is. */
  large?: boolean;
}

/**
 * Access to Google with the sign-in kept in a file. An access token is got
 * with it when one is needed and kept until shortly before it runs out. The
 * file is read again each time one is got, so that the server, once signed
 * in again, is signed in with no need to start it again.
 */
export class GoogleAccess {
  private readonly file: string;
  private readonly endpoints: Endpoints;
  /** How long to wait, at most, before a request is first made again, in milliseconds. */
  readonly firstWait: number;
  private token: { value: string; until: number } | null = null;
  private getting: Promise<string> | null = null;

  /**
   * @param file where the sign-in is kept
   * @param firstWait how long to wait, at most, before a request is first made again, in milliseconds: tests wait less
   */
  constructor(file: string, endpoints: Endpoints, firstWait = 500) {
    this.file = file;
    this.endpoints = endpoints;
    this.firstWait = firstWait;
  }

  /** A token that will last a minute at least, got by `by` or not at all. */
  accessToken(by: number): Promise<string> {
    if (this.token && this.token.until - Date.now() > 60_000) return Promise.resolve(this.token.value);
    // One is got for every request that wants one at once.
    this.getting ??= this.refreshed(by).finally(() => {
      this.getting = null;
    });
    return this.getting;
  }

  /** Forgets a token Google has turned down, so that the next is got anew. */
  forget(value: string): void {
    if (this.token?.value === value) this.token = null;
  }

  private async refreshed(by: number): Promise<string> {
    const signIn = await readSignIn(this.file);
    const tried: string[] = [];
    for (let tries = 0; tries < TRIES; tries += 1) {
      if (tries > 0 && !(await waitToTryAgain(tries, this.firstWait, by))) break;
      let response: Response;
      try {
        response = await fetchBy(
          this.endpoints.token,
          {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ client_id: signIn.clientId, client_secret: signIn.clientSecret, refresh_token: signIn.refreshToken, grant_type: 'refresh_token' }).toString(),
          },
          Math.min(by, Date.now() + SMALL_MS),
        );
      } catch (error) {
        tried.push(answerless(error));
        continue;
      }
      if (response.ok) {
        const got = (await response.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown; scope?: unknown } | null;
        if (typeof got?.access_token !== 'string') throw new Error('Google gave no access token for the sign-in.');
        if (typeof got.scope === 'string' && !got.scope.split(' ').includes(SCOPE)) {
          throw new SignedOut(`The server's sign-in to Google does not let it reach the lessons in Drive. ${signingIn(this.file, false)}, and leave Drive ticked when Google asks.`, `the sign-in's scope is ${got.scope}`);
        }
        const seconds = typeof got.expires_in === 'number' && got.expires_in > 0 ? got.expires_in : 3600;
        this.token = { value: got.access_token, until: Date.now() + seconds * 1000 };
        return got.access_token;
      }
      const elsewhere = sentOnTo(response, this.endpoints.token);
      if (elsewhere !== null) {
        await response.body?.cancel();
        throw new Unavailable(
          'Google answered the server, as it went to get a token for its sign-in, in a way the server does not expect, so it could not reach the lessons. Ask again in a while.',
          `getting an access token: ${response.status}, sent on to ${elsewhere}`,
        );
      }
      const { reason } = await reasonIn(response);
      tried.push(`${response.status} ${reason}`);
      if (isPassing(response.status, reason)) continue;
      if (reason === 'admin_policy_enforced') {
        throw new SignedOut(`${ADMIN_STOPPED} So the server cannot reach the lessons. Once it is allowed, ask again; if the sign-in is still turned down then, ${within(signingIn(this.file, false))}`, `Google turned the sign-in down: ${response.status} ${reason}`);
      }
      // Turned down: run out, taken back, the client deleted or its secret changed, or the app blocked by the school.
      throw new SignedOut(
        `The server's sign-in to Google Drive was turned down: it has run out, or was taken back, or the school's Google admin has stopped the app. So it cannot reach the lessons. ${signingIn(this.file, false)}`,
        `Google turned the sign-in down: ${response.status} ${reason}`,
      );
    }
    throw new Unavailable('Google could not be reached to sign the server in to Drive, or was too busy to answer. Ask again in a while.', `getting an access token: ${tried.join('; ')}`);
  }

  /**
   * Makes a request once, with a token, and gives back Google's answer
   * whatever it is. A token turned down is got anew and the request made
   * again, once; turned down again, it throws `SignedOut`. Throws `NoAnswer` if there was none.
   */
  async once(request: Request, by: number): Promise<Response> {
    for (let tries = 0; ; tries += 1) {
      const token = await this.accessToken(by);
      const response = await fetchBy(
        request.url,
        { method: request.method ?? 'GET', headers: { ...request.headers, authorization: `Bearer ${token}` }, ...(request.body === undefined ? {} : { body: request.body }) },
        request.large ? by : Math.min(by, Date.now() + SMALL_MS),
      );
      if (response.status !== 401) return response;
      // Turned down again with a token Google has just given: the sign-in no longer reaches Drive.
      if (tries > 0) {
        await response.body?.cancel();
        throw new SignedOut(`Google Drive turned down the server's sign-in, though Google had just given it anew. So it cannot reach the lessons. ${signingIn(this.file, false)}`, 'Drive answered 401 to a token got anew');
      }
      await response.body?.cancel();
      this.forget(token);
    }
  }

  /**
   * Makes a request, again after a while if Google is busy, failing of
   * itself or out of reach, until `by`, and gives back the answer it then
   * has, whatever it is. Only a request that is the same however many times
   * it is made is to be made so.
   *
   * @param what what the request is for, in words that finish "so the server could not ...", such as "list the lessons"
   */
  async ask(what: string, request: Request, by: number): Promise<Response> {
    const tried: string[] = [];
    /** How long Google asked to be left before the next request, if it said. */
    let asked: string | null = null;
    for (let tries = 0; tries < TRIES; tries += 1) {
      if (tries > 0 && !(await waitToTryAgain(tries, this.firstWait, by, asked))) break;
      asked = null;
      let response: Response;
      try {
        response = await this.once(request, by);
      } catch (error) {
        if (!(error instanceof NoAnswer)) throw error;
        tried.push(error.message);
        continue;
      }
      if (!isPassing(response.status, '') && response.status !== 403) return response;
      // A 403 is only passing for some reasons, which its body says: it is read here, and the answer given back is made again from it.
      const body = new Uint8Array(await response.arrayBuffer().catch(() => new ArrayBuffer(0)));
      const { reason } = await reasonIn(new Response(body));
      if (!isPassing(response.status, reason)) return new Response(body, { status: response.status, headers: response.headers });
      tried.push(`${response.status} ${reason}`);
      asked = response.headers.get('retry-after');
    }
    throw new Unavailable(`Google Drive could not be reached, or was too busy to answer, so the server could not ${what}. Ask again in a while.`, `${what}: ${tried.join('; ')}`);
  }
}
