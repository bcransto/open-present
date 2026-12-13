/**
 * The add-on that opens a lesson from a Google Drive link.
 *
 * A link such as `…/open-present/?drive_id=1GCgo7T3Y4fpYgWqi_HihLJEIhg4-NVhq`
 * names a lesson in the teacher's Drive. It is a stopgap while the school
 * decides on the Drive app: the lesson is to be opened from the Google Drive
 * folder on this Mac, so that Save writes it back there and Drive syncs it.
 *
 * It signs in to Google, asks Drive where the file is in My Drive
 * (`drive.ts`), and opens it from the My Drive folder on this Mac
 * (`on-this-mac.ts`), which the teacher chooses once. Chrome lets that folder
 * be chosen, and after a restart lets it be used again, only after a click, so
 * then the lesson waits for File > Open Linked Lesson.
 *
 * Signing in sends the whole page to Google and back (`sign-in.ts`). The
 * token is kept in the browser for as long as it lasts, about an hour, so that
 * the next link, in this tab or another, does not go to Google again. It can
 * read only the names and folders of the teacher's Drive files.
 *
 * The address names the lesson in the window for as long as it is there. A
 * new lesson, or one opened some other way, takes the link off; saving one in
 * the My Drive folder puts that file's own link on, once Drive has it.
 */

import type { Addon } from '..';
import { LessonFormatError, readLessonFile } from '../../format';
import { askForFolder, DiskError, folderAccess, readFile } from '../../storage/disk';
import { idOf, whereIs } from './drive';
import type { Where } from './drive';
import { CLIENT_ID, DOMAIN, SCOPE } from './google';
import { keepMyDrive, keptMyDrive } from './kept-folder';
import { whenFileChanges } from './file-watch.svelte';
import { askedFor, namingFile } from './link';
import { findOnThisMac, isLesson } from './on-this-mac';
import { returnAddress, signInReturned, signInUrl } from './sign-in';

// The nonce is kept in this tab while it is at Google. The token is kept in the browser, for every tab.
const NONCE = 'open-present:drive-link:nonce';
const TOKEN = 'open-present:drive-link:token';

interface Kept {
  token: string;
  /** When it stops working, in milliseconds since 1970. */
  until: number;
}

function keptToken(): string | null {
  try {
    const kept = JSON.parse(localStorage.getItem(TOKEN) ?? 'null') as Kept | null;
    return kept && typeof kept.token === 'string' && kept.until > Date.now() ? kept.token : null;
  } catch {
    return null;
  }
}

function keepToken(token: string, seconds: number): void {
  // A minute is taken off, so that a token is not used just as it ends.
  const kept: Kept = { token, until: Date.now() + (seconds - 60) * 1000 };
  localStorage.setItem(TOKEN, JSON.stringify(kept));
}

/**
 * Sends the page to Google to sign in, to come back for this file.
 *
 * @param chooseAccount whether Google is to ask which account, for a teacher signed in with the wrong one
 */
function signIn(driveId: string, chooseAccount = false): void {
  const nonce = crypto.randomUUID();
  sessionStorage.setItem(NONCE, nonce);
  const redirectUri = returnAddress(location.origin, location.pathname);
  location.assign(signInUrl({ clientId: CLIENT_ID, scope: SCOPE, redirectUri, nonce, driveId, domain: DOMAIN, chooseAccount }));
}

/** What to tell the teacher of a file that is not in My Drive. */
function said(where: Exclude<Where, { kind: 'signed-out' } | { kind: 'my-drive' }>): string {
  switch (where.kind) {
    case 'shared-drive':
      return `“${where.name}” is in a shared drive. Only lessons in My Drive can be opened from a link.`;
    case 'not-in-my-drive':
      return `“${where.name}” was shared with you, and is not in a folder of your My Drive. Only lessons in My Drive can be opened from a link.`;
    case 'not-found':
      return 'Google Drive has no file for this link, or none you can see. If you signed in with an account other than your school one, choose File > Sign In to Google Again.';
    case 'failed':
      return `The file could not be found in Google Drive: ${where.message}`;
  }
}

/** Puts a Drive file's link in the address, or takes it off, leaving the page where it is. */
function showInAddress(driveId: string | null): void {
  const search = namingFile(location.search, driveId);
  if (search !== location.search) history.replaceState(history.state, '', location.pathname + search + location.hash);
}

// How long to wait, in seconds, before each asking of Drive for a lesson just saved: Drive for desktop takes a while to send it.
const ASK_AGAIN_AFTER = [0, 3, 7, 15, 30, 60, 60, 60];

const CHOOSE = 'In the window that opens, choose Google Drive in the sidebar, then the My Drive folder in it.';

/** Shows the window for choosing the My Drive folder. Resolves to `null` if it is closed without a choice. */
async function chooseMyDrive(): Promise<FileSystemDirectoryHandle | null> {
  const show = (window as unknown as { showDirectoryPicker(options: { id: string; mode: 'readwrite' }): Promise<FileSystemDirectoryHandle> })
    .showDirectoryPicker;
  try {
    return await show.call(window, { id: 'openpresent-drive-link', mode: 'readwrite' });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }
}

const driveLink: Addon = ({ session, addFileMenuItem }) => {
  let stopped = false;
  // The path in My Drive of the lesson the link is for, while it waits to be opened.
  let waiting: string[] | null = null;
  // Set when the kept folder did not hold the lesson's first folder, and so may not be My Drive.
  let doubtful = false;
  let offered = false;
  let offeredSignIn = false;
  // The Drive ID of the lesson the link was for, and its file, once it is open in the window.
  let linkId: string | null = null;
  let linked: FileSystemFileHandle | null = null;
  // Goes up each time the window's file changes, so that a slow answer about the file before is dropped.
  let turn = 0;

  /** Keeps the address in step with the window's lesson, once it is saved as or opened from another file. */
  const follow = async (file: FileSystemFileHandle | null): Promise<void> => {
    const mine = ++turn;
    const current = (): boolean => !stopped && mine === turn;
    try {
      if (file && linked && (await file.isSameEntry(linked))) return;
      if (!current()) return;
      linked = null;
      showInAddress(null);
      if (!file) return;

      // A file in the My Drive folder on this Mac has a link of its own. Saving never sends the page to Google.
      const myDrive = await keptMyDrive();
      const path = myDrive ? await myDrive.resolve(file) : null;
      if (!path || path.length === 0) return;
      for (const seconds of ASK_AGAIN_AFTER) {
        await new Promise((done) => setTimeout(done, seconds * 1000));
        const token = keptToken();
        if (!current() || !token) return;
        const known = await idOf(path, token, (url, init) => fetch(url, init));
        if (!current()) return;
        if (known.kind === 'found') {
          linked = file;
          showInAddress(known.id);
          return;
        }
        if (known.kind !== 'missing') return;
      }
    } catch (error) {
      // The address is only a convenience. Without it the lesson is saved all the same.
      console.warn('The address could not be kept in step with the lesson.', error);
    }
  };
  const stopWatching = whenFileChanges(session, (file) => void follow(file));

  /** Offers to sign in again, choosing the account, for a teacher whose account cannot see the file. */
  const offerSignIn = (driveId: string): void => {
    if (offeredSignIn) return;
    offeredSignIn = true;
    addFileMenuItem({
      label: 'Sign In to Google Again',
      run: () => {
        localStorage.removeItem(TOKEN);
        signIn(driveId, true);
      },
    });
  };

  /** Leaves the lesson for the teacher to open from the File menu: after a click, Chrome may ask what it must. */
  const leaveForAClick = (path: string[], message: string): void => {
    waiting = path;
    if (!offered) {
      offered = true;
      addFileMenuItem({ label: 'Open Linked Lesson', run: () => openWaiting() });
    }
    session.showNotice(message);
  };

  const openWaiting = async (): Promise<void> => {
    if (!waiting) {
      session.showNotice('There is no linked lesson waiting to be opened in this window.');
      return;
    }
    await openFromThisMac(waiting, true);
  };

  /**
   * Opens a lesson from the My Drive folder on this Mac, so that Save writes it back there.
   *
   * @param clicked whether this follows a click, so that Chrome may ask for the folder
   */
  const openFromThisMac = async (path: string[], clicked: boolean): Promise<void> => {
    const name = path[path.length - 1]!;
    try {
      let folder = doubtful ? null : await keptMyDrive();
      if (folder) {
        let access = await folderAccess(folder);
        if (access === 'prompt' && clicked) access = await askForFolder(folder);
        if (access === 'prompt') {
          leaveForAClick(path, `To open “${name}”, choose File > Open Linked Lesson, and allow the app to use your My Drive folder.`);
          return;
        }
        // Refused, so the folder is asked for again.
        if (access === 'denied') folder = null;
      }
      if (!folder) {
        if (!clicked) {
          leaveForAClick(path, `To open “${name}”, choose File > Open Linked Lesson. ${CHOOSE} It is asked for only once.`);
          return;
        }
        folder = await chooseMyDrive();
        if (!folder) return;
        doubtful = false;
        await keepMyDrive(folder);
      }
      if (stopped) return;

      const found = await findOnThisMac(folder, path);
      if (found.kind === 'missing') {
        if (found.folders.length === 0 && folder.name !== 'My Drive') {
          doubtful = true;
          leaveForAClick(path, `“${folder.name}” does not seem to be your My Drive folder. Choose File > Open Linked Lesson to choose again. ${CHOOSE}`);
        } else {
          const where = ['My Drive', ...found.folders].join('/');
          leaveForAClick(
            path,
            `“${found.name}” is not in ${where} on this Mac yet. Google Drive may still be bringing it over: choose File > Open Linked Lesson in a moment.`,
          );
        }
        return;
      }

      // Reloaded, the window already has this lesson back, changes and all.
      if (session.file && (await session.file.isSameEntry(found.handle))) {
        waiting = null;
        linked = session.file;
        showInAddress(linkId);
        return;
      }
      session.finishEditing();
      // Kept waiting, so that a teacher who stops to save first can still open it from the File menu.
      if (session.isDirty && !window.confirm(`“${session.name}” has changes that are not saved.\n\nDiscard them, and open “${name}”?`)) {
        leaveForAClick(path, `“${name}” was not opened. Choose File > Open Linked Lesson when you are ready.`);
        return;
      }
      const opened = readLessonFile(await readFile(found.handle));
      if (stopped) return;
      linked = found.handle;
      session.open(opened, { handle: found.handle, readOnly: opened.readOnly });
      // A new lesson may have taken the link off while this one waited.
      showInAddress(linkId);
      waiting = null;
      if (opened.warnings.length > 0) session.showNotice(opened.warnings.join(' '));
    } catch (error) {
      const known = error instanceof DiskError || error instanceof LessonFormatError;
      if (!known) console.error(error);
      session.showNotice(known ? (error as Error).message : `“${name}” could not be opened from the Google Drive folder on this Mac.`);
    }
  };

  const find = async (driveId: string, token: string, justSignedIn: boolean): Promise<void> => {
    session.showNotice('Looking for the file in Google Drive…');
    const where = await whereIs(driveId, token, (url, init) => fetch(url, init));
    if (stopped) return;
    if (where.kind === 'signed-out') {
      localStorage.removeItem(TOKEN);
      // A token just had from Google that does not work will not work the next time either.
      if (justSignedIn) session.showNotice('Google signed you in, but Drive would not take it. Try the link again.');
      else signIn(driveId);
      return;
    }
    if (where.kind !== 'my-drive') {
      if (where.kind === 'not-found') offerSignIn(driveId);
      session.showNotice(said(where));
      return;
    }
    const name = where.path[where.path.length - 1]!;
    if (!isLesson(name)) {
      session.showNotice(`“${name}” is not an OpenPresent lesson.`);
      return;
    }
    session.dismissNotice();
    linkId = driveId;
    await openFromThisMac(where.path, false);
  };

  const returned = signInReturned(location.hash, sessionStorage.getItem(NONCE));
  if (returned.kind !== 'none') {
    // The token is not left in the address, and the link is put back as it was, so a reload opens it again.
    sessionStorage.removeItem(NONCE);
    const link = returned.kind === 'not-asked' ? location.search : `?drive_id=${encodeURIComponent(returned.driveId)}`;
    history.replaceState(history.state, '', location.pathname + link);
  }

  if (returned.kind === 'signed-in') {
    keepToken(returned.token, returned.seconds);
    void find(returned.driveId, returned.token, true);
  } else if (returned.kind === 'refused') {
    session.showNotice(`You were not signed in to Google (${returned.error}), so the lesson in this link cannot be found.`);
  } else {
    const asked = askedFor(location.search);
    if (asked.kind === 'file') {
      const token = keptToken();
      if (token) void find(asked.id, token, false);
      else signIn(asked.id);
    } else if (asked.kind === 'not-an-id') {
      session.showNotice(`This link’s drive_id, “${asked.given}”, is not a Google Drive file’s ID.`);
    }
  }

  return () => {
    stopped = true;
    stopWatching();
  };
};

export default driveLink;
