import { generateKeyPairSync, sign } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { AccessCheck } from '../../../mcp/access.ts';

/**
 * The check of the token Cloudflare Access puts on each request it lets
 * through, `Cf-Access-Jwt-Assertion`, against the team's keys: keys made
 * here, served by a fetch of the test's own in place of Cloudflare's.
 */

const TEAM = 'school';
const AUDIENCE = 'a'.repeat(64);
const CERTS = `https://${TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`;

const keyPair = (): { privateKey: KeyObject; publicKey: KeyObject } => generateKeyPairSync('rsa', { modulusLength: 2048 });
const base64url = (value: string | Buffer): string => Buffer.from(value).toString('base64url');

/** A token as Access makes one, signed with the key given, with the claims changed as asked. */
function tokenOf(key: KeyObject, kid: string, claims: Record<string, unknown> = {}, header: Record<string, unknown> = {}): string {
  const seconds = Math.floor(now / 1000);
  const head = base64url(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT', ...header }));
  const body = base64url(JSON.stringify({ aud: [AUDIENCE], iss: `https://${TEAM}.cloudflareaccess.com`, iat: seconds, nbf: seconds, exp: seconds + 3600, type: 'app', ...claims }));
  return `${head}.${body}.${base64url(sign('sha256', Buffer.from(`${head}.${body}`), key))}`;
}

/** What Cloudflare serves at the certs address: the keys as JWKs, and certificates beside them, which are not read. */
const certsOf = (keys: Record<string, KeyObject>): string =>
  JSON.stringify({ keys: Object.entries(keys).map(([kid, key]) => ({ kid, alg: 'RS256', use: 'sig', ...key.export({ format: 'jwk' }) })), public_cert: { kid: 'x', cert: '...' }, public_certs: [] });

let served: Record<string, KeyObject>;
let fetched: string[];
let answer: () => Response | Promise<Response>;
const fakeFetch = (async (address: string | URL | Request) => {
  fetched.push(String(address));
  return answer();
}) as typeof fetch;
let now: number;
const check = (): AccessCheck => new AccessCheck({ team: TEAM, audience: AUDIENCE, fetch: fakeFetch, now: () => now });

const first = keyPair();
const second = keyPair();
beforeEach(() => {
  served = { one: first.publicKey };
  fetched = [];
  answer = () => new Response(certsOf(served), { headers: { 'content-type': 'application/json' } });
  now = Date.now();
});

describe('the Access token', () => {
  it('is taken when Access signed it for this application, and the keys are fetched once', async () => {
    const access = check();
    expect(await access.refusal(tokenOf(first.privateKey, 'one'))).toBeNull();
    expect(await access.refusal(tokenOf(first.privateKey, 'one', { aud: AUDIENCE }))).toBeNull();
    expect(fetched).toEqual([CERTS]);
  });

  it('is refused when there is none, or it is not a token', async () => {
    const access = check();
    expect(await access.refusal(undefined)).toBe('it carries no Access token');
    expect(await access.refusal('')).toBe('it carries no Access token');
    expect(await access.refusal('not.a-token')).toBe('its Access token is not a token');
    expect(await access.refusal('a.b.c.d')).toBe('its Access token is not a token');
    expect(await access.refusal(`${base64url('{')}.${base64url('{}')}.${base64url('x')}`)).toBe('its Access token is not a token');
    expect(await access.refusal('x'.repeat(20_000))).toBe('its Access token is not a token');
  });

  it('is refused when signed some other way than with the team’s keys', async () => {
    const access = check();
    // A token that says it needs no signature, or one made with a secret any could guess, is never taken.
    const unsigned = tokenOf(first.privateKey, 'one', {}, { alg: 'none' }).split('.').slice(0, 2).join('.') + '.';
    expect(await access.refusal(unsigned)).toBe('its Access token is signed with none, not RS256');
    expect(await access.refusal(tokenOf(first.privateKey, 'one', {}, { alg: 'HS256' }))).toBe('its Access token is signed with HS256, not RS256');
    expect(await access.refusal(tokenOf(second.privateKey, 'one'))).toBe('its Access token is not signed by the key it names');
    expect(await access.refusal(tokenOf(first.privateKey, 'one', {}, { kid: undefined }))).toBe('its Access token names no key');
    // Changed after it was signed.
    const [head, , signature] = tokenOf(first.privateKey, 'one').split('.');
    const other = base64url(JSON.stringify({ aud: [AUDIENCE], iss: `https://${TEAM}.cloudflareaccess.com`, exp: Math.floor(now / 1000) + 7200 }));
    expect(await access.refusal(`${head}.${other}.${signature}`)).toBe('its Access token is not signed by the key it names');
  });

  it('is refused when it is for another team or application, or out of its time', async () => {
    const access = check();
    const seconds = Math.floor(now / 1000);
    expect(await access.refusal(tokenOf(first.privateKey, 'one', { iss: 'https://another.cloudflareaccess.com' }))).toBe('its Access token is from https://another.cloudflareaccess.com, not this team');
    expect(await access.refusal(tokenOf(first.privateKey, 'one', { aud: ['b'.repeat(64)] }))).toBe('its Access token is for another application');
    expect(await access.refusal(tokenOf(first.privateKey, 'one', { aud: undefined }))).toBe('its Access token is for another application');
    expect(await access.refusal(tokenOf(first.privateKey, 'one', { exp: seconds - 60 }))).toBe('its Access token has run out');
    expect(await access.refusal(tokenOf(first.privateKey, 'one', { exp: undefined }))).toBe('its Access token has run out');
    expect(await access.refusal(tokenOf(first.privateKey, 'one', { nbf: seconds + 120 }))).toBe('its Access token is not valid yet');
    // A clock a few seconds out is allowed for.
    expect(await access.refusal(tokenOf(first.privateKey, 'one', { exp: seconds - 5, nbf: seconds + 5 }))).toBeNull();
  });

  it('takes a key the team has turned to since, fetching the keys again, but not more than so often', async () => {
    const access = check();
    expect(await access.refusal(tokenOf(first.privateKey, 'one'))).toBeNull();
    served = { one: first.publicKey, two: second.publicKey };
    // Fetched again only after a while, as a token naming keys there are not could otherwise have them fetched for every request.
    expect(await access.refusal(tokenOf(second.privateKey, 'two'))).toBe('its Access token is signed by a key the team does not have');
    expect(fetched.length).toBe(1);
    now += 31_000;
    expect(await access.refusal(tokenOf(second.privateKey, 'two'))).toBeNull();
    expect(await access.refusal(tokenOf(second.privateKey, 'three'))).toBe('its Access token is signed by a key the team does not have');
    expect(fetched.length).toBe(2);
  });

  it('fetches the keys once for requests that come at once', async () => {
    const access = check();
    const tokens = Array.from({ length: 5 }, () => tokenOf(first.privateKey, 'one'));
    expect(await Promise.all(tokens.map((token) => access.refusal(token)))).toEqual([null, null, null, null, null]);
    expect(fetched.length).toBe(1);
  });

  it('fetches the keys again after an hour, and stops taking keys it has not been able to fetch again for a day', async () => {
    const access = check();
    expect(await access.refusal(tokenOf(first.privateKey, 'one'))).toBeNull();
    // A key the team has stopped using is let go once the keys are fetched again.
    served = { two: second.publicKey };
    now += 61 * 60_000;
    expect(await access.refusal(tokenOf(first.privateKey, 'one'))).toBe('its Access token is signed by a key the team does not have');
    expect(fetched.length).toBe(2);

    // Cloudflare out of reach, the keys there were go on being used, for a day.
    answer = () => new Response('', { status: 503 });
    now += 61 * 60_000;
    expect(await access.refusal(tokenOf(second.privateKey, 'two'))).toBeNull();
    now += 23 * 60 * 60_000;
    expect(await access.refusal(tokenOf(second.privateKey, 'two'))).toBe("its Access token could not be checked: the team's keys could not be fetched (Cloudflare answered 503)");
  });

  it('is refused when the keys cannot be fetched, or are not keys, and says why', async () => {
    answer = () => new Response('<html>', { status: 200 });
    expect(await check().refusal(tokenOf(first.privateKey, 'one'))).toBe("its Access token could not be checked: the team's keys could not be fetched (what came is not a list of keys)");
    answer = () => new Response(JSON.stringify({ keys: [{ kid: 'one', kty: 'RSA' }] }));
    expect(await check().refusal(tokenOf(first.privateKey, 'one'))).toBe("its Access token could not be checked: the team's keys could not be fetched (what came is not a list of keys)");
    answer = () => new Response('x'.repeat(100_000));
    expect(await check().refusal(tokenOf(first.privateKey, 'one'))).toBe("its Access token could not be checked: the team's keys could not be fetched (what came is larger than 65536 bytes)");
    answer = () => Promise.reject(new TypeError('fetch failed'));
    expect(await check().refusal(tokenOf(first.privateKey, 'one'))).toBe("its Access token could not be checked: the team's keys could not be fetched (fetch failed)");
  });

  it('is checked against the team and application given, which must look like them', () => {
    expect(() => new AccessCheck({ team: 'school.cloudflareaccess.com', audience: AUDIENCE })).toThrow('--access-team must be the team name alone, the part before .cloudflareaccess.com');
    expect(() => new AccessCheck({ team: TEAM, audience: 'not hex' })).toThrow("--access-audience must be the application's audience tag, 64 hex digits");
  });
});
