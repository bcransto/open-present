import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chmodSync, lstatSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UsageError } from '../../../cli/engine.ts';
import { GoogleAccess, SignedOut, readSignIn, writeSignIn } from '../../../mcp/google.ts';
import { Unavailable } from '../../../mcp/store.ts';
import { FakeGoogle } from '../../helpers/fake-google.ts';
import { refusal } from './store-contract.ts';

/**
 * The sign-in the MCP server keeps on this Mac, and the access tokens it
 * gets with it, against a Google of the tests' own.
 */

let place: string;
let google: FakeGoogle;
let file: string;
beforeEach(async () => {
  place = mkdtempSync(join(tmpdir(), 'op-google-'));
  google = await FakeGoogle.start();
  file = join(place, 'Kept', 'sign-in.json');
});
afterEach(async () => {
  await google.close();
  rmSync(place, { recursive: true, force: true });
});

const signIn = (refreshToken = google.signedIn()) => ({ clientId: google.clientId, clientSecret: google.clientSecret, refreshToken });
const soon = (seconds = 10): number => Date.now() + seconds * 1000;
const asking = (access: GoogleAccess) => access.ask('list the lessons', { url: `${google.endpoints.drive}/drive/v3/files?q=${encodeURIComponent("'x' in parents and trashed = false")}` }, soon());

/** Every word the server could say of what went wrong, so that a test can look for what must never be in it. */
const saidOf = (error: unknown): string => `${(error as Error).message} ${(error as Unavailable).detail ?? ''} ${(error as Error).stack ?? ''}`;

describe('the sign-in kept on this Mac', () => {
  it('is kept in a file only its owner can read, in a folder only its owner can open, and read back', async () => {
    await writeSignIn(file, signIn('refresh-kept'));
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(statSync(join(place, 'Kept')).mode & 0o777).toBe(0o700);
    expect(await readSignIn(file)).toEqual(signIn('refresh-kept'));
    // Kept again, it takes the place of the one before, and leaves nothing beside it.
    await writeSignIn(file, signIn('refresh-again'));
    expect((await readSignIn(file)).refreshToken).toBe('refresh-again');
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it('is not used if anyone else could read it, nor through a link, nor if it is not one the server made', async () => {
    await writeSignIn(file, signIn());
    chmodSync(file, 0o644);
    const open = (await refusal(readSignIn(file))) as Error;
    expect(open).toBeInstanceOf(UsageError);
    expect(open.message).toContain('could be read or changed by someone other than you');
    // What it says to do works: signing in again without a client file reads the same file, and would be refused again.
    expect(open.message).toContain(`chmod 600 "${file}"`);
    expect(open.message).toContain('--client <the client file from Google>');
    chmodSync(file, 0o600);

    const linked = join(place, 'linked.json');
    symlinkSync(file, linked);
    expect(lstatSync(linked).isSymbolicLink()).toBe(true);
    const link = (await refusal(readSignIn(linked))) as Error;
    expect(link).toBeInstanceOf(UsageError);
    expect(link.message).toContain(`The sign-in at ${linked} is a link to another file`);
    expect(link.message).toContain('--client <the client file from Google>');

    const other = join(place, 'other.json');
    writeFileSync(other, '{"installed":{}}', { mode: 0o600 });
    expect(((await refusal(readSignIn(other))) as Error).message).toContain('is not a sign-in the server made');
    writeFileSync(other, 'not json', { mode: 0o600 });
    expect(((await refusal(readSignIn(other))) as Error).message).toContain('is not a sign-in the server made');
  });

  it('when there is none, says how to sign in', async () => {
    const refused = await refusal(new GoogleAccess(file, google.endpoints, 20).accessToken(soon()));
    expect(refused).toBeInstanceOf(SignedOut);
    expect((refused as Error).message).toContain(`npm run mcp -- sign-in --client <the client file from Google> --sign-in "${file}"`);
  });
});

describe('access to Google with the sign-in', () => {
  it('gets an access token when one is needed, and keeps it while it lasts', async () => {
    await writeSignIn(file, signIn());
    const access = new GoogleAccess(file, google.endpoints, 20);
    expect((await asking(access)).status).toBe(200);
    expect((await asking(access)).status).toBe(200);
    expect(google.count('token')).toBe(1);
  });

  it('gets a new token before the one it has runs out, rather than once it has', async () => {
    google.accessSeconds = 50;
    await writeSignIn(file, signIn());
    const access = new GoogleAccess(file, google.endpoints, 20);
    await asking(access);
    await asking(access);
    // Each would last less than a minute more, so each request has a new one.
    expect(google.count('token')).toBe(2);
  });

  it('gets a new token when Drive turns one down, and asks again with it', async () => {
    await writeSignIn(file, signIn());
    const access = new GoogleAccess(file, google.endpoints, 20);
    await asking(access);
    google.expireAccessTokens();
    expect((await asking(access)).status).toBe(200);
    expect(google.count('token')).toBe(2);
    expect(google.count('list')).toBe(3);
  });

  it('says in plain words that it must be signed in again when the sign-in is taken back, and is signed in once it has been, without starting again', async () => {
    const kept = signIn();
    await writeSignIn(file, kept);
    const access = new GoogleAccess(file, google.endpoints, 20);
    await asking(access);
    google.refreshTokens.delete(kept.refreshToken);
    google.expireAccessTokens();
    const refused = await refusal(asking(access));
    expect(refused).toBeInstanceOf(SignedOut);
    expect((refused as Error).message).toContain('sign-in to Google Drive was turned down');
    expect((refused as Error).message).toContain('npm run mcp -- sign-in');
    // The client is kept with the sign-in: its file is not asked for again. And the sign-in is to go where this server reads it.
    expect((refused as Error).message).toContain(`with: npm run mcp -- sign-in --sign-in "${file}"`);
    expect((refused as Error).message).not.toContain('--client');
    expect((refused as Unavailable).detail).toContain('invalid_grant');
    expect(saidOf(refused)).not.toContain(kept.refreshToken);
    expect(saidOf(refused)).not.toContain(google.clientSecret);

    await writeSignIn(file, signIn());
    expect((await asking(access)).status).toBe(200);
  });

  it('says in plain words when the school\u2019s admin has stopped the client, and who can allow it', async () => {
    await writeSignIn(file, signIn());
    const access = new GoogleAccess(file, google.endpoints, 20);
    google.misbehave('token', { status: 400, reason: 'admin_policy_enforced' });
    const refused = (await refusal(access.accessToken(soon()))) as SignedOut;
    expect(refused).toBeInstanceOf(SignedOut);
    expect(refused.message).toContain("The school's Google Workspace admin has not let this client of the OpenPresent app have the access to Google Drive it asks for (admin_policy_enforced). It is the admin who can allow it");
    // Once allowed, it goes on with the sign-in it has.
    expect(await access.accessToken(soon())).toMatch(/^SECRET-access-/);
  });

  it('asks again after a while when Drive is busy or fails of itself, and gives up in time, in plain words', async () => {
    await writeSignIn(file, signIn());
    const access = new GoogleAccess(file, google.endpoints, 20);
    google.misbehave('list', { status: 403, reason: 'userRateLimitExceeded' }, { status: 429, reason: 'rateLimitExceeded' }, { status: 503 });
    expect((await asking(access)).status).toBe(200);
    expect(google.count('list')).toBe(4);

    google.misbehave('list', ...Array.from({ length: 10 }, () => ({ status: 500 })));
    const refused = await refusal(asking(access));
    expect(refused).toBeInstanceOf(Unavailable);
    expect((refused as Error).message).toBe('Google Drive could not be reached, or was too busy to answer, so the server could not list the lessons. Ask again in a while.');
    expect((refused as Unavailable).detail).toContain('500 backendError');
  });

  it('gives back a refusal Drive means, such as a file it has none of, at once', async () => {
    await writeSignIn(file, signIn());
    const access = new GoogleAccess(file, google.endpoints, 20);
    google.misbehave('list', { status: 403, reason: 'insufficientFilePermissions' });
    const answer = await asking(access);
    expect(answer.status).toBe(403);
    expect(await answer.json()).toMatchObject({ error: { errors: [{ reason: 'insufficientFilePermissions' }] } });
    expect(google.count('list')).toBe(1);
  });

  it('gives up on Google out of reach, or not answering, by the time it was given', async () => {
    await writeSignIn(file, signIn());
    const nowhere = new GoogleAccess(file, { ...google.endpoints, token: 'http://127.0.0.1:9/token' }, 20);
    const unreached = await refusal(nowhere.accessToken(soon(3)));
    expect(unreached).toBeInstanceOf(Unavailable);
    expect((unreached as Error).message).toContain('Google could not be reached to sign the server in to Drive');

    const access = new GoogleAccess(file, google.endpoints, 20);
    await asking(access);
    google.misbehave('list', { hang: true }, { hang: true }, { hang: true });
    const started = Date.now();
    const hung = await refusal(access.ask('list the lessons', { url: `${google.endpoints.drive}/drive/v3/files?q=${encodeURIComponent("'x' in parents and trashed = false")}` }, soon(2)));
    expect(hung).toBeInstanceOf(Unavailable);
    expect(Date.now() - started).toBeLessThan(4000);
  });


  it('says Google answered in a way it does not expect, and not that the sign-in was turned down, when asking for a token is sent on to another address', async () => {
    await writeSignIn(file, signIn());
    const access = new GoogleAccess(file, google.endpoints, 20);
    google.misbehave('token', { redirect: 'https://elsewhere.example.test/some/path?ask=x' });
    const refused = (await refusal(access.accessToken(soon()))) as Unavailable;
    expect(refused).toBeInstanceOf(Unavailable);
    expect(refused).not.toBeInstanceOf(SignedOut);
    expect(refused.message).toContain('in a way the server does not expect');
    expect(refused.detail).toContain('elsewhere.example.test');
    expect(refused.detail).not.toContain('some/path');
  });

  it('follows no answer that sends a request on to another address, so that its token goes nowhere else', async () => {
    const reached: Array<string | undefined> = [];
    const elsewhere = createServer((request, response) => {
      reached.push(request.headers.authorization);
      response.end('{}');
    });
    await new Promise<void>((done) => elsewhere.listen(0, '127.0.0.1', done));
    try {
      await writeSignIn(file, signIn());
      const access = new GoogleAccess(file, google.endpoints, 20);
      google.misbehave('list', { redirect: `http://127.0.0.1:${(elsewhere.address() as AddressInfo).port}/drive/v3/files` });
      expect((await asking(access)).status).toBe(302);
      expect(reached).toEqual([]);
    } finally {
      await new Promise((done) => elsewhere.close(done));
    }
  });
});
