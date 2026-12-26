/**
 * Drive's New > OpenPresent: a new lesson, begun as a file in the folder the teacher was in.
 *
 * It is the app's own beginning of a new lesson (`Host.beginNewLesson`), given a place in Drive to keep it: so
 * the lesson that was in the window is asked about and left as it is for the app's address with `?new`, and the
 * file is made by a save of the new lesson, as any new file is (`saving-new.ts`).
 */

import { blankLesson } from '../../model';
import { createOnce } from './drive';
import type { Given } from './given';
import { forgetToken, keptToken, newIn } from './kept';
import type { LessonInDrive } from './lesson-in-drive';
import type { FolderNamed } from './link';
import { askName, mayMake, newPlace } from './saving-new';
import { SAVE_AS, TRY_AGAIN, WHILE_ON, failedWhileOn, notKnownMade, sayOfDrive } from './telling';

/**
 * Begins a new lesson in a folder in Drive, signing in first if need be: the page then goes to Google, with a
 * lesson that has changes stored first, and this is done when it is back.
 *
 * @param folder the folder, as Drive named it
 * @param justSignedIn whether the page is just back from Google, which it is then not sent to again
 */
export async function startInDrive(given: Given, lesson: LessonInDrive, folder: FolderNamed, justSignedIn: boolean): Promise<void> {
  const { session, tab, drive } = given;
  const token = keptToken(tab);
  if (!token) return void (await lesson.signInThen(newIn(folder)));

  let said = false;
  let begun = false;
  await given.beginNewLesson(async () => {
    const name = askName(given, 'Name the new lesson:', blankLesson().lesson.title);
    if (name === null) return null;
    const underWay = `Making “${name}” in Google Drive…`;
    // Drive can take a while to say whether the folder has the name, and the last lesson is in the window meanwhile.
    sayOfDrive(session, underWay);
    said = true;
    if (!(await mayMake(given, name, folder, token))) return null;
    return newPlace(given, lesson, {
      name,
      folder,
      underWay,
      make: (bytes) => {
        begun = true;
        return createOnce(name, folder, bytes, token, drive);
      },
      signIn: async () => {
        // A token just had from Google that does not work will not work the next time either.
        if (justSignedIn) {
          forgetToken(tab);
          return false;
        }
        // Something done in the new lesson meanwhile is kept: it is then a lesson to be saved, and no longer one to be begun.
        session.finishEditing();
        return lesson.signInThen(session.isDirty ? 'save' : newIn(folder));
      },
      notMade: (why) => {
        if (why.kind === 'not-known') return notKnownMade(given, name, undefined, 'Save.');
        if (why.kind === 'not-found') return failedWhileOn(given, `“${name}” could not be made: Google Drive will not let OpenPresent use that folder.`, `Choose File > Save, and choose the folder in Google’s window. ${SAVE_AS}`);
        const because = why.kind === 'failed' ? why.message : justSignedIn ? 'Google signed you in, but Drive would not take it.' : 'Drive would not take the sign-in.';
        return failedWhileOn(given, `“${name}” could not be made in Google Drive: ${because}`, TRY_AGAIN);
      },
    });
  });
  // A new lesson is saved as it begins. If none was begun, as with Cancel at the second question, nothing is being made.
  if (said && !begun) session.noLongerThere(WHILE_ON);
}
