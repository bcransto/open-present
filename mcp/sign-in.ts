/**
 * Signing the MCP server in to Google Drive, once, on the Mac it runs on:
 *
 *   npm run mcp -- sign-in --client ~/Downloads/client_secret_....json
 *
 * and, to sign in again, as when a sign-in has run out, with the client
 * kept with the sign-in:
 *
 *   npm run mcp -- sign-in
 *
 * It is Google's way for a program on a computer (an installed app): the
 * system's browser is opened at Google's page, where the person signs in
 * and agrees to what the server asks, which is only the files the
 * OpenPresent app made or was given. Google then sends the browser back to
 * a listener of this program's own, on 127.0.0.1 at a port it picks, with a
 * code. The code is worth nothing to anyone else: turning it into a sign-in
 * takes a secret this program made for this sign-in (PKCE), and the answer
 * is taken only if it carries what this program sent with the asking (its
 * state), so that no other page can sign the server in as someone else.
 *
 * The sign-in, with the client it was made for, is kept in a file only its
 * owner can read. Nothing of it is printed.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { UsageError } from '../cli/engine.ts';
import { ADMIN_STOPPED, SCOPE, SignedOut, fetchBy, readSignIn, reasonIn, sentOnTo, writeSignIn } from './google.ts';
import type { Endpoints } from './google.ts';

export interface SignInOptions {
  /**
   * The client file Google gave for the server's client, of the kind Desktop
   * app. Left out, the client is the one kept with the sign-in there is: so
   * the file is needed only the first time, and can be deleted after.
   */
  clientFile?: string | undefined;
  /** Where the sign-in is to be kept. */
  signInFile: string;
  endpoints: Endpoints;
  /** Opens the system's browser at an address. */
  openBrowser: (address: string) => void;
  /** Tells whoever is signing in what is happening. */
  say: (line: string) => void;
  /** How long to wait for the person to sign in, in seconds. */
  waitSeconds: number;
}

/** The client the server signs in as, from the file Google gives for it. */
export async function readClient(path: string): Promise<{ clientId: string; clientSecret: string }> {
  const about = await stat(path).catch(() => {
    throw new UsageError(`There is no client file at ${path}.`);
  });
  // A client file is a few hundred bytes: anything much larger is not one, and is not read whole.
  if (!about.isFile() || about.size > 64 * 1024) throw new UsageError(`${path} is not a client file from Google.`);
  let given: { installed?: { client_id?: unknown; client_secret?: unknown }; web?: unknown };
  try {
    given = JSON.parse(await readFile(path, 'utf8')) as typeof given;
  } catch {
    throw new UsageError(`${path} is not a client file from Google: it is not JSON.`);
  }
  if (given.web !== undefined) {
    throw new UsageError(`${path} is for a client of the kind Web application. The server signs in as a client of the kind Desktop app: make one in the Google Cloud project, and give its file.`);
  }
  const clientId = given.installed?.client_id;
  const clientSecret = given.installed?.client_secret;
  if (typeof clientId !== 'string' || !clientId.endsWith('.apps.googleusercontent.com') || typeof clientSecret !== 'string' || clientSecret === '') {
    throw new UsageError(`${path} is not a client file from Google for a client of the kind Desktop app.`);
  }
  return { clientId, clientSecret };
}

/** The client kept with the sign-in there is, for signing in again without its file. */
async function keptClient(signInFile: string): Promise<{ clientId: string; clientSecret: string }> {
  try {
    return await readSignIn(signInFile);
  } catch (error) {
    if (error instanceof SignedOut) {
      throw new UsageError(`The first time the server is signed in, say which client file from Google to sign in with, with --client. There is no sign-in at ${signInFile} to take the client from.`);
    }
    throw error;
  }
}

/** Opens the system's browser at an address, without a shell: what opens it is never given anything to run. */
export function openInBrowser(address: string): void {
  const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
  const opening = spawn(opener, [address], { stdio: 'ignore', detached: true });
  // Should it not open, the address is printed for the person to open.
  opening.on('error', () => undefined);
  opening.unref();
}

const page = (words: string): string => `<!doctype html><meta charset="utf-8"><title>OpenPresent MCP server</title><p style="font: 18px system-ui; margin: 3em">${words}</p>`;

/** Signs the server in, and keeps the sign-in. It refuses in plain words what stops it. */
export async function signIn(options: SignInOptions): Promise<void> {
  const client = options.clientFile !== undefined ? await readClient(options.clientFile) : await keptClient(options.signInFile);
  // The secret for this sign-in (PKCE) and what the answer must carry back (its state): each new, and random.
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const state = randomBytes(24).toString('base64url');

  let redirectUri = '';
  /** Whether the answer to this sign-in has come: one loaded again, with the same code, would be turned down by Google, and is not taken. */
  let answered = false;
  const signedIn = new Promise<void>((done, failed) => {
    const listener = createServer((request, response) => {
      const answer = new URL(request.url ?? '/', 'http://127.0.0.1');
      const reply = (status: number, words: string): void => {
        response.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(page(words));
      };
      if (request.method !== 'GET' || answer.pathname !== '/') return reply(404, 'There is nothing here.');
      // Only the answer to this sign-in's own asking is taken: any other is turned away, and the wait goes on.
      if (answer.searchParams.get('state') !== state) return reply(400, 'This is not the answer to the sign-in the server is waiting for.');
      const error = answer.searchParams.get('error');
      const code = answer.searchParams.get('code');
      if (error === null && code === null) return reply(400, 'This is not the answer to the sign-in the server is waiting for.');
      if (answered) return reply(400, 'The sign-in has been answered already: the Terminal says how it went. This tab can be closed.');
      answered = true;
      const finish = (outcome: Error | null): void => {
        clearTimeout(waiting);
        listener.close();
        listener.closeAllConnections();
        if (outcome) failed(outcome);
        else done();
      };
      if (error !== null) {
        reply(200, 'The sign-in was not given. This tab can be closed.');
        return finish(new UsageError(refusedWith(error)));
      }
      kept(client, code!, verifier, redirectUri, options).then(
        () => {
          reply(200, 'The OpenPresent MCP server is signed in to Google Drive. This tab can be closed.');
          finish(null);
        },
        (failure: unknown) => {
          reply(200, 'The sign-in was not kept: the Terminal says why. This tab can be closed.');
          finish(failure instanceof Error ? failure : new Error(String(failure)));
        },
      );
    });
    const waiting = setTimeout(() => {
      listener.close();
      listener.closeAllConnections();
      failed(new UsageError(`No answer came from Google within ${options.waitSeconds} seconds, so nothing was kept. Sign in again.`));
    }, options.waitSeconds * 1000);
    listener.on('error', (error) => {
      clearTimeout(waiting);
      failed(error);
    });
    // On 127.0.0.1 alone, at a port the system picks, as Google asks of a program on a computer.
    listener.listen(0, '127.0.0.1', () => {
      redirectUri = `http://127.0.0.1:${(listener.address() as AddressInfo).port}`;
      const asking = new URL(options.endpoints.signIn);
      asking.search = new URLSearchParams({
        client_id: client.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: SCOPE,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        state,
        // A standing permission, given again even if one was given before, so that a sign-in comes back with it.
        access_type: 'offline',
        prompt: 'consent',
      }).toString();
      options.say('Opening Google in the browser to sign the server in to Google Drive. If it does not open, open this address:');
      options.say(asking.toString());
      options.openBrowser(asking.toString());
    });
  });
  await signedIn;
  options.say(`Signed in. The sign-in is kept in ${options.signInFile}, which only you can read, with the client it was made for: to sign in again, the client file is not needed.`);
}

/** What is said of a sign-in Google or the person turned down, by Google's word for why. */
function refusedWith(error: string): string {
  if (error === 'access_denied') return 'The sign-in was turned down in the browser, so nothing was kept.';
  if (error === 'admin_policy_enforced') return `${ADMIN_STOPPED} So nothing was kept: once it is allowed, sign in again.`;
  return `Google did not sign the server in (${error.replace(/[^\w.-]/g, '')}), so nothing was kept.`;
}

/** Turns the code into a sign-in, and keeps it, if it lets the server reach Drive. */
async function kept(client: { clientId: string; clientSecret: string }, code: string, verifier: string, redirectUri: string, options: SignInOptions): Promise<void> {
  const response = await fetchBy(
    options.endpoints.token,
    {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: client.clientId, client_secret: client.clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier }).toString(),
    },
    Date.now() + 30_000,
  ).catch(() => {
    throw new UsageError('Google could not be reached to finish the sign-in, so nothing was kept. Sign in again.');
  });
  const elsewhere = sentOnTo(response, options.endpoints.token);
  if (elsewhere !== null) {
    await response.body?.cancel();
    throw new UsageError(`Google answered the sign-in in a way the server does not expect, sending it on to ${elsewhere}, so nothing was kept. Sign in again in a while.`);
  }
  if (!response.ok) {
    const { reason } = await reasonIn(response);
    if (reason === 'admin_policy_enforced') throw new UsageError(refusedWith(reason));
    throw new UsageError(`Google would not finish the sign-in (${response.status} ${reason.replace(/[^\w.-]/g, '')}), so nothing was kept. Sign in again.`);
  }
  const got = (await response.json().catch(() => null)) as { refresh_token?: unknown; scope?: unknown } | null;
  if (typeof got?.scope === 'string' && !got.scope.split(' ').includes(SCOPE)) {
    throw new UsageError('The sign-in does not let the server reach Google Drive, so it was not kept. Sign in again, and leave Drive ticked when Google asks.');
  }
  if (typeof got?.refresh_token !== 'string') throw new UsageError('Google gave no standing permission with the sign-in, so nothing was kept. Sign in again.');
  await writeSignIn(options.signInFile, { clientId: client.clientId, clientSecret: client.clientSecret, refreshToken: got.refresh_token });
}
