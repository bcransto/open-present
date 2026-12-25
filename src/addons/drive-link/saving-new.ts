/**
 * Saving the window's lesson as a new file in Drive.
 */

import { fileNameFor, withoutLessonExtension } from '../../model';
import { create } from './drive';
import type { Given } from './given';
import { keptToken } from './kept';
import type { Pressed } from '../../ui/written';
import type { LessonInDrive } from './lesson-in-drive';
import { SAVE_AS, say, saySaved } from './telling';
import { showInAddress } from './trip';

/**
 * Keeps the window's lesson as a new file in Drive, in a folder the teacher chooses, which is where it is kept from then on.
 */
export class SavingNew {
  readonly #given: Given;
  readonly #lesson: LessonInDrive;
  /** The making of a new file that is under way, with the press it is for. */
  #making: { pressed: Pressed; done: Promise<void> } | null = null;

  constructor(given: Given, lesson: LessonInDrive) {
    this.#given = given;
    this.#lesson = lesson;
  }

  /**
   * What Save does with a lesson that is kept nowhere yet: it is kept as a new file.
   *
   * Pressed again while that file is still being made, it is not a second new file with a second name. The
   * lesson is as good as kept in the file that is on its way, so this save waits for that file, and then goes
   * into it, as Save does for a lesson kept in Drive. If the file was not made after all, the teacher has been
   * told so, and nothing more is done.
   */
  save = async (): Promise<void> => {
    const { session } = this.#given;
    const making = this.#making;
    if (!making || !session.holds(making.pressed)) return this.asNew();
    const pressed = session.pressSave();
    await making.done;
    await this.#lesson.saveOnceMade(pressed);
  };

  /** What File > Save to Google Drive… does with any lesson: it is kept as a new file, under a name the teacher types. */
  asNew = (): Promise<void> => {
    // The save is of the lesson that is in the window now, though naming it and choosing a folder take a while.
    const pressed = this.#given.session.pressSave();
    const done = this.#make(pressed).finally(() => {
      if (this.#making?.done === done) this.#making = null;
    });
    this.#making = { pressed, done };
    return done;
  };

  async #make(pressed: Pressed): Promise<void> {
    const { session, tab, drive, choosing, stopped } = this.#given;
    const lesson = this.#lesson;
    if (session.refusesSaving()) return;
    try {
      const token = keptToken(tab);
      if (!token) return void (await lesson.signInThen('save'));
      const typed = tab.ask('Save to Google Drive as:', session.name);
      if (typed === null) return;
      const name = fileNameFor(withoutLessonExtension(typed));
      const folder = await choosing.chooseFolder(token, name);
      if (!folder || stopped()) return;

      const saving = session.toSaveAs(name, pressed);
      if (!saving) return;
      session.showNotice(`Saving “${name}” to Google Drive…`);
      const made = await create(name, folder.id, saving.bytes, token, drive);
      // Turned off meanwhile, the add-on sends the page nowhere. It still says how the save ended, since it said one was under way.
      if (made.kind === 'signed-out' && !stopped()) return void (await lesson.signInThen('save'));
      if (made.kind !== 'saved') {
        const why = made.kind === 'failed' ? made.message : made.kind === 'signed-out' ? 'Drive would not take the sign-in.' : 'Drive has no such folder for you now.';
        return session.tellSaveFailed(pressed, { message: `“${name}” could not be saved to Google Drive: ${why}`, advice: SAVE_AS });
      }
      // The file is the lesson's that was written. If another lesson is in the window by now, or the teacher has since saved this one
      // somewhere else, or the add-on was turned off, the lesson is not given the file, and the teacher is told that the file was made.
      const place = lesson.keptIn(made.file);
      if (stopped() || !session.keepSavedElsewhere(saving.written, place)) {
        session.showNotice(`“${made.file.name}” is in Google Drive, in “${folder.name}”, as it was when you pressed Save. The lesson in this window is not kept there.`);
        return;
      }
      showInAddress(tab, made.file.id);
      saySaved(session, place, folder.name);
    } catch (error) {
      say(session, error, 'The lesson could not be saved to Google Drive.');
    }
  }
}
