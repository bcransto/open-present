/**
 * Saving the window's lesson as a new file in Drive.
 */

import { fileNameFor, withoutLessonExtension } from '../../model';
import { ElsewhereError } from '../../ui/elsewhere';
import { create } from './drive';
import type { Given } from './given';
import { keptToken } from './kept';
import type { LessonInDrive } from './lesson-in-drive';
import { SAVE_AS, say, saySaved } from './telling';
import { showInAddress } from './trip';

/**
 * Saves the window's lesson as a new file in Drive, in a folder the teacher chooses, which is where it is kept from then on.
 * It is what Save does with a lesson that is kept nowhere yet, and what File > Save to Google Drive does with any.
 */
export async function saveAsNew(given: Given, lesson: LessonInDrive): Promise<void> {
  const { session, tab, drive, choosing, stopped } = given;
  // The save is of the lesson that is in the window now, though naming it and choosing a folder take a while.
  const pressed = session.pressSave();
  session.finishEditing();
  if (session.refusesSaving()) return;
  const token = keptToken(tab);
  if (!token) return void (await lesson.signInThen('save'));
  try {
    const typed = tab.ask('Save to Google Drive as:', session.name);
    if (typed === null) return;
    const name = fileNameFor(withoutLessonExtension(typed));
    const folder = await choosing.chooseFolder(token, name);
    if (!folder || stopped()) return;

    const saving = session.toSaveAs(name, pressed);
    if (!saving) return;
    session.showNotice(`Saving “${name}” to Google Drive…`, 'a save');
    const made = await create(name, folder.id, saving.bytes, token, drive);
    // Turned off meanwhile, the add-on sends the page nowhere. It still says how the save ended, since it said one was under way.
    if (made.kind === 'signed-out' && !stopped()) return void (await lesson.signInThen('save'));
    if (made.kind !== 'saved') {
      const why = made.kind === 'failed' ? made.message : made.kind === 'signed-out' ? 'Drive would not take the sign-in.' : 'Drive has no such folder for you now.';
      throw new ElsewhereError(`“${name}” could not be saved to Google Drive: ${why} ${SAVE_AS}`);
    }
    // The file is the lesson's that was written. If another lesson is in the window by now, or the teacher has since saved this one
    // somewhere else, or the add-on was turned off, the lesson is not given the file, and the teacher is told that the file was made.
    if (stopped() || !session.keepSavedElsewhere(saving.written, lesson.keptIn(made.file))) {
      session.showNotice(`“${made.file.name}” is in Google Drive, in “${folder.name}”, as it was when you pressed Save. The lesson in this window is not kept there.`, 'a save');
      return;
    }
    showInAddress(tab, made.file.id);
    saySaved(session, made.file.name, folder.name);
  } catch (error) {
    say(session, error, 'The lesson could not be saved to Google Drive.', 'a save');
  }
}
