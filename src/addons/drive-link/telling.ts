/**
 * What the add-on tells the teacher in more than one of its pieces.
 */

import { NOT_OF_KEEPING } from '../../saving/rule';
import type { OfKeeping } from '../../saving/rule';
import { ElsewhereError } from '../../ui/elsewhere';
import type { Elsewhere } from '../../ui/elsewhere';
import { PickerError } from './choosing';
import type { Given, WindowLesson } from './given';

/** Where a lesson that could not be saved to Drive can always be kept. It ends each notice of a save that failed. */
export const SAVE_AS = 'File > Save As keeps the lesson in this window on this Mac.';

/**
 * What a teacher can do when a save did not happen because the sign-in did not work. The lesson is the Drive
 * file's still, with its changes, so Save can be pressed again.
 */
export const TRY_AGAIN = `Choose File > Save to try again. ${SAVE_AS}`;

/** What a teacher is told to try when Drive has no such file for the account signed in. The File menu has the item then: `LessonInDrive.offerSignInAgain`. */
export const SIGN_IN_AGAIN = 'If you signed in with an account other than your school one, choose File > Sign In to Google Again.';

/** How a lesson that was asked for and not opened can be opened. */
export const TO_OPEN = 'To open it, choose File > Open Linked Lesson, or open its link again.';

/** The File menu's item that saves a lesson as a new file in Drive, as the menu has it: a notice that names the item names it so. */
export const SAVE_TO_DRIVE = 'Save to Google Drive…';

/** What a teacher can do with a lesson whose Drive file is in the trash: it ends each notice that says so of a save. */
export const OUT_OF_TRASH = `choose File > ${SAVE_TO_DRIVE} to keep this lesson as a new file.`;

/**
 * Whom the add-on's words are said by, where they are so only while it is on: words that name its items in
 * the File menu, or say that it is doing something. As it is turned off it says it is there no longer, and
 * such words go (`Session.noLongerThere`).
 */
export const WHILE_ON = { addon: 'drive-link' };

/**
 * A save that failed, where what the teacher can do about it is in the File menu only while the add-on is on, or
 * is a Save that goes to Drive only then. That the save failed is so whether the add-on is on or off. So what
 * happened is still said once it is turned off, and only the advice gives way, to what the teacher can do then;
 * and a save that ends once it is off is told so from the first.
 *
 * @param message what happened, with nothing in it of what to do
 * @param advice what the teacher can do while the add-on is on
 */
export function failedWhileOn(given: Pick<Given, 'stopped'>, message: string, advice = ''): ElsewhereError {
  return given.stopped() ? new ElsewhereError(message, SAVE_AS) : new ElsewhereError(message, advice, { by: WHILE_ON, onceGone: SAVE_AS });
}

/**
 * Drive would not say whether it made a new file of the lesson, so that the teacher must look.
 *
 * @param folder what the folder is called, where that is known
 * @param toTry what makes the file, if it is not there
 */
export const notKnownMade = (given: Pick<Given, 'stopped'>, name: string, folder: string | undefined, toTry: string): ElsewhereError =>
  failedWhileOn(given, `Google Drive did not say whether “${name}” was made. Look for it in ${folder === undefined ? 'the folder' : `“${folder}”`} in Google Drive.`, `If it is not there, choose File > ${toTry} ${SAVE_AS}`);

/** Words for the teacher, with what they say of where the lesson is kept or of what Save will do with it. */
export interface Told {
  readonly text: string;
  readonly of: OfKeeping<object>;
  /** True for words that are also so only while the add-on is on. */
  readonly whileOn?: true;
}

/**
 * What the add-on tells the teacher of where a lesson is kept, or of what Save will do with it, in the notice
 * bar. Words of a save that failed are not here: those are an error's, and the rule of saving's to show. Each
 * is made here with what it says of that, so that the rule of saving takes it away when it is so no longer
 * (`src/saving/rule.ts`, P6), and so that the add-on's tests judge the words the teacher reads against what
 * was pressed and written (`tests/unit/addons/drive-link/words.test.ts`). A test of the code refuses words
 * said with such a claim that are not made here (`tests/unit/notices.test.ts`, which says what it can see).
 *
 * A place is the one the session keeps the lesson in: what `LessonInDrive.keptIn` gave.
 */
export const WORDS = {
  /** The lesson is kept in its Drive file, and all of it is saved there. */
  saved: (place: Elsewhere, folder?: string): Told => ({
    text: folder === undefined ? `“${place.name}” is saved in Google Drive.` : `“${place.name}” is saved in Google Drive, in “${folder}”.`,
    of: { kept: place },
  }),
  /** The lesson is kept in its Drive file, which holds it as it was before it was last changed. That some of it is not saved yet is so until the file holds it as it stands, or it is kept elsewhere. */
  savedAsSent: (place: Elsewhere, folder?: string): Told => ({
    text: `${folder === undefined ? `“${place.name}” is saved in Google Drive` : `“${place.name}” is saved in Google Drive, in “${folder}”,`} as it was when it was sent. What has changed since is not saved yet.`,
    of: { changedSince: place },
  }),
  /** The add-on was turned off, and the lesson is kept nowhere. */
  keptNoLonger: (name: string): Told => ({
    text: `“${name}” in this window is no longer kept in Google Drive. Its file in Drive is as it was last saved. Save will ask where to keep this lesson.`,
    of: { kept: null },
  }),
  /** A file was made of the lesson, and the lesson is not kept in it. The folder has no name here when it was Drive that chose it. */
  madeNotKept: (place: { readonly name: string }, folder?: string): Told => ({
    text: `“${place.name}” is in Google Drive,${folder === undefined ? '' : ` in “${folder}”,`} as it was when it was sent. The lesson in this window is not kept there.`,
    of: { notKept: place },
  }),
  /** A lesson that was asked for was not opened, over a lesson that is kept nowhere: what Save will do with the one in the window is said. */
  notOpenedOverKeptNowhere: (asked: string): Told => ({
    text: `“${asked}” was not opened. The lesson in this window is kept nowhere yet: Save will keep it as a new file. ${TO_OPEN}`,
    of: { kept: null },
    // They name the add-on's item in the File menu.
    whileOn: true,
  }),
  /** The lesson is its Drive file's, with work that was left behind and never saved there. The words do not say who left it: another window, or this one as it began a new lesson. */
  leftBehind: (place: Elsewhere): Told => ({
    text: `This is “${place.name}” with changes that were not saved, as it was left earlier. The file in Google Drive may be newer: Save will ask before replacing it.`,
    of: { notSavedIn: place },
  }),
  /** Save sent the page to Google, which signed no one in: the lesson is its Drive file's still, not saved there. */
  notSignedInSoNotSaved: (place: Elsewhere, error: string): Told => ({
    text: `You were not signed in to Google (${error}), so “${place.name}” was not saved. ${TRY_AGAIN}`,
    of: { notSavedIn: place },
  }),
};

/** How a save is ended that is to be told in such words, and not as one that failed. */
export const endedWith = (told: Told): ElsewhereError => new ElsewhereError(told.text, '', { of: told.of });

/** Tells the teacher something of where the lesson is kept, or of what Save will do with it. */
export function tell(session: WindowLesson, told: Told): void {
  session.showNotice(told.text, told.of, told.whileOn ? WHILE_ON : undefined);
}

/**
 * Tells the teacher something of Drive, of a lesson that was asked for, or of what the add-on is doing: words
 * that say nothing of where the lesson in the window is kept. They go when the add-on is turned off, since by
 * then whatever they speak of is over, and what they tell the teacher to choose is not in the menu.
 */
export function sayOfDrive(session: WindowLesson, text: string): void {
  session.showNotice(text, NOT_OF_KEEPING, WHILE_ON);
}

/**
 * Tells the teacher that a lesson is saved in Drive, with what is true of the lesson now. A save takes a
 * while, and the lesson can be changed meanwhile: what was saved is then the lesson as it was, and the window
 * still shows it as changed.
 *
 * @param place where the session keeps the lesson, which is the Drive file's
 * @param folder the folder it was made in, for a file that is new, where its name is known
 */
export function saySaved(session: WindowLesson, place: Elsewhere, folder?: string): void {
  tell(session, session.isDirty ? WORDS.savedAsSent(place, folder) : WORDS.saved(place, folder));
}

/** Tells the teacher of something that went wrong with Google's window, or with what followed it. */
export function say(session: WindowLesson, error: unknown, otherwise: string): void {
  const known = error instanceof PickerError || error instanceof ElsewhereError;
  if (!known) console.error(error);
  const text = known ? error.message : otherwise;
  sayOfDrive(session, error instanceof PickerError && error.advice ? `${text} ${error.advice}` : text);
}
