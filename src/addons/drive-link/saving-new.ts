/**
 * Saving the window's lesson as a new file in Drive.
 */

import { fileNameFor, withoutLessonExtension } from '../../model';
import { ElsewhereError } from '../../ui/elsewhere';
import { create } from './drive';
import type { Given } from './given';
import { keptToken } from './kept';
import type { LessonInDrive } from './lesson-in-drive';
import { SAVE_AS, say } from './telling';
import { showInAddress } from './trip';

/**
 * Saves the window's lesson as a new file in Drive, in a folder the teacher chooses, which is where it is kept from then on.
 * It is what Save does with a lesson that is kept nowhere yet, and what File > Save to Google Drive does with any.
 */
export async function saveAsNew(given: Given, lesson: LessonInDrive): Promise<void> {
  const { session, tab, drive, choosing, stopped } = given;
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

    const bytes = session.toSaveAs(name);
    if (!bytes) return;
    session.showNotice(`Saving “${name}” to Google Drive…`);
    const made = await create(name, folder.id, bytes, token, drive);
    if (stopped()) return;
    if (made.kind === 'signed-out') return void (await lesson.signInThen('save'));
    if (made.kind !== 'saved') {
      const why = made.kind === 'failed' ? made.message : 'Drive has no such folder for you now.';
      throw new ElsewhereError(`“${name}” could not be saved to Google Drive: ${why} ${SAVE_AS}`);
    }
    session.keepElsewhere(lesson.keptIn(made.file));
    session.markSavedElsewhere();
    showInAddress(tab, made.file.id);
    session.showNotice(`“${made.file.name}” is saved in Google Drive, in “${folder.name}”.`);
  } catch (error) {
    say(session, error, 'The lesson could not be saved to Google Drive.');
  }
}
