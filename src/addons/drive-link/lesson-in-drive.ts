/**
 * The lesson in the window, while it is kept in a Drive file: which file, saving over it, and going to Google
 * for a new sign-in without losing the lesson's changes.
 *
 * Before saving, Drive is asked whether the file has changed since it was opened here, and the teacher is
 * asked before someone else's saving is replaced.
 */

import { ElsewhereError } from '../../ui/elsewhere';
import type { Elsewhere } from '../../ui/elsewhere';
import { about, replace } from './drive';
import type { DriveFile, Refusal } from './drive';
import type { Given } from './given';
import { forgetToken, keepOpen, keptToken } from './kept';
import type { Then } from './kept';
import { SAVE_AS, notSavedYet } from './telling';
import { showInAddress, signIn } from './trip';

/** A Drive file, and what the session saves the lesson to it with. */
interface Open {
  file: DriveFile;
  elsewhere: Elsewhere;
}

export class LessonInDrive {
  readonly #given: Given;
  /** The lesson in the window, while it is kept in Drive. */
  #open: Open | null = null;

  /** The name of the Drive file the window's lesson is kept in, or `null` if it is kept in none. */
  get fileName(): string | null {
    return this.#open?.file.name ?? null;
  }

  constructor(given: Given) {
    this.#given = given;
  }

  /** Says the window's lesson is this Drive file's, and gives what the session is to save it with. */
  keptIn(file: DriveFile): Elsewhere {
    const elsewhere: Elsewhere = { name: file.name, save: (bytes) => this.#save(bytes, true) };
    this.#open = { file, elsewhere };
    keepOpen(this.#given.tab, { file });
    return elsewhere;
  }

  /**
   * Called whenever the window's lesson is kept somewhere else. A new lesson, or one opened or saved some other
   * way, is not the Drive file's any more.
   */
  movedOn(): void {
    const { session, tab, stopped } = this.#given;
    if (stopped() || !this.#open || session.elsewhere === this.#open.elsewhere) return;
    this.#open = null;
    keepOpen(tab, null);
    showInAddress(tab, null);
  }

  /**
   * Sends the page to Google from the File menu, with the lesson stored in the browser, to do what was asked when it is back.
   *
   * @returns false if the page stays, because the lesson's changes would be lost
   */
  async signInThen(then: Then): Promise<boolean> {
    const { session, tab, keepLesson } = this.#given;
    if (session.isDirty && !(await keepLesson())) {
      session.showNotice(`You need to sign in to Google, and this browser cannot hold “${session.name}” while you do. ${SAVE_AS}`);
      return false;
    }
    forgetToken(tab);
    // The lesson in the window, if it is Drive's, is Drive's still when the page is back.
    signIn(tab, this.#open?.file.id ?? '', false, then);
    return true;
  }

  /**
   * Saves the lesson that was on its way to Drive when the page went to Google. The page is back from that trip
   * and no other: `Then`.
   */
  async saveAfterSigningIn(): Promise<void> {
    const { session, stopped } = this.#given;
    const current = this.#open;
    if (!current) return;
    try {
      const bytes = session.toSaveAs(current.file.name);
      if (!bytes) return;
      await this.#save(bytes, false);
      if (stopped() || this.#open !== current) return;
      session.markSavedElsewhere();
      session.showNotice(`“${current.file.name}” is saved in Google Drive.`);
    } catch (error) {
      if (!(error instanceof ElsewhereError)) console.error(error);
      session.showNotice(error instanceof ElsewhereError ? error.message : `“${current.file.name}” could not be saved to Google Drive.`);
    }
  }

  /**
   * Saves the window's lesson over its Drive file.
   *
   * @param mayLeave whether the page may go to Google for a new token. It may not when it has just been.
   */
  async #save(bytes: Uint8Array, mayLeave: boolean): Promise<void> {
    const { tab, drive } = this.#given;
    const current = this.#open;
    if (!current) throw new ElsewhereError(`This lesson is no longer kept in Google Drive. ${SAVE_AS}`);
    const { name } = current.file;
    const signedOut = (): Promise<never> => {
      if (mayLeave) return this.#signInToSave(current);
      // The token is of no use, so the next Save goes to Google for another.
      forgetToken(tab);
      throw new ElsewhereError(`Google signed you in, but Drive would not take it, so ${notSavedYet(name)}`);
    };

    const token = keptToken(tab);
    if (!token) return signedOut();
    const now = await about(current.file.id, token, drive);
    if (now.kind === 'signed-out') return signedOut();
    if (now.kind !== 'file') throw notSaved(name, now);
    if (!now.file.canEdit) throw new ElsewhereError(`You may look at “${name}” in Google Drive, but not change it. ${SAVE_AS}`);
    const changed = now.file.revision !== current.file.revision;
    if (changed && !tab.confirm(`“${name}” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?`)) {
      throw new ElsewhereError(`“${name}” was not saved. ${SAVE_AS}`);
    }

    const saved = await replace(current.file, bytes, token, drive);
    if (saved.kind === 'signed-out') return signedOut();
    if (saved.kind !== 'saved') throw notSaved(name, saved);
    // The lesson may have been put somewhere else while it was sent.
    if (this.#open !== current) return;
    current.file = saved.file;
    keepOpen(tab, { file: saved.file });
  }

  /**
   * Sends the page to Google in the middle of saving, with the lesson stored in the browser, to be saved when it is back.
   * It never comes back from here: the page goes.
   */
  async #signInToSave(current: Open): Promise<never> {
    const { tab, keepLesson } = this.#given;
    if (!(await keepLesson())) {
      throw new ElsewhereError(`You need to sign in to Google again, and this browser cannot hold “${current.file.name}” while you do. ${SAVE_AS}`);
    }
    forgetToken(tab);
    signIn(tab, current.file.id, false, 'save-over');
    return new Promise<never>(() => {});
  }
}

/** What to tell the teacher when Drive would not save. */
function notSaved(name: string, why: Exclude<Refusal, { kind: 'signed-out' }>): ElsewhereError {
  return why.kind === 'not-found'
    ? new ElsewhereError(`“${name}” is no longer in Google Drive, or you may no longer open it. ${SAVE_AS}`)
    : new ElsewhereError(`“${name}” could not be saved to Google Drive: ${why.message} ${SAVE_AS}`);
}
