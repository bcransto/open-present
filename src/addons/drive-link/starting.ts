/**
 * Drive's New > OpenPresent: a new lesson, begun as a file in the folder the teacher was in.
 *
 * It is the app's own beginning of a new lesson (`Host.beginNewLesson`), given a place in Drive to keep it: so
 * the lesson that was in the window is asked about and left as it is for the app's address with `?new`, and the
 * file is made by a save of the new lesson, as any new file is (`saving-new.ts`).
 */

import { blankLesson } from '../../model';
import { ElsewhereError } from '../../ui/elsewhere';
import { createOnce } from './drive';
import type { Given } from './given';
import { forgetToken, keptToken, newIn } from './kept';
import type { LessonInDrive } from './lesson-in-drive';
import type { FolderNamed } from './link';
import { askName, mayMake, newPlace } from './saving-new';
import { SAVE_AS, TRY_AGAIN } from './telling';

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

  await given.beginNewLesson(async () => {
    const name = askName(given, 'Name the new lesson:', blankLesson().lesson.title);
    if (name === null || !(await mayMake(given, name, folder, token))) return null;
    return newPlace(given, lesson, {
      name,
      folder,
      underWay: `Making “${name}” in Google Drive…`,
      make: (bytes) => createOnce(name, folder, bytes, token, drive),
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
        if (why.kind === 'not-known') return new ElsewhereError(`Google Drive did not say whether “${name}” was made. Look for it in the folder in Google Drive.`, `If it is not there, choose File > Save. ${SAVE_AS}`);
        if (why.kind === 'not-found') return new ElsewhereError(`“${name}” could not be made: Google Drive will not let OpenPresent use that folder.`, `Choose File > Save, and choose the folder in Google’s window. ${SAVE_AS}`);
        const because = why.kind === 'failed' ? why.message : justSignedIn ? 'Google signed you in, but Drive would not take it.' : 'Drive would not take the sign-in.';
        return new ElsewhereError(`“${name}” could not be made in Google Drive: ${because}`, TRY_AGAIN);
      },
    });
  });
}
