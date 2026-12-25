import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UsageError } from '../../../cli/engine.ts';
import { GoogleAccess, readSignIn } from '../../../mcp/google.ts';
import { signIn } from '../../../mcp/sign-in.ts';
import type { SignInOptions } from '../../../mcp/sign-in.ts';
import { FakeGoogle } from '../../helpers/fake-google.ts';
import { refusal } from './store-contract.ts';

/**
 * Signing the server in, with a Google of the tests' own playing the
 * consent page, and the test playing the browser that comes back.
 */

let place: string;
let google: FakeGoogle;
let clientFile: string;
let signInFile: string;
let said: string[];
/** What every sign-in was refused with. */
let thrown: string[];
beforeEach(async () => {
  place = mkdtempSync(join(tmpdir(), 'op-sign-in-'));
  google = await FakeGoogle.start();
  clientFile = join(place, 'client_secret.json');
  signInFile = join(place, 'Kept', 'sign-in.json');
  said = [];
  thrown = [];
  writeFileSync(clientFile, JSON.stringify({ installed: { client_id: google.clientId, project_id: 'openpresent', client_secret: google.clientSecret, redirect_uris: ['http://localhost'] } }));
});
afterEach(async () => {
  // Whatever happened, nothing printed, shown in the browser or refused with held a secret.
  expect(google.secretsIn([...said, ...answers.map((answer) => answer.page), ...thrown].join('\n'))).toEqual([]);
  await google.close();
  rmSync(place, { recursive: true, force: true });
});

/** The answers the browser came back with, and what the listener said to each. */
let answers: Array<{ status: number; page: string }> = [];
beforeEach(() => {
  answers = [];
});

/** Signs in, with a browser that does what it is given with the address the program opens; and waits for the browser too. */
async function signingIn(browse: (address: string) => Promise<void>, options: Partial<SignInOptions> = {}): Promise<void> {
  let browsing: Promise<void> = Promise.resolve();
  try {
    await signIn({
      clientFile,
      signInFile,
      endpoints: google.endpoints,
      openBrowser: (address) => {
        browsing = browse(address);
      },
      say: (line) => said.push(line),
      waitSeconds: 5,
      ...options,
    });
  } catch (error) {
    thrown.push(error instanceof Error ? error.message : String(error));
    throw error;
  } finally {
    await browsing;
  }
}

/** Goes where Google sends the browser back to, as the browser would. */
async function comeBack(address: string): Promise<void> {
  const answer = await fetch(address);
  answers.push({ status: answer.status, page: await answer.text() });
}

describe('signing the server in', () => {
  it('asks Google for the narrow scope alone, with PKCE and a state, and keeps the sign-in where only its owner can read it', async () => {
    await signingIn((address) => comeBack(google.consent(address)));
    const kept = await readSignIn(signInFile);
    expect(google.refreshTokens.has(kept.refreshToken)).toBe(true);
    expect(kept.clientId).toBe(google.clientId);
    expect(statSync(signInFile).mode & 0o777).toBe(0o600);
    expect(answers.at(-1)!.page).toContain('is signed in to Google Drive');
    // And the server can use it.
    expect(await new GoogleAccess(signInFile, google.endpoints).accessToken(Date.now() + 5000)).toMatch(/^SECRET-access-/);
    // Nothing of the sign-in is printed: the address it prints holds no secret.
    expect(said.join('\n')).not.toContain(kept.refreshToken);
    expect(said.join('\n')).not.toContain(google.clientSecret);
    expect(said.join('\n')).toContain(signInFile);
  });

  it('turns away an answer that is not to its own asking, and takes the one that is', async () => {
    await signingIn(async (address) => {
      await comeBack(google.consent(address, { state: 'someone-else' }));
      await comeBack(`${new URL(address).searchParams.get('redirect_uri')}/?code=made-up`);
      await comeBack(google.consent(address));
    });
    expect(answers.map((answer) => answer.status)).toEqual([400, 400, 200]);
    expect(answers[0]!.page).toContain('This is not the answer to the sign-in');
    expect(existsSync(signInFile)).toBe(true);
  });

  it('takes only the first answer to its asking, as when the page Google sent back is loaded again', async () => {
    await signingIn(async (address) => {
      const back = google.consent(address);
      // Loaded twice at once: the second must not undo the first, whichever is turned into a sign-in first.
      await Promise.all([comeBack(back), comeBack(back)]);
    });
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 400]);
    expect(answers.find((answer) => answer.status === 400)!.page).toContain('has been answered already');
    expect(google.refreshTokens.has((await readSignIn(signInFile)).refreshToken)).toBe(true);
  });

  it('keeps nothing when the sign-in is turned down, or does not let the server reach Drive, or never comes', async () => {
    const turnedDown = await refusal(signingIn((address) => comeBack(google.consent(address, { refuse: 'access_denied' }))));
    expect(turnedDown).toBeInstanceOf(UsageError);
    expect((turnedDown as Error).message).toBe('The sign-in was turned down in the browser, so nothing was kept.');

    const blocked = await refusal(signingIn((address) => comeBack(google.consent(address, { refuse: 'admin_policy_enforced' }))));
    expect((blocked as Error).message).toContain("The school's Google Workspace admin has not let this client of the OpenPresent app have the access to Google Drive it asks for (admin_policy_enforced). It is the admin who can allow it");

    google.granted = 'openid';
    const unticked = await refusal(signingIn((address) => comeBack(google.consent(address))));
    expect((unticked as Error).message).toContain('leave Drive checked when Google asks');

    const never = await refusal(signingIn(async () => undefined, { waitSeconds: 1 }));
    expect((never as Error).message).toBe('No answer came from Google within 1 seconds, so nothing was kept. Sign in again.');
    expect(existsSync(signInFile)).toBe(false);
  });

  it('keeps nothing, and says Google answered in a way it does not expect, when turning the code into a sign-in is sent on to another address', async () => {
    google.misbehave('token', { redirect: 'https://elsewhere.example.test/some/path' });
    const refused = (await refusal(signingIn((address) => comeBack(google.consent(address))))) as Error;
    expect(refused).toBeInstanceOf(UsageError);
    expect(refused.message).toBe('Google answered the sign-in in a way the server does not expect, sending it on to elsewhere.example.test, so nothing was kept. Sign in again in a while.');
    expect(existsSync(signInFile)).toBe(false);
  });

  it('keeps nothing when the code is not turned into a sign-in, as when it was not this sign-in’s', async () => {
    const refused = await refusal(
      signingIn(async (address) => {
        const back = new URL(google.consent(address));
        back.searchParams.set('code', 'code-of-another');
        await comeBack(back.toString());
      }),
    );
    expect((refused as Error).message).toBe('Google would not finish the sign-in (400 invalid_grant), so nothing was kept. Sign in again.');
    expect(existsSync(signInFile)).toBe(false);
  });

  it('signs in again with the client kept with the sign-in, so that the client file is needed only the first time', async () => {
    await signingIn((address) => comeBack(google.consent(address)));
    const first = await readSignIn(signInFile);
    rmSync(clientFile);
    await signingIn((address) => comeBack(google.consent(address)), { clientFile: undefined });
    const again = await readSignIn(signInFile);
    expect(again.clientId).toBe(google.clientId);
    expect(again.clientSecret).toBe(google.clientSecret);
    expect(again.refreshToken).not.toBe(first.refreshToken);
    expect(google.refreshTokens.has(again.refreshToken)).toBe(true);
  });

  it('asks for the client file when there is no sign-in to take the client from', async () => {
    const refused = (await refusal(signingIn(async () => undefined, { clientFile: undefined }))) as Error;
    expect(refused).toBeInstanceOf(UsageError);
    expect(refused.message).toContain('The first time the server is signed in, say which client file from Google to sign in with, with --client');
    expect(existsSync(signInFile)).toBe(false);
  });

  it('says in plain words that a sign-in file that is a link is not used, when signing in again without a client file', async () => {
    mkdirSync(join(place, 'Kept'));
    const real = join(place, 'real.json');
    writeFileSync(real, '{}', { mode: 0o600 });
    symlinkSync(real, signInFile);
    const refused = (await refusal(signingIn(async () => {}, { clientFile: undefined }))) as Error;
    expect(refused).toBeInstanceOf(UsageError);
    expect(refused.message).toContain('is a link to another file');
  });

  it('takes only a client file of the kind Desktop app', async () => {
    writeFileSync(clientFile, JSON.stringify({ web: { client_id: google.clientId, client_secret: 'x' } }));
    expect(((await refusal(signingIn(async () => undefined))) as Error).message).toContain('is for a client of the kind Web application');
    writeFileSync(clientFile, 'not json');
    expect(((await refusal(signingIn(async () => undefined))) as Error).message).toContain('is not a client file from Google');
    expect(((await refusal(signingIn(async () => undefined, { clientFile: join(place, 'missing.json') }))) as Error).message).toContain('There is no client file at');
  });
});
