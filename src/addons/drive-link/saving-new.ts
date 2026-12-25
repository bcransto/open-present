/**
 * Keeping the window's lesson as a new file in Drive.
 */

import { NOT_OF_KEEPING } from '../../saving/rule';
import { fileNameFor, withoutLessonExtension } from '../../model';
import { ElsewhereError } from '../../ui/elsewhere';
import type { KeepNew } from '../../ui/elsewhere';
import { PickerError } from './choosing';
import { create } from './drive';
import type { Given } from './given';
import { keptToken } from './kept';
import type { LessonInDrive } from './lesson-in-drive';
import { SAVE_AS, WORDS, madeNotKept, saySaved, tell } from './telling';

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
      const typed = tab.ask('Save to Google Drive as:', session.name);
      if (typed === null) return null;
      const name = fileNameFor(withoutLessonExtension(typed));
      const folder = await choosing.chooseFolder(token, name);
      if (!folder || stopped()) return null;

      return {
        name,
        make: async (bytes) => {
          session.showNotice(`Saving “${name}” to Google Drive…`, NOT_OF_KEEPING);
          const made = await create(name, folder.id, bytes, token, drive);
          // The page goes to Google, and the save is made anew when it is back. If it cannot go, the save has failed.
          if (made.kind === 'signed-out' && !stopped() && (await lesson.signInThen('save'))) return new Promise<never>(() => {});
          if (made.kind !== 'saved') {
            const why = made.kind === 'failed' ? made.message : made.kind === 'signed-out' ? 'Drive would not take the sign-in.' : 'Drive has no such folder for you now.';
            throw new ElsewhereError(`“${name}” could not be saved to Google Drive: ${why}`, SAVE_AS);
          }
          // Turned off meanwhile, the add-on keeps no lesson. It still says how the save ended, since it said one was under way.
          // These are words of a save that did not keep the lesson, which the rule of saving shows and takes away. The lesson
          // cannot come to be kept in that file while they show: nothing keeps a lesson in Drive with the add-on off.
          if (stopped()) throw new ElsewhereError(madeNotKept(made.file.name, folder.name));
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
    } catch (error) {
      // Turned off meanwhile, the add-on asks nothing and says nothing.
      if (stopped()) return null;
      // Told as a save that failed, so that a save that then works takes the words away: `Session`, which asked.
      if (error instanceof ElsewhereError) throw error;
      if (error instanceof PickerError) throw new ElsewhereError(error.message);
      console.error(error);
      throw new ElsewhereError('The lesson could not be saved to Google Drive.');
    }
  };
}
