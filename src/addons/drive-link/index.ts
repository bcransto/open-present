/**
 * The add-on that opens a lesson from Google Drive, and saves it back there.
 *
 * The teacher chooses Open with > OpenPresent on a lesson in Drive, and Drive
 * opens the app with the file's ID in the address (`link.ts`). The add-on
 * signs in to Google (`sign-in.ts`), fetches the lesson from Drive and opens
 * it, and Save sends it back to the same Drive file (`drive.ts`). Nothing of
 * it is kept on this Mac, so it works wherever the app does. Save As puts the
 * lesson in a file on this Mac as ever, and from then on it is kept there.
 *
 * Once on, it also works from inside the app, with Google's own window for
 * choosing in Drive (`picker.ts`). File > Open from Google Drive opens a
 * lesson chosen there. Save, for a lesson that is kept nowhere yet, asks for
 * its name and a folder in Drive and makes the file there, as File > Save to
 * Google Drive does for any lesson. A link to a lesson the app may not open
 * yet shows the same window with that lesson in it, since choosing it there
 * is what lets the app open it.
 *
 * Signing in sends the whole page to Google and back, since a pop-up would be
 * blocked when a link is opened. The token is for the files the teacher has
 * opened with OpenPresent and no others. It is kept in this tab for as long as
 * it lasts, about an hour. A lesson saved after that goes to Google and back
 * first, with its changes stored in the browser meanwhile, and is then saved.
 *
 * Before saving, Drive is asked whether the file has changed since it was
 * opened here, and the teacher is asked before someone else's saving is
 * replaced.
 *
 * The address names the lesson in the window, as `?drive_id=…`, for as long as
 * it is kept in Drive. A new lesson, or one opened or saved some other way,
 * takes that off.
 *
 * It also offers Drive as a place to keep the settings in too
 * (`settings-file.ts`), which the Settings screen lets the teacher turn on.
 * They are matched while the tab is signed in, which it never goes to Google
 * for by itself: as it comes back signed in, for a lesson or because the
 * teacher asked on the Settings screen.
 */

import type { Addon } from '..';
import type { SettingsPlace } from '../../settings/place';
import { LessonFormatError, readLessonFile, writeLessonFile } from '../../format';
import { fileNameFor, titleFromFileName } from '../../model';
import { ElsewhereError } from '../../ui/elsewhere';
import type { Elsewhere } from '../../ui/elsewhere';
import { about, contents, create, replace } from './drive';
import type { DriveFile, Fetch, Refusal } from './drive';
import { CLIENT_ID, DOMAIN, SCOPE } from './google';
import { whenKeptElsewhere } from './lesson-watch.svelte';
import { askedFor, isLesson, namingFile } from './link';
import { chooseFolder, chooseLesson, PickerError } from './picker';
import { SETTINGS_NAME, readSettings, writeSettings } from './settings-file';
import { returnAddress, signInReturned, signInUrl } from './sign-in';

// All kept in this tab only. A token in the browser's shared storage could be read by any other site at the same address.
const NONCE = 'open-present:drive-link:nonce';
const TOKEN = 'open-present:drive-link:token';
const ACCOUNT = 'open-present:drive-link:account';
const OPEN = 'open-present:drive-link:open';
const THEN = 'open-present:drive-link:then';

/** What the teacher asked for from the File menu, or the Settings screen, which is done once the page is back from signing in. */
type Then = 'open' | 'save' | 'settings';

interface Kept {
  token: string;
  /** When it stops working, in milliseconds since 1970. */
  until: number;
}

/** The Drive file of the lesson in this tab, kept so that a reload, or a trip to Google, finds the lesson still its own. */
interface Open {
  file: DriveFile;
  /** Set when the page went to Google in the middle of saving, so that the lesson is saved when it comes back. */
  saveOnReturn?: boolean;
}

function keptToken(): string | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(TOKEN) ?? 'null') as Kept | null;
    return kept && typeof kept.token === 'string' && kept.until > Date.now() ? kept.token : null;
  } catch {
    return null;
  }
}

function keepToken(token: string, seconds: number): void {
  // A minute is taken off, so that a token is not used just as it ends.
  const kept: Kept = { token, until: Date.now() + (seconds - 60) * 1000 };
  sessionStorage.setItem(TOKEN, JSON.stringify(kept));
}

function keptOpen(): Open | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(OPEN) ?? 'null') as Open | null;
    const file = kept?.file;
    const whole = file && typeof file.id === 'string' && typeof file.name === 'string' && typeof file.mimeType === 'string';
    return whole ? kept : null;
  } catch {
    return null;
  }
}

function keepOpen(open: Open | null): void {
  if (open) sessionStorage.setItem(OPEN, JSON.stringify(open));
  else sessionStorage.removeItem(OPEN);
}

/**
 * Sends the page to Google to sign in, to come back for this file.
 *
 * @param chooseAccount whether Google is to ask which account, for a teacher signed in with the wrong one
 */
function signIn(driveId: string, chooseAccount = false, then?: Then): void {
  if (then) sessionStorage.setItem(THEN, then);
  else sessionStorage.removeItem(THEN);
  const nonce = crypto.randomUUID();
  sessionStorage.setItem(NONCE, nonce);
  const redirectUri = returnAddress(location.origin, location.pathname);
  const account = sessionStorage.getItem(ACCOUNT) ?? undefined;
  location.assign(signInUrl({ clientId: CLIENT_ID, scope: SCOPE, redirectUri, nonce, driveId, domain: DOMAIN, chooseAccount, account }));
}

/** Puts a Drive file's link in the address, or takes it off, leaving the page where it is. */
function showInAddress(driveId: string | null): void {
  const search = namingFile(location.search, driveId);
  if (search !== location.search) history.replaceState(history.state, '', location.pathname + search + location.hash);
}

const drive: Fetch = (url, init) => fetch(url, init as RequestInit);

const NOT_FOUND =
  'Google Drive has no file for this link that you can open. It may not be shared with you. If you signed in with an account other than your school one, choose File > Sign In to Google Again.';
const SAVE_AS = 'File > Save As keeps the lesson in this window on this Mac.';

const driveLink: Addon = ({ session, addFileMenuItem, addSettingsPlace, keepLesson }) => {
  let stopped = false;
  // The lesson in the window, while it is kept in Drive: its file there, and what the session saves it with.
  let open: { file: DriveFile; elsewhere: Elsewhere } | null = null;
  // The file a link asked for that has not been opened, for the File menu to open.
  let waiting: string | null = null;
  let offeredOpen = false;
  let offeredSignIn = false;

  /** Offers to sign in again, choosing the account, for a teacher whose account cannot see the file. */
  const offerSignIn = (driveId: string): void => {
    if (offeredSignIn) return;
    offeredSignIn = true;
    addFileMenuItem({
      label: 'Sign In to Google Again',
      run: async () => {
        if (session.isDirty && !(await keepLesson()) && !window.confirm(`“${session.name}” has changes that are not saved, and will be lost.\n\nSign in again?`)) return;
        sessionStorage.removeItem(TOKEN);
        sessionStorage.removeItem(ACCOUNT);
        signIn(driveId, true);
      },
    });
  };

  /** Leaves the lesson for the teacher to open from the File menu. */
  const leaveWaiting = (driveId: string): void => {
    waiting = driveId;
    if (offeredOpen) return;
    offeredOpen = true;
    addFileMenuItem({
      label: 'Open Linked Lesson',
      run: () => {
        if (!waiting) session.showNotice('There is no linked lesson waiting to be opened in this window.');
        else start(waiting);
      },
    });
  };

  /**
   * Sends the page to Google from the File menu, with the lesson stored in the browser, to do what was asked when it is back.
   *
   * @returns false if the page stays, because the lesson's changes would be lost
   */
  const signInThen = async (then: Then): Promise<boolean> => {
    if (session.isDirty && !(await keepLesson())) {
      session.showNotice(`You need to sign in to Google, and this browser cannot hold “${session.name}” while you do. ${SAVE_AS}`);
      return false;
    }
    sessionStorage.removeItem(TOKEN);
    // The lesson in the window, if it is Drive's, is Drive's still when the page is back.
    signIn(open?.file.id ?? '', false, then);
    return true;
  };

  /** Tells the teacher of something that went wrong with Google's window, or with what followed it. */
  const say = (error: unknown, otherwise: string): void => {
    const known = error instanceof PickerError || error instanceof ElsewhereError;
    if (!known) console.error(error);
    session.showNotice(known ? (error as Error).message : otherwise);
  };

  /** File > Open from Google Drive: opens a lesson the teacher chooses in Drive. */
  const openChosen = async (): Promise<void> => {
    const token = keptToken();
    if (!token) return void (await signInThen('open'));
    try {
      const chosen = await chooseLesson(token);
      if (chosen && !stopped) await openFromDrive(chosen.id, token, false);
    } catch (error) {
      say(error, 'The lesson could not be opened from Google Drive.');
    }
  };

  /**
   * Saves the window's lesson as a new file in Drive, in a folder the teacher chooses, which is where it is kept from then on.
   * It is what Save does with a lesson that is kept nowhere yet, and what File > Save to Google Drive does with any.
   */
  const saveAsNew = async (): Promise<void> => {
    session.finishEditing();
    if (session.readOnly) {
      session.showNotice('This lesson was saved by a newer version of OpenPresent, and this version cannot save it.');
      return;
    }
    const token = keptToken();
    if (!token) return void (await signInThen('save'));
    try {
      const typed = window.prompt('Save to Google Drive as:', session.name);
      if (typed === null) return;
      const name = fileNameFor(typed.replace(/\.op$/i, ''));
      const folder = await chooseFolder(token, name);
      if (!folder || stopped) return;

      session.showNotice(`Saving “${name}” to Google Drive…`);
      session.finishEditing();
      session.retitle(titleFromFileName(name));
      const made = await create(name, folder.id, writeLessonFile({ lesson: session.lesson, assets: session.assets }), token, drive);
      if (stopped) return;
      if (made.kind === 'signed-out') return void (await signInThen('save'));
      if (made.kind !== 'saved') {
        const why = made.kind === 'failed' ? made.message : 'Drive has no such folder for you now.';
        throw new ElsewhereError(`“${name}” could not be saved to Google Drive: ${why} ${SAVE_AS}`);
      }
      session.keepElsewhere(keptIn(made.file));
      session.markSavedElsewhere();
      showInAddress(made.file.id);
      session.showNotice(`“${made.file.name}” is saved in Google Drive, in “${folder.name}”.`);
    } catch (error) {
      say(error, 'The lesson could not be saved to Google Drive.');
    }
  };

  /** Opens the file a link asks for, signing in first if need be. */
  const start = (driveId: string): void => {
    const token = keptToken();
    if (token) void openFromDrive(driveId, token, false);
    else signIn(driveId);
  };

  /**
   * Sends the page to Google in the middle of saving, with the lesson stored in the browser, to be saved when it is back.
   * It never comes back from here: the page goes.
   */
  const signInToSave = async (current: { file: DriveFile }): Promise<never> => {
    if (!(await keepLesson())) {
      throw new ElsewhereError(`You need to sign in to Google again, and this browser cannot hold “${current.file.name}” while you do. ${SAVE_AS}`);
    }
    keepOpen({ file: current.file, saveOnReturn: true });
    sessionStorage.removeItem(TOKEN);
    signIn(current.file.id);
    return new Promise<never>(() => {});
  };

  /** What to tell the teacher when Drive would not save. */
  const notSaved = (name: string, why: Exclude<Refusal, { kind: 'signed-out' }>): ElsewhereError =>
    why.kind === 'not-found'
      ? new ElsewhereError(`“${name}” is no longer in Google Drive, or you may no longer open it. ${SAVE_AS}`)
      : new ElsewhereError(`“${name}” could not be saved to Google Drive: ${why.message} ${SAVE_AS}`);

  /**
   * Saves the window's lesson over its Drive file.
   *
   * @param mayLeave whether the page may go to Google for a new token. It may not when it has just been.
   */
  const save = async (bytes: Uint8Array, mayLeave: boolean): Promise<void> => {
    const current = open;
    if (!current) throw new ElsewhereError(`This lesson is no longer kept in Google Drive. ${SAVE_AS}`);
    const { name } = current.file;
    const signedOut = (): Promise<never> => {
      if (mayLeave) return signInToSave(current);
      throw new ElsewhereError(`Google signed you in, but Drive would not take it, so “${name}” was not saved. ${SAVE_AS}`);
    };

    const token = keptToken();
    if (!token) return signedOut();
    const now = await about(current.file.id, token, drive);
    if (now.kind === 'signed-out') return signedOut();
    if (now.kind !== 'file') throw notSaved(name, now);
    if (!now.file.canEdit) throw new ElsewhereError(`You may look at “${name}” in Google Drive, but not change it. ${SAVE_AS}`);
    const changed = now.file.revision !== current.file.revision;
    if (changed && !window.confirm(`“${name}” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?`)) {
      throw new ElsewhereError(`“${name}” was not saved. ${SAVE_AS}`);
    }

    const saved = await replace(current.file, bytes, token, drive);
    if (saved.kind === 'signed-out') return signedOut();
    if (saved.kind !== 'saved') throw notSaved(name, saved);
    // The lesson may have been put somewhere else while it was sent.
    if (open !== current) return;
    current.file = saved.file;
    keepOpen({ file: saved.file });
  };

  /** Says the window's lesson is this Drive file's, and gives what the session is to save it with. */
  const keptIn = (file: DriveFile): Elsewhere => {
    const elsewhere: Elsewhere = { name: file.name, save: (bytes) => save(bytes, true) };
    open = { file, elsewhere };
    keepOpen({ file });
    return elsewhere;
  };

  /** Saves the lesson that was on its way to Drive when the page went to Google. */
  const saveAfterSigningIn = async (): Promise<void> => {
    const current = open;
    if (!current) return;
    try {
      session.finishEditing();
      session.retitle(titleFromFileName(current.file.name));
      await save(writeLessonFile({ lesson: session.lesson, assets: session.assets }), false);
      if (stopped || open !== current) return;
      session.markSavedElsewhere();
      session.showNotice(`“${current.file.name}” is saved in Google Drive.`);
    } catch (error) {
      if (!(error instanceof ElsewhereError)) console.error(error);
      session.showNotice(error instanceof ElsewhereError ? error.message : `“${current.file.name}” could not be saved to Google Drive.`);
    }
  };

  /**
   * @param chosen whether the teacher has just chosen the file in Google's window, which is not then shown for it again
   */
  const openFromDrive = async (driveId: string, token: string, justSignedIn: boolean, chosen = false): Promise<void> => {
    session.showNotice('Opening the lesson from Google Drive…');
    const found = await about(driveId, token, drive);
    if (stopped) return;
    if (found.kind === 'signed-out') {
      sessionStorage.removeItem(TOKEN);
      // A token just had from Google that does not work will not work the next time either.
      if (justSignedIn) session.showNotice('Google signed you in, but Drive would not take it. Try opening the lesson again.');
      else signIn(driveId);
      return;
    }
    if (found.kind === 'not-found') {
      // The app may open only what the teacher has opened with it. Choosing the lesson in Google's window is such an opening.
      if (!chosen) {
        session.showNotice('To open this lesson, choose it in the window from Google Drive.');
        const picked = await chooseLesson(token, driveId).catch((error: unknown) => {
          console.warn('Google’s window for choosing in Drive could not be shown.', error);
          return null;
        });
        if (stopped) return;
        if (picked) return openFromDrive(picked.id, token, justSignedIn, true);
      }
      offerSignIn(driveId);
      session.showNotice(NOT_FOUND);
      return;
    }
    if (found.kind === 'failed') {
      session.showNotice(`The lesson could not be opened from Google Drive: ${found.message}`);
      return;
    }
    const { file } = found;
    if (!isLesson(file.name)) {
      session.showNotice(`“${file.name}” is not an OpenPresent lesson.`);
      return;
    }

    // Reloaded, or back from Google, the window already has this lesson, with changes that Drive has not.
    const was = keptOpen();
    if (was && was.file.id === driveId && session.isDirty && !session.file) {
      // It is still the file as it was opened, so that someone else's saving since is asked about.
      session.keepElsewhere(keptIn({ ...file, revision: was.file.revision }));
      showInAddress(driveId);
      session.dismissNotice();
      if (was.saveOnReturn) await saveAfterSigningIn();
      return;
    }

    const got = await contents(driveId, token, drive);
    if (stopped) return;
    if (got.kind !== 'bytes') {
      session.showNotice(got.kind === 'failed' ? `“${file.name}” could not be opened from Google Drive: ${got.message}` : NOT_FOUND);
      return;
    }
    try {
      const opened = readLessonFile(got.bytes);
      session.finishEditing();
      if (session.isDirty && !window.confirm(`“${session.name}” has changes that are not saved.\n\nDiscard them, and open “${file.name}”?`)) {
        leaveWaiting(driveId);
        session.showNotice(`“${file.name}” was not opened. Choose File > Open Linked Lesson when you are ready.`);
        return;
      }
      session.open(opened, { elsewhere: keptIn(file), readOnly: opened.readOnly });
      showInAddress(driveId);
      waiting = null;
      if (opened.warnings.length > 0) session.showNotice(opened.warnings.join(' '));
    } catch (error) {
      if (!(error instanceof LessonFormatError)) console.error(error);
      session.showNotice(error instanceof LessonFormatError ? `${file.name}: ${error.message}` : `“${file.name}” could not be opened.`);
    }
  };

  // A new lesson, or one opened or saved some other way, is not the Drive file's any more.
  const stopWatching = whenKeptElsewhere(session, () => {
    if (stopped || !open || session.elsewhere === open.elsewhere) return;
    open = null;
    keepOpen(null);
    showInAddress(null);
  });

  /** The token for asking Drive of the settings, or null where this tab is not signed in: a token Drive would not take is dropped. */
  const withToken = async <T extends { kind: string; now: number | null }>(asking: (token: string) => Promise<T>): Promise<T | { kind: 'signed-out'; now: null }> => {
    const token = keptToken();
    const answer = token ? await asking(token) : ({ kind: 'signed-out', now: null } as const);
    if (answer.kind === 'signed-out') sessionStorage.removeItem(TOKEN);
    return answer;
  };
  const settingsPlace: SettingsPlace = {
    label: 'Google Drive',
    about: `in “${SETTINGS_NAME}”, which is made at the top of My Drive and is found in whatever folder you move it to. This window is signed in to Google once a lesson is opened from Google Drive or saved to it.`,
    signedIn: () => keptToken() !== null,
    signIn: () => signInThen('settings'),
    read: (where) => withToken((token) => readSettings(where, token, drive)),
    write: (text, over) => withToken((token) => writeSettings(text, over, token, drive)),
  };
  const settingsKept = addSettingsPlace(settingsPlace);

  addFileMenuItem({ label: 'Open from Google Drive…', run: openChosen });
  addFileMenuItem({ label: 'Save to Google Drive…', run: saveAsNew });
  // Save gives a lesson that is kept nowhere yet to Drive. Save As keeps one on this Mac, as ever.
  session.offerToKeepNew(saveAsNew);

  // An earlier version kept its token where every tab could read it.
  try {
    localStorage.removeItem(TOKEN);
  } catch {
    // Without the browser's storage there is nothing of it to take away.
  }

  const returned = signInReturned(location.hash, sessionStorage.getItem(NONCE));
  // What was asked for from the File menu before the page went to Google. Any other page has nothing left to do.
  const then = returned.kind === 'signed-in' ? (sessionStorage.getItem(THEN) as Then | null) : null;
  sessionStorage.removeItem(THEN);
  if (returned.kind !== 'none') {
    // The token is not left in the address, and the link is put back, so a reload opens it again.
    sessionStorage.removeItem(NONCE);
    const link = returned.kind === 'not-asked' ? location.search : namingFile(location.search, returned.driveId || null);
    history.replaceState(history.state, '', location.pathname + link);
  }

  // What was kept of a lesson this tab had from Drive is for that lesson's link only. Under any other address
  // the lesson in the window may be another by now, and must never be taken for the Drive file's.
  const asked = returned.kind === 'none' ? askedFor(location.search) : null;
  const named = returned.kind === 'signed-in' || returned.kind === 'refused' ? returned.driveId || null : asked?.kind === 'file' ? asked.id : null;
  if (keptOpen()?.file.id !== named) keepOpen(null);

  if (returned.kind === 'signed-in') {
    keepToken(returned.token, returned.seconds);
    const { driveId, token } = returned;
    void (async () => {
      if (driveId) await openFromDrive(driveId, token, true);
      if (stopped) return;
      // Signed in, the settings are matched, if this Mac keeps them in Drive; said as a notice when the teacher asked.
      const matched = await settingsKept.signedIn(then === 'settings');
      if (stopped) return;
      if (then === 'settings' && matched) session.showNotice(matched);
      if (then === 'open') await openChosen();
      else if (then === 'save') await saveAsNew();
    })();
  } else if (returned.kind === 'refused') {
    if (returned.driveId) offerSignIn(returned.driveId);
    session.showNotice(`You were not signed in to Google (${returned.error}), so Google Drive cannot be used.`);
  } else if (asked) {
    if (asked.kind === 'file') {
      // Drive says who chose the file, so that Google signs in that account where there are several.
      if (asked.account) sessionStorage.setItem(ACCOUNT, asked.account);
      showInAddress(asked.id);
      start(asked.id);
    } else if (asked.kind === 'not-an-id') {
      session.showNotice(`This link’s drive_id, “${asked.given}”, is not a Google Drive file’s ID.`);
    } else if (asked.kind === 'new') {
      showInAddress(null);
      session.showNotice('A new lesson cannot be started from Google Drive yet. Make it here, save it on this Mac, and put the file in Google Drive.');
    } else if (asked.kind === 'not-understood') {
      showInAddress(null);
      session.showNotice('Google Drive opened OpenPresent without saying which lesson to open.');
    }
  }

  return () => {
    stopped = true;
    if (session.keepNew === saveAsNew) session.offerToKeepNew(null);
    stopWatching();
  };
};

export default driveLink;
