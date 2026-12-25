/**
 * What the add-on tells the teacher in more than one of its pieces.
 */

import { ElsewhereError } from '../../ui/elsewhere';
import type { Elsewhere } from '../../ui/elsewhere';
import { PickerError } from './choosing';
import type { WindowLesson } from './given';

/** Where a lesson that could not be saved to Drive can always be kept. It ends each notice of a save that failed. */
export const SAVE_AS = 'File > Save As keeps the lesson in this window on this Mac.';

/**
 * What a teacher can do when a save did not happen because the sign-in did not work. The lesson is the Drive
 * file's still, with its changes, so Save can be pressed again.
 */
export const TRY_AGAIN = `Choose File > Save to try again. ${SAVE_AS}`;

/** What a teacher is told to try when Drive has no such file for the account signed in. The File menu has the item then: `LessonInDrive.offerSignInAgain`. */
export const SIGN_IN_AGAIN = 'If you signed in with an account other than your school one, choose File > Sign In to Google Again.';

/** The File menu's item that saves a lesson as a new file in Drive, as the menu has it: a notice that names the item names it so. */
export const SAVE_TO_DRIVE = 'Save to Google Drive…';

/** What a teacher can do with a lesson whose Drive file is in the trash: it ends each notice that says so of a save. */
export const OUT_OF_TRASH = `choose File > ${SAVE_TO_DRIVE} to keep this lesson as a new file.`;

/**
 * What the teacher is told of where a lesson is kept. Each is said with what it says of that, so that the rule
 * of saving takes it away when it is so no longer (`src/saving/rule.ts`, P6). They are written here, once, so
 * that the tests of that rule judge the words the teacher reads.
 */
export const WORDS = {
  /** The lesson is kept in its Drive file, and all of it is saved there. */
  saved: (name: string, folder?: string): string => (folder === undefined ? `“${name}” is saved in Google Drive.` : `“${name}” is saved in Google Drive, in “${folder}”.`),
  /** The lesson is kept in its Drive file, which holds it as it was before it was last changed. */
  savedAsSent: (name: string, folder?: string): string =>
    `${folder === undefined ? `“${name}” is saved in Google Drive` : `“${name}” is saved in Google Drive, in “${folder}”,`} as it was when it was sent. What has changed since is not saved yet.`,
  /** The add-on was turned off, and the lesson is kept nowhere. */
  keptNoLonger: (name: string): string => `“${name}” in this window is no longer kept in Google Drive. Its file in Drive is as it was last saved. Save will ask where to keep this lesson.`,
  /** A file was made of the lesson, and the lesson is not kept in it. */
  madeNotKept: (name: string, folder: string): string => `“${name}” is in Google Drive, in “${folder}”, as it was when it was sent. The lesson in this window is not kept there.`,
};

/**
 * Tells the teacher that a lesson is saved in Drive, with what is true of the lesson now. A save takes a
 * while, and the lesson can be changed meanwhile: what was saved is then the lesson as it was, and the window
 * still shows it as changed.
 *
 * @param place where the session keeps the lesson, which is the Drive file's
 * @param folder the folder it was made in, for a file that is new
 */
export function saySaved(session: WindowLesson, place: Elsewhere, folder?: string): void {
  if (!session.isDirty) return session.showNotice(WORDS.saved(place.name, folder), { kept: place });
  // That some of it is not saved yet is so until the next save to the file.
  session.showNotice(WORDS.savedAsSent(place.name, folder), { saveTo: place });
}

/** Tells the teacher of something that went wrong with Google's window, or with what followed it. */
export function say(session: WindowLesson, error: unknown, otherwise: string): void {
  const known = error instanceof PickerError || error instanceof ElsewhereError;
  if (!known) console.error(error);
  session.showNotice(known ? (error as Error).message : otherwise);
}
