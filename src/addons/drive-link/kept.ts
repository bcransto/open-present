/**
 * What the add-on keeps in the tab, to find again after a reload or a trip to Google: the token for Drive,
 * the account to sign in with, and what the page went to Google for.
 *
 * Which Drive file the lesson in the window is kept in is not here. The lesson says that itself, in what the
 * browser stores of it: `lesson-in-drive.ts`.
 *
 * All of it is kept in this tab only. A token in the browser's shared storage could be read by any other
 * site at the same address.
 */

import { folderNamed } from './link';
import type { FolderNamed } from './link';
import type { Tab } from './tab';

const NONCE = 'open-present:drive-link:nonce';
const TOKEN = 'open-present:drive-link:token';
const ACCOUNT = 'open-present:drive-link:account';
const THEN = 'open-present:drive-link:then';

/**
 * What the teacher asked for, which is done once the page is back from signing in: from the File menu, to open a
 * lesson or to save this one as a new file; from the Settings screen; by Save, to save the lesson over its
 * Drive file; or by New > OpenPresent in Drive, to begin a new lesson in a folder there, whose ID it names, and its key.
 *
 * It is the one thing the tab keeps to be done later, and it is kept for the next page alone: see `takeThen`.
 * So nothing is ever saved that Save was not pressed for.
 */
export type Then = 'open' | 'save' | 'settings' | 'save-over' | `${typeof NEW_IN}${string}`;
const NEW_IN = 'new-in:';

/** To begin a new lesson in this folder. */
export const newIn = ({ id, key }: FolderNamed): Then => `${NEW_IN}${id}${key === undefined ? '' : `/${key}`}`;

/** The folder a new lesson was to be begun in, if that is what was asked for. What was kept is checked, as anything kept is. */
export function folderToStartIn(then: Then | null): FolderNamed | null {
  if (!then?.startsWith(NEW_IN)) return null;
  const [id, key] = then.slice(NEW_IN.length).split('/');
  return folderNamed(id, key);
}

interface KeptToken {
  token: string;
  /** When it stops working, in milliseconds since 1970. */
  until: number;
}

/** The token for Drive, or `null` if the tab has none that still lasts. */
export function keptToken(tab: Tab): string | null {
  try {
    const kept = JSON.parse(tab.kept.getItem(TOKEN) ?? 'null') as KeptToken | null;
    return kept && typeof kept.token === 'string' && kept.until > tab.now() ? kept.token : null;
  } catch {
    return null;
  }
}

/**
 * @param seconds how long Google said the token lasts
 */
export function keepToken(tab: Tab, token: string, seconds: number): void {
  // A minute is taken off, so that a token is not used just as it ends.
  const kept: KeptToken = { token, until: tab.now() + (seconds - 60) * 1000 };
  tab.kept.setItem(TOKEN, JSON.stringify(kept));
}

/** Drops the token, as when Drive will not take it or the teacher is to sign in afresh. */
export function forgetToken(tab: Tab): void {
  tab.kept.removeItem(TOKEN);
}

/** An earlier version kept its token where every tab could read it. This takes that away. */
export function forgetTokenOfOld(tab: Tab): void {
  tab.forgetShared(TOKEN);
}

/** Google's ID for the account to sign in with, when Drive has said who chose the file. */
export function keptAccount(tab: Tab): string | undefined {
  return tab.kept.getItem(ACCOUNT) ?? undefined;
}

export function keepAccount(tab: Tab, account: string): void {
  tab.kept.setItem(ACCOUNT, account);
}

export function forgetAccount(tab: Tab): void {
  tab.kept.removeItem(ACCOUNT);
}

/** What shows that an answer from Google is the answer to this tab's own asking, or `null` if the tab asked nothing. */
export function keptNonce(tab: Tab): string | null {
  return tab.kept.getItem(NONCE);
}

export function keepNonce(tab: Tab, nonce: string): void {
  tab.kept.setItem(NONCE, nonce);
}

export function forgetNonce(tab: Tab): void {
  tab.kept.removeItem(NONCE);
}

/** Keeps what is to be done once the page is back from Google, or with nothing to do keeps nothing. */
export function keepThen(tab: Tab, then: Then | undefined): void {
  if (then) tab.kept.setItem(THEN, then);
  else tab.kept.removeItem(THEN);
}

/**
 * What was to be done once the page was back, which is then kept no longer. Every page takes it as it starts,
 * whatever it was started for, so what was asked before one trip to Google is never done after another, or
 * after a reload.
 */
export function takeThen(tab: Tab): Then | null {
  const then = tab.kept.getItem(THEN) as Then | null;
  tab.kept.removeItem(THEN);
  return then;
}
