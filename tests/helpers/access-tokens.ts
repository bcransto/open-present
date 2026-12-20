import { generateKeyPairSync, sign } from 'node:crypto';
import type { KeyObject } from 'node:crypto';

/**
 * Tokens as Cloudflare Access makes them, and the keys it serves to check
 * them by, made in the test in place of a team's: for the check of them,
 * and the server that requires them.
 */

export const TEAM = 'school';
export const AUDIENCE = 'a'.repeat(64);
export const CERTS = `https://${TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`;

export const keyPair = (): { privateKey: KeyObject; publicKey: KeyObject } => generateKeyPairSync('rsa', { modulusLength: 2048 });
export const base64url = (value: string | Buffer): string => Buffer.from(value).toString('base64url');

/** A token as Access makes one at the time given, signed with the key given, with the claims and header changed as asked. */
export function tokenOf(key: KeyObject, kid: string, at: number, claims: Record<string, unknown> = {}, header: Record<string, unknown> = {}): string {
  const seconds = Math.floor(at / 1000);
  const head = base64url(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT', ...header }));
  const body = base64url(JSON.stringify({ aud: [AUDIENCE], iss: `https://${TEAM}.cloudflareaccess.com`, iat: seconds, nbf: seconds, exp: seconds + 3600, type: 'app', ...claims }));
  return `${head}.${body}.${base64url(sign('sha256', Buffer.from(`${head}.${body}`), key))}`;
}

/** What Cloudflare serves at the certs address: the keys as JWKs, and certificates beside them, which are not read. */
export const certsOf = (keys: Record<string, KeyObject>): string =>
  JSON.stringify({ keys: Object.entries(keys).map(([kid, key]) => ({ kid, alg: 'RS256', use: 'sig', ...key.export({ format: 'jwk' }) })), public_cert: { kid: 'x', cert: '...' }, public_certs: [] });
