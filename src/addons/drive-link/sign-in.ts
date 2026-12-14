/**
 * Signing in to Google, by sending the whole page there and back.
 *
 * A pop-up would be blocked when there is no click to open it, as when a link
 * is opened. So the page goes to Google and Google sends it back to the app's
 * own address, with a token for Drive after the `#`. A nonce, kept in the tab
 * before it goes, shows that what comes back is the answer to this tab's own
 * asking, and the Drive file asked for travels with it.
 *
 * Nothing here uses the browser, so the unit tests run it as it is.
 */

const GOOGLE = 'https://accounts.google.com/o/oauth2/v2/auth';

/** What a tab sends to Google, and has back with the answer. */
interface Sent {
  nonce: string;
  driveId: string;
}

export interface Asking extends Sent {
  clientId: string;
  scope: string;
  /** Where Google is to send the page back: the app's address, with no query. */
  redirectUri: string;
  /** The school's domain, so Google offers its accounts first. */
  domain?: string;
  /** Whether Google is to ask which account, rather than take the one already signed in. */
  chooseAccount?: boolean;
  /** Google's ID for the account to sign in with, or its email address, when it is known: Drive says who chose the file. */
  account?: string;
}

/**
 * The address Google sends the page back to: the app's own, as the client lists it.
 * A page opened as `…/index.html` is sent back to `…/`, since Google takes only an address it lists.
 *
 * @param origin the page's `location.origin`
 * @param pathname the page's `location.pathname`
 */
export function returnAddress(origin: string, pathname: string): string {
  return origin + pathname.replace(/index\.html$/, '');
}

/** Where to send the page to sign in. */
export function signInUrl(asking: Asking): string {
  const sent: Sent = { nonce: asking.nonce, driveId: asking.driveId };
  const query = new URLSearchParams({
    client_id: asking.clientId,
    redirect_uri: asking.redirectUri,
    response_type: 'token',
    scope: asking.scope,
    state: JSON.stringify(sent),
  });
  if (asking.domain) query.set('hd', asking.domain);
  if (asking.chooseAccount) query.set('prompt', 'select_account');
  else if (asking.account) query.set('login_hint', asking.account);
  return `${GOOGLE}?${query}`;
}

/** What the address says of a sign-in. */
export type Returned =
  /** Nothing: the page was not sent back from Google. */
  | { kind: 'none' }
  /** Signed in, with a token that lasts `seconds`. */
  | { kind: 'signed-in'; token: string; seconds: number; driveId: string }
  /** Google said no, or the person did: `error` is Google's word for it, such as `access_denied`. */
  | { kind: 'refused'; error: string; driveId: string }
  /** An answer from Google that this tab did not ask for, which is not to be used. */
  | { kind: 'not-asked' };

/**
 * Reads what Google sent the page back with.
 *
 * @param hash the address's `#` part, `location.hash`
 * @param nonce what this tab kept when it went to Google, or null if it kept nothing
 */
export function signInReturned(hash: string, nonce: string | null): Returned {
  const answer = new URLSearchParams(hash.replace(/^#/, ''));
  const state = answer.get('state');
  const token = answer.get('access_token');
  const error = answer.get('error');
  if (state === null || (token === null && error === null)) return { kind: 'none' };

  const sent = sentIn(state);
  if (!sent || nonce === null || sent.nonce !== nonce) return { kind: 'not-asked' };
  if (error !== null) return { kind: 'refused', error, driveId: sent.driveId };
  const seconds = Number(answer.get('expires_in'));
  return { kind: 'signed-in', token: token!, seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : 3600, driveId: sent.driveId };
}

function sentIn(state: string): Sent | null {
  try {
    const sent: unknown = JSON.parse(state);
    if (typeof sent !== 'object' || sent === null) return null;
    const { nonce, driveId } = sent as Record<string, unknown>;
    return typeof nonce === 'string' && typeof driveId === 'string' ? { nonce, driveId } : null;
  } catch {
    return null;
  }
}
