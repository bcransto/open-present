/**
 * What the add-on tells the teacher in more than one of its pieces.
 */

import { ElsewhereError } from '../../ui/elsewhere';
import { PickerError } from './choosing';
import type { WindowLesson } from './given';

/** Where a lesson that could not be saved to Drive can always be kept. It ends each notice of a save that failed. */
export const SAVE_AS = 'File > Save As keeps the lesson in this window on this Mac.';

/**
 * The end of a notice of a save that did not happen because the sign-in did not work. The lesson is the Drive
 * file's still, with its changes, so Save can be pressed again.
 */
export function notSavedYet(name: string): string {
  return `“${name}” was not saved. Choose File > Save to try again. ${SAVE_AS}`;
}

/** What a teacher is told to try when Drive has no such file for the account signed in. The File menu has the item then: `LessonInDrive.offerSignInAgain`. */
export const SIGN_IN_AGAIN = 'If you signed in with an account other than your school one, choose File > Sign In to Google Again.';

/** The File menu's item that saves a lesson as a new file in Drive, as the menu has it: a notice that names the item names it so. */
export const SAVE_TO_DRIVE = 'Save to Google Drive…';

/** What a teacher can do with a lesson whose Drive file is in the trash: it ends each notice that says so of a save. */
export const OUT_OF_TRASH = `choose File > ${SAVE_TO_DRIVE} to keep this lesson as a new file.`;

/**
 * Tells the teacher that a lesson is saved in Drive, with what is true of the lesson now. A save takes a
 * while, and the lesson can be changed meanwhile: what was saved is then the lesson as it was, and the window
 * still shows it as changed.
 *
 * @param folder the folder it was made in, for a file that is new
 */
export function saySaved(session: WindowLesson, fileName: string, folder?: string): void {
  const saved = folder === undefined ? `“${fileName}” is saved in Google Drive` : `“${fileName}” is saved in Google Drive, in “${folder}”,`;
  session.showNotice(session.isDirty ? `${saved} as it was when you pressed Save. What has changed since is not saved yet.` : `${saved.replace(/,$/, '')}.`, 'a save');
}

/**
 * Tells the teacher of something that went wrong with Google's window, or with what followed it.
 *
 * @param about `'a save'` when what went wrong was a save of the lesson
 */
export function say(session: WindowLesson, error: unknown, otherwise: string, about?: 'a save'): void {
  const known = error instanceof PickerError || error instanceof ElsewhereError;
  if (!known) console.error(error);
  session.showNotice(known ? (error as Error).message : otherwise, about);
}
