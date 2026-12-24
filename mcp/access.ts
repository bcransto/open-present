/**
 * The check of the token Cloudflare Access puts on each request it lets
 * through to the server, in the `Cf-Access-Jwt-Assertion` header: a JWT
 * signed with one of the team's keys, for the one Access application in
 * front of the server. Cloudflare's sign-in is what keeps the server from
 * being reached from anywhere; this is a second lock behind it, so that a
 * setting changed in Cloudflare, such as the application taken away, does
 * not leave the server open (see the README).
 *
 * As Cloudflare says to, the token is checked against the keys it serves at
 * the team's address, which are fetched, never written in, as they change
 * every six weeks. The token's signature is checked before anything it says
 * is believed; then that it is from the team, for the application, and in
 * its time.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { createPublicKey, verify } from 'node:crypto';
import type { JsonWebKey, KeyObject } from 'node:crypto';
import { UsageError } from '../cli/engine.ts';
import { inALine } from './error-text.ts';
import { quoted } from './quoted.ts';

export interface AccessOptions {
  /** The team's name: the part of its address before `.cloudflareaccess.com`. */
  team: string;
  /** The Access application's audience tag, which its tokens carry in `aud`. */
  audience: string;
  /** Where the keys are fetched from: Node's own, but for a test. */
  fetch?: typeof fetch;
  /** The time now, in milliseconds: the clock's, but for a test. */
  now?: () => number;
}

/** The longest token taken. Cloudflare's are about a kilobyte; Node takes no header past 16 KiB in all. */
const MOST_TOKEN = 8192;
/** The most of the keys' answer read, and the most keys taken from it: Cloudflare serves two or three, in about 2 KiB. */
const MOST_KEYS_BYTES = 64 * 1024;
const MOST_KEYS = 20;
/** How long a fetch of the keys may take. */
const FETCH_MS = 10_000;
/** The keys are fetched again once they are this old, so that a key the team has stopped using is let go. */
const KEEP_MS = 60 * 60_000;
/** Nor more often than this, whatever the tokens name: a token naming a key there is not would otherwise have them fetched for every request. */
const BETWEEN_MS = 30_000;
/** Keys that have not been fetched again for this long, Cloudflare being out of reach, are not used: the team will have turned to others. */
const STALE_MS = 24 * 60 * 60_000;
/** How far out the clocks here and at Cloudflare may be, in seconds. */
const LEEWAY = 30;

class NotKeys extends Error {}

/** A part of a token, from base64url, as JSON, or null if it is none. */
function jsonOf(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export class AccessCheck {
  private readonly issuer: string;
  private readonly certs: string;
  private readonly audience: string;
  private readonly fetch: typeof fetch;
  private readonly now: () => number;

  /** The team's keys by their ids, and when they were fetched. */
  private keys = new Map<string, KeyObject>();
  private fetchedAt = -Infinity;
  /** When the keys were last asked for, and why that failed if it did. */
  private askedAt = -Infinity;
  private failed: string | null = null;
  private fetching: Promise<void> | null = null;

  constructor(options: AccessOptions) {
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(options.team)) throw new UsageError('--access-team must be the team name alone, the part before .cloudflareaccess.com in its address.');
    if (!/^[0-9a-f]{64}$/i.test(options.audience)) throw new UsageError("--access-audience must be the application's audience tag, 64 hex digits, as Cloudflare shows it with the application.");
    // As the token has them: a team's domain is a host name, which has no capitals, and the tag is hex in small letters.
    this.issuer = `https://${options.team.toLowerCase()}.cloudflareaccess.com`;
    this.certs = `${this.issuer}/cdn-cgi/access/certs`;
    this.audience = options.audience.toLowerCase();
    this.fetch = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
  }

  /** Why a request carrying this token is not to be taken, said as the end of a sentence for the log; or null if it is to be. */
  async refusal(token: string | undefined): Promise<string | null> {
    if (!token) return 'it carries no Access token';
    const parts = token.split('.');
    if (token.length > MOST_TOKEN || parts.length !== 3 || !/^[\w-]+$/.test(parts[0]!) || !/^[\w-]+$/.test(parts[1]!) || !/^[\w-]*$/.test(parts[2]!)) return 'its Access token is not a token';
    const [head, body] = [jsonOf(parts[0]!), jsonOf(parts[1]!)];
    if (!head || !body) return 'its Access token is not a token';
    // Only the one way Access signs: never none, nor a secret shared, which the public key would pass for.
    if (head.alg !== 'RS256') return `its Access token is signed with ${quoted(head.alg)}, not RS256`;
    if (typeof head.kid !== 'string') return 'its Access token names no key';

    const key = await this.keyOf(head.kid);
    if (typeof key === 'string') return key;
    if (!verify('sha256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2]!, 'base64url'))) return 'its Access token is not signed by the key it names';

    if (body.iss !== this.issuer) return `its Access token is from ${quoted(body.iss)}, not this team`;
    const audiences = Array.isArray(body.aud) ? body.aud : [body.aud];
    if (!audiences.includes(this.audience)) return 'its Access token is for another application';
    const seconds = this.now() / 1000;
    if (typeof body.exp !== 'number' || body.exp + LEEWAY <= seconds) return 'its Access token has run out';
    if (typeof body.nbf === 'number' && body.nbf - LEEWAY > seconds) return 'its Access token is not valid yet';
    return null;
  }

  /** The team's key of this id, fetching the keys again if they are old or lack it, or why there is none. */
  private async keyOf(kid: string): Promise<KeyObject | string> {
    const age = this.now() - this.fetchedAt;
    if ((age >= KEEP_MS || !this.keys.has(kid)) && this.now() - this.askedAt >= BETWEEN_MS) {
      this.fetching ??= this.fetchKeys().finally(() => (this.fetching = null));
      await this.fetching;
    } else if (this.fetching) {
      await this.fetching;
    }
    if (this.now() - this.fetchedAt >= STALE_MS) return `its Access token could not be checked: the team's keys could not be fetched (${this.failed ?? 'not yet asked'})`;
    return this.keys.get(kid) ?? 'its Access token is signed by a key the team does not have';
  }

  private async fetchKeys(): Promise<void> {
    this.askedAt = this.now();
    try {
      // No answer that sends it elsewhere is followed: the keys are the team's own address's, or none.
      const answer = await this.fetch(this.certs, { redirect: 'error', signal: AbortSignal.timeout(FETCH_MS) });
      if (!answer.ok) throw new NotKeys(`Cloudflare answered ${answer.status}`);
      const keys = keysOf(await textOf(answer));
      this.keys = keys;
      this.fetchedAt = this.now();
      this.failed = null;
    } catch (error) {
      this.failed = inALine(error);
    }
  }
}

/** The keys in what Cloudflare serves at the certs address, by their ids: its certificates beside them are not read. */
function keysOf(text: string): Map<string, KeyObject> {
  const keys = new Map<string, KeyObject>();
  try {
    const listed = (JSON.parse(text) as { keys?: unknown }).keys;
    if (!Array.isArray(listed) || listed.length === 0 || listed.length > MOST_KEYS) throw new NotKeys();
    for (const jwk of listed as Array<Record<string, unknown>>) {
      if (typeof jwk.kid !== 'string' || jwk.kty !== 'RSA') throw new NotKeys();
      keys.set(jwk.kid, createPublicKey({ key: { kty: 'RSA', n: jwk.n, e: jwk.e } as JsonWebKey, format: 'jwk' }));
    }
  } catch {
    // Not JSON, not a list, or a key in it that is none.
    throw new NotKeys('what came is not a list of keys');
  }
  return keys;
}

/** The answer's text, read no further than the most taken. */
async function textOf(answer: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of answer.body ?? []) {
    size += chunk.length;
    // Leaving the loop lets go of the rest of the answer.
    if (size > MOST_KEYS_BYTES) throw new NotKeys(`what came is larger than ${MOST_KEYS_BYTES} bytes`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}
