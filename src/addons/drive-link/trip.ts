/**
 * The page's trip to Google to sign in, and the address it shows: going, and what it finds itself asked for
 * when it starts, whether back from Google or opened by a link.
 */

import { CLIENT_ID, DOMAIN, SCOPE } from './google';
import { forgetNonce, keepNonce, keepOpen, keepThen, keptAccount, keptNonce, keptOpen, takeThen } from './kept';
import type { Then } from './kept';
import { askedFor, namingFile } from './link';
import type { Asked } from './link';
import { returnAddress, signInReturned, signInUrl } from './sign-in';
import type { Returned } from './sign-in';
import type { Tab } from './tab';

/**
 * Sends the page to Google to sign in, to come back for this file.
 *
 * @param driveId the file to come back for, or `''` for none
 * @param chooseAccount whether Google is to ask which account, for a teacher signed in with the wrong one
 * @param then what the teacher asked for, to be done once the page is back
 */
export function signIn(tab: Tab, driveId: string, chooseAccount = false, then?: Then): void {
  keepThen(tab, then);
  const nonce = tab.nonce();
  keepNonce(tab, nonce);
  const { origin, pathname } = tab.address();
  const redirectUri = returnAddress(origin, pathname);
  tab.leaveFor(signInUrl({ clientId: CLIENT_ID, scope: SCOPE, redirectUri, nonce, driveId, domain: DOMAIN, chooseAccount, account: keptAccount(tab) }));
}

/** Puts a Drive file's link in the address, or takes it off, leaving the page where it is. */
export function showInAddress(tab: Tab, driveId: string | null): void {
  const { pathname, search, hash } = tab.address();
  const naming = namingFile(search, driveId);
  if (naming !== search) tab.showAddress(pathname + naming + hash);
}

/** What a page finds as it starts. */
export interface Started {
  /** What Google sent the page back with, if it is back from signing in. */
  returned: Returned;
  /** What was asked for from the File menu before the page went to Google. Any other page has nothing left to do. */
  then: Then | null;
  /** What the address asks for, on a page that is not back from Google. */
  asked: Asked | null;
}

/**
 * Reads what the page was started for, and tidies what was kept for it: the token is not left in the address,
 * and what was kept of a lesson from Drive is dropped unless this page is for that lesson.
 */
export function started(tab: Tab): Started {
  const returned = signInReturned(tab.address().hash, keptNonce(tab));
  const was = takeThen(tab);
  const then = returned.kind === 'signed-in' ? was : null;
  if (returned.kind !== 'none') {
    // The token is not left in the address, and the link is put back, so a reload opens it again.
    forgetNonce(tab);
    const { pathname, search } = tab.address();
    const link = returned.kind === 'not-asked' ? search : namingFile(search, returned.driveId || null);
    tab.showAddress(pathname + link);
  }

  // What was kept of a lesson this tab had from Drive is for that lesson's link only. Under any other address
  // the lesson in the window may be another by now, and must never be taken for the Drive file's.
  const asked = returned.kind === 'none' ? askedFor(tab.address().search) : null;
  const named = returned.kind === 'signed-in' || returned.kind === 'refused' ? returned.driveId || null : asked?.kind === 'file' ? asked.id : null;
  if (keptOpen(tab)?.file.id !== named) keepOpen(tab, null);
  return { returned, then, asked };
}
