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
 * New > OpenPresent in Drive begins a new lesson as a file in the folder the teacher is in (`starting.ts`).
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
 * (`settings-place.ts`), which the Settings screen lets the teacher turn on.
 *
 * The work is in pieces, each given what it works with (`given.ts`) and each
 * with one job: what the tab keeps (`kept.ts`), the trip to Google and what
 * a page finds as it starts (`trip.ts`), the lesson while it is a Drive
 * file's, and saving it (`lesson-in-drive.ts`), opening (`opening.ts`),
 * saving as a new file (`saving-new.ts`), and beginning one (`starting.ts`). This file puts them together, and
 * does what the page was started for.
 */

import type { Addon } from '..';
import type { Fetch } from './drive';
import type { Given } from './given';
import { folderToStartIn, forgetTokenOfOld, keepAccount, keepToken } from './kept';
import { LessonInDrive } from './lesson-in-drive';
import { whenKeptElsewhere } from './lesson-watch.svelte';
import { Opening } from './opening';
import { chooseFolder, chooseLesson } from './picker';
import { newFileInDrive } from './saving-new';
import { settingsPlace } from './settings-place';
import { startInDrive } from './starting';
import { SAVE_TO_DRIVE, WHILE_ON, WORDS, sayOfDrive, tell } from './telling';
import { thisTab as tab } from './this-tab';
import { showInAddress, started } from './trip';

// The browser's own `fetch`, which breaks a request off when it is told to give it up.
const drive: Fetch = (url, init) => fetch(url, init as RequestInit);

const driveLink: Addon = ({ session, addFileMenuItem, addSettingsPlace, keepLesson, beginNewLesson }) => {
  let stopped = false;
  const given: Given = { session, keepLesson, beginNewLesson, addFileMenuItem, tab, drive, choosing: { chooseLesson, chooseFolder }, stopped: () => stopped };
  const lesson = new LessonInDrive(given);
  const opening = new Opening(given, lesson);
  const keepNew = newFileInDrive(given, lesson);

  const stopWatching = whenKeptElsewhere(session, () => {
    lesson.movedOn();
    // The window's lesson is now a Drive file's, so a lesson that waited to be opened waits no longer.
    if (lesson.file) opening.stopWaiting();
  });
  const settingsKept = addSettingsPlace(settingsPlace(tab, drive, () => lesson.signInThen('settings')));

  addFileMenuItem({ label: 'Open from Google Drive…', run: () => opening.chosen() });
  addFileMenuItem({ label: SAVE_TO_DRIVE, run: () => session.saveNew() });
  // Save gives a lesson that is kept nowhere yet to Drive. Save As keeps one on this Mac, as ever.
  session.offerToKeepNew(keepNew);

  forgetTokenOfOld(tab);

  const { returned, then, asked } = started(tab);
  // A lesson in the window that says it is a Drive file's is that file's again before anything else is done.
  lesson.takeUp();
  /** True if the lesson in the window is this Drive file's. */
  const has = (driveId: string): boolean => lesson.file?.id === driveId;
  /** The folder a new lesson was to be begun in once the page was back from Google. */
  const startIn = folderToStartIn(then);
  if (returned.kind === 'signed-in') {
    keepToken(tab, returned.token, returned.seconds);
    const { driveId, token } = returned;
    void (async () => {
      // Save sent the page to Google, and the page is back from that trip: the lesson is saved now, and at no other time.
      const saving = then === 'save-over' && lesson.saveAfterSigningIn(driveId);
      if (!saving && driveId && !has(driveId)) await opening.fromDrive(driveId, token, true);
      // The teacher is waiting to name the lesson, and not on the settings.
      if (startIn && !stopped) await startInDrive(given, lesson, startIn, true);
      if (stopped) return;
      // Signed in, the settings are matched, if this Mac keeps them in Drive; said as a notice when the teacher asked.
      const matched = await settingsKept.signedIn(then === 'settings');
      if (stopped) return;
      if (then === 'settings' && matched) sayOfDrive(session, matched);
      if (then === 'open') await opening.chosen();
      else if (then === 'save') session.saveNew();
    })();
  } else if (returned.kind === 'refused') {
    if (returned.driveId) lesson.offerSignInAgain(returned.driveId);
    // The lesson is the Drive file's still, with its changes, so Save can be pressed again: that is so only while it is.
    if (then === 'save-over' && has(returned.driveId) && session.elsewhere) tell(session, WORDS.notSignedInSoNotSaved(session.elsewhere, returned.error));
    else if (startIn) sayOfDrive(session, `You were not signed in to Google (${returned.error}), so no new lesson was made in Google Drive. To try again, choose it from New in Google Drive.`);
    else sayOfDrive(session, `You were not signed in to Google (${returned.error}), so Google Drive cannot be used.`);
  } else if (asked) {
    if (asked.kind === 'file') {
      // Drive says who chose the file, so that Google signs in that account where there are several.
      if (asked.account) keepAccount(tab, asked.account);
      showInAddress(tab, asked.id);
      if (!has(asked.id)) opening.start(asked.id);
    } else if (asked.kind === 'not-an-id') {
      sayOfDrive(session, `This link’s drive_id, “${asked.given}”, is not a Google Drive file’s ID.`);
    } else if (asked.kind === 'new') {
      if (asked.account) keepAccount(tab, asked.account);
      // Asked once: out of the address before anything else is done, so that neither a reload nor Back makes a second file.
      lesson.showOwnInAddress();
      void startInDrive(given, lesson, asked.folder, false);
    } else if (asked.kind === 'not-understood') {
      showInAddress(tab, null);
      sayOfDrive(session, 'Google Drive opened OpenPresent without saying which lesson to open.');
    }
  }

  return () => {
    // Turned off, the add-on keeps no lesson, and leaves nothing that names one's Drive file.
    lesson.letGo();
    stopped = true;
    // What it said that was so only while it was on goes: what it was doing is given up, and its items are out of the menu.
    session.noLongerThere(WHILE_ON);
    if (session.keepNew === keepNew) session.offerToKeepNew(null);
    stopWatching();
  };
};

export default driveLink;
