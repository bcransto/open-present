/**
 * What the add-on keeps in the tab, to find again after a reload or a trip to Google: the token for Drive,
 * the Drive file of the lesson in the window, and what the page went to Google for.
 *
 * All of it is kept in this tab only. A token in the browser's shared storage could be read by any other
 * site at the same address.
 */

import type { DriveFile } from './drive';
import type { Tab } from './tab';

const NONCE = 'open-present:drive-link:nonce';
const TOKEN = 'open-present:drive-link:token';
const ACCOUNT = 'open-present:drive-link:account';
const OPEN = 'open-present:drive-link:open';
const THEN = 'open-present:drive-link:then';

/**
 * What the teacher asked for, which is done once the page is back from signing in: from the File menu, to open a
 * lesson or to save this one as a new file; from the Settings screen; or by Save, to save the lesson over its
 * Drive file.
 *
 * It is the one thing the tab keeps to be done later, and it is kept for the next page alone: see `takeThen`.
 * So nothing is ever saved that Save was not pressed for.
 */
export type Then = 'open' | 'save' | 'settings' | 'save-over';

interface KeptToken {
  token: string;
  /** When it stops working, in milliseconds since 1970. */
  until: number;
}

/**
 * The Drive file of the lesson in this tab, kept so that a reload, or a trip to Google, finds the lesson still its own.
 * It says which file and no more: nothing here is something to do.
 */
export interface KeptOpen {
  file: DriveFile;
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

export function keptOpen(tab: Tab): KeptOpen | null {
  try {
    const kept = JSON.parse(tab.kept.getItem(OPEN) ?? 'null') as KeptOpen | null;
    const file = kept?.file;
    const whole = file && typeof file.id === 'string' && typeof file.name === 'string' && typeof file.mimeType === 'string';
    return whole ? { file } : null;
  } catch {
    return null;
  }
}

/** @param open the lesson's Drive file, or `null` once the lesson in the window is no Drive file's */
export function keepOpen(tab: Tab, open: KeptOpen | null): void {
  if (open) tab.kept.setItem(OPEN, JSON.stringify(open));
  else tab.kept.removeItem(OPEN);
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
