/**
 * Keeping the window's lesson as a new file in Drive: what the teacher is asked first, and the making of it.
 */

import { fileNameFor, withoutLessonExtension } from '../../model';
import { ElsewhereError } from '../../ui/elsewhere';
import type { KeepNew, NewPlace } from '../../ui/elsewhere';
import { PickerError } from './choosing';
import { createOnce, hasFile } from './drive';
import type { Given } from './given';
import { keptToken } from './kept';
import type { LessonInDrive } from './lesson-in-drive';
import type { FolderNamed } from './link';
import { SAVE_AS, SAVE_TO_DRIVE, WORDS, failedWhileOn, madeNotKept, notKnownMade, sayOfDrive, saySaved, tell } from './telling';

/** How long, in milliseconds, Drive is given to say whether a folder has a file of a name, before the file is made without knowing. */
const LOOKED_WITHIN = 5000;

/** Asked before a second file of one name is made in a folder, whichever way it came to be made. */
const SAME_NAME = 'This folder already has a lesson of that name. Make another?';

/** A folder in Drive. It has no name here when Drive itself chose it, as with New > OpenPresent: Drive gives its ID, and at times its key. */
interface Folder extends FolderNamed {
  name?: string;
}

/**
 * Asks the teacher what a new file is to be called.
 *
 * @returns the file's name, as a lesson's, or `null` if they would not say
 */
export function askName(given: Given, question: string, offered: string): string | null {
  const typed = given.tab.ask(question, offered);
  return typed === null ? null : fileNameFor(withoutLessonExtension(typed));
}

/**
 * Whether a new file of this name is to be made in this folder. If the folder has one of that name the teacher
 * is asked. Drive not saying, or not in time, stops nothing: two files of one name do no harm, and a lesson
 * that could not be saved would.
 */
export async function mayMake(given: Given, name: string, folder: Folder, token: string): Promise<boolean> {
  const looked = await Promise.race([hasFile(name, folder, token, given.drive), new Promise<null>((tooLate) => setTimeout(() => tooLate(null), LOOKED_WITHIN))]);
  if (given.stopped()) return false;
  return !(looked?.kind === 'looked' && looked.has) || given.tab.confirm(SAME_NAME);
}

/** How a new file is made, by whichever way it was asked for, and what is said and done of it that is that way's own. */
interface Making {
  name: string;
  folder: Folder;
  /** Said while it is under way. */
  underWay: string;
  /** Has Drive make it. */
  make(bytes: Uint8Array): ReturnType<typeof createOnce>;
  /** Sends the page to Google for a new sign-in, to begin again when it is back: false if it does not go. */
  signIn(): Promise<boolean>;
  /** What the teacher is told when it was not made. */
  notMade(why: Exclude<Awaited<ReturnType<typeof createOnce>>, { kind: 'saved' }>): ElsewhereError;
}

/** A place in Drive that is yet to be made. */
export function newPlace(given: Given, lesson: LessonInDrive, making: Making): NewPlace {
  const { session, stopped } = given;
  const { name, folder } = making;
  return {
    name,
    make: async (bytes) => {
      sayOfDrive(session, making.underWay);
      const made = await making.make(bytes);
      // The page goes to Google, and the save is made anew when it is back. If it cannot go, the save has failed.
      if (made.kind === 'signed-out' && !stopped() && (await making.signIn())) return new Promise<never>(() => {});
      if (made.kind !== 'saved') throw making.notMade(made);
      // Turned off meanwhile, the add-on keeps no lesson. It still says how the save ended, since it said one was under way:
      // as words on where the lesson is kept, which stay while they are so. The file is no place of the session's, so the
      // lesson does not come to be kept in it.
      if (stopped()) throw new ElsewhereError(madeNotKept(made.file.name, folder.name), '', { of: { notKept: made.file } });
      const place = lesson.keptIn(made.file);
      return {
        place,
        // If another lesson is in the window by now, or the teacher has since saved this one somewhere else, the lesson
        // is not the file's, and the teacher is told that the file was made.
        after: (kept) => {
          if (!kept) return tell(session, WORDS.madeNotKept(place, folder.name));
          lesson.showOwnInAddress();
          saySaved(session, place, folder.name);
        },
      };
    },
  };
}

/**
 * Gives what asks the teacher where a lesson is to be kept as a new file in Drive: what to call it, and in
 * which folder. It is what Save asks of a lesson that is kept nowhere yet, and what File > Save to Google
 * Drive… asks of any. What comes of the asking is a place that is yet to be made. When it is made, and
 * whether the lesson is then kept in it, is the rule of saving's to say (`src/saving/rule.ts`): Save pressed
 * again meanwhile is not a second file, and a lesson the teacher has since saved elsewhere is not taken back.
 */
export function newFileInDrive(given: Given, lesson: LessonInDrive): KeepNew {
  const { session, tab, drive, choosing, stopped } = given;
  return async () => {
    try {
      const token = keptToken(tab);
      if (!token) {
        await lesson.signInThen('save');
        return null;
      }
      const name = askName(given, 'Save to Google Drive as:', session.name);
      if (name === null) return null;
      const folder = await choosing.chooseFolder(token, name);
      if (!folder || stopped()) return null;

      return newPlace(given, lesson, {
        name,
        folder,
        underWay: `Saving “${name}” to Google Drive…`,
        make: async (bytes) => {
          // Drive can take a while to say whether the folder has the name. Asked here, that is part of the one save under
          // way: the teacher is told of it, and Save pressed meanwhile waits its turn and asks for no second place.
          if (!(await mayMake(given, name, folder, token))) throw new ElsewhereError(`“${name}” was not saved to Google Drive.`, SAVE_AS);
          return createOnce(name, folder, bytes, token, drive);
        },
        signIn: () => lesson.signInThen('save'),
        notMade: (why) => {
          if (why.kind === 'not-known') return notKnownMade(given, name, folder.name, `${SAVE_TO_DRIVE} again.`);
          const because = why.kind === 'failed' ? why.message : why.kind === 'signed-out' ? 'Drive would not take the sign-in.' : 'Drive has no such folder for you now.';
          return new ElsewhereError(`“${name}” could not be saved to Google Drive: ${because}`, SAVE_AS);
        },
      });
    } catch (error) {
      // Turned off meanwhile, the add-on asks nothing and says nothing.
      if (stopped()) return null;
      // Told as a save that failed, so that a save that then works takes the words away: `Session`, which asked.
      if (error instanceof ElsewhereError) throw error;
      // To try again is to be asked by the add-on again, which is so only while it is on.
      if (error instanceof PickerError) throw failedWhileOn(given, error.message);
      console.error(error);
      throw new ElsewhereError('The lesson could not be saved to Google Drive.');
    }
  };
}
