/**
 * The lesson in the window, while it is kept in a Drive file: which file, saving over it, and going to Google
 * for a new sign-in without losing the lesson's changes.
 *
 * Which file a lesson is kept in is said by the lesson itself, and by nothing else. The session keeps the
 * lesson in a place this makes for the file (`keptIn`), and what that place says is stored in the browser with
 * the lesson (`KeptElsewhere`). A lesson that comes back after a reload, or is taken up by another window,
 * says which Drive file it is the lesson of, as that file was when it was opened here, and is taken up as that
 * file's (`takeUp`). The page's address is not asked, nor anything a tab remembers. So a new lesson, or one
 * from another window, can never be taken for a Drive file's and saved over it.
 *
 * Before saving, Drive is asked whether the file has changed since it was opened here, and the teacher is
 * asked before someone else's saving is replaced.
 */

import { ElsewhereError } from '../../ui/elsewhere';
import type { Elsewhere, KeptElsewhere } from '../../ui/elsewhere';
import { about, replace } from './drive';
import type { DriveFile, Refusal } from './drive';
import type { Given } from './given';
import { forgetAccount, forgetToken, keptToken } from './kept';
import type { Then } from './kept';
import { OUT_OF_TRASH, SAVE_AS, SIGN_IN_AGAIN, notSavedYet } from './telling';
import { showInAddress, signIn } from './trip';

/** The name this add-on is listed under, which is what it signs a lesson it keeps with. */
const KEPT_BY = 'drive-link';

/** A Drive file, as Drive last said it is, and the place the session keeps the file's lesson in. */
interface Open {
  file: DriveFile;
  elsewhere: Elsewhere;
}

/** The Drive file a lesson says it is kept in, or `null` if it does not say so in this add-on's terms. */
export function fileSaid(kept: KeptElsewhere | null): DriveFile | null {
  if (kept?.by !== KEPT_BY) return null;
  const file = (kept.where as { file?: Partial<DriveFile> } | null)?.file;
  const whole = file && typeof file.id === 'string' && typeof file.name === 'string' && typeof file.mimeType === 'string';
  if (!whole) return null;
  return {
    id: file.id!,
    name: file.name!,
    mimeType: file.mimeType!,
    revision: typeof file.revision === 'string' ? file.revision : null,
    // Not known is taken for yes. The saving itself asks Drive.
    canEdit: file.canEdit !== false,
    // A file in the trash is not opened, so a lesson is not one's. The saving itself asks Drive.
    trashed: false,
  };
}

export class LessonInDrive {
  readonly #given: Given;
  /** Each place made for a Drive file. The window's lesson is a Drive file's while the session keeps it in one of them. */
  readonly #places = new WeakMap<Elsewhere, Open>();
  /** The Drive file's link is in the address for a lesson of this file. */
  #inAddress: Open | null = null;
  #offeredSignInAgain = false;

  constructor(given: Given) {
    this.#given = given;
  }

  /** The Drive file the lesson in the window is kept in, as Drive last said it is, or `null` if the lesson is no Drive file's. */
  get file(): DriveFile | null {
    return this.#open()?.file ?? null;
  }

  #open(): Open | null {
    const { elsewhere } = this.#given.session;
    return (elsewhere && this.#places.get(elsewhere)) ?? null;
  }

  /**
   * Makes the place the session is to keep a Drive file's lesson in. The lesson is the file's once the session
   * is given it, and for as long as the session keeps the lesson there.
   */
  keptIn(file: DriveFile): Elsewhere {
    const open: Open = {
      file,
      elsewhere: {
        name: file.name,
        // The file as Drive last said it is, which a saving brings up to date.
        get kept(): KeptElsewhere {
          return { by: KEPT_BY, where: { file: open.file } };
        },
        save: (bytes) => this.#save(open, bytes, true),
      },
    };
    this.#places.set(open.elsewhere, open);
    return open.elsewhere;
  }

  /**
   * Takes up the lesson in the window as its Drive file's, if the lesson says it is one's and nothing keeps it
   * yet: as the add-on starts in a window that was reloaded, came back from Google, or took up what another
   * window left. Drive is not asked. So the lesson is the file's from the moment the add-on is on, and there is
   * no time in which Save would take it for a lesson kept nowhere and offer to make a new file. It is the file
   * as it was opened, so a save asks Drive whether the file has changed since, and whether the teacher may
   * still save it, as any save does.
   */
  takeUp(): void {
    const { session } = this.#given;
    if (session.file || session.elsewhere) return;
    const file = fileSaid(session.keptElsewhere);
    if (!file) return;
    session.keepElsewhere(this.keptIn(file));
    this.#showInAddress();
  }

  /** Puts the link of the window's Drive file in the address, when a lesson becomes the file's. */
  #showInAddress(): void {
    const open = this.#open();
    if (!open) return;
    showInAddress(this.#given.tab, open.file.id);
    this.#inAddress = open;
  }

  /**
   * Called whenever the window's lesson is kept somewhere else. The address names a lesson's Drive file while
   * the lesson is in the window, and no longer once a new lesson, or one opened or saved some other way, is.
   */
  movedOn(): void {
    const { tab, stopped } = this.#given;
    if (stopped()) return;
    const open = this.#open();
    if (open) return this.#showInAddress();
    if (this.#inAddress) showInAddress(tab, null);
    this.#inAddress = null;
  }

  /**
   * For when the add-on is turned off: it keeps the window's lesson no longer, and the address does not name
   * the file. The lesson still says which file it is, so the add-on takes it up when it is next on.
   */
  letGo(): void {
    const { session, tab } = this.#given;
    const open = this.#open();
    if (!open) return;
    session.leaveElsewhere(open.elsewhere);
    showInAddress(tab, null);
    this.#inAddress = null;
  }

  /**
   * Sends the page to Google to sign in, to come back for a file. A lesson with changes is stored in the
   * browser first, so that it is in the window when the page is back.
   *
   * @param driveId the file to come back for, or `''` for none
   * @param then what the teacher asked for, to be done once the page is back
   * @returns false if the page stays, because the lesson's changes would be lost
   */
  async leaveToSignIn(driveId: string, then?: Then): Promise<boolean> {
    const { session, tab, keepLesson } = this.#given;
    if (session.isDirty && !(await keepLesson())) {
      session.showNotice(`You need to sign in to Google, and this browser cannot hold “${session.name}” while you do. ${SAVE_AS}`);
      return false;
    }
    forgetToken(tab);
    signIn(tab, driveId, false, then);
    return true;
  }

  /**
   * Offers to sign in again, choosing the account, for a teacher whose account cannot see a file: Drive says it
   * has no such file, as a lesson is opened or as one is saved. The item is put in the File menu once. A lesson
   * with changes is stored before the page goes, and says for itself whose it is, so it is in the window, the
   * file's still, when the page is back.
   */
  offerSignInAgain(driveId: string): void {
    const { session, tab, keepLesson, addFileMenuItem } = this.#given;
    if (this.#offeredSignInAgain) return;
    this.#offeredSignInAgain = true;
    addFileMenuItem({
      label: 'Sign In to Google Again',
      run: async () => {
        if (session.isDirty && !(await keepLesson()) && !tab.confirm(`“${session.name}” has changes that are not saved, and will be lost.\n\nSign in again?`)) return;
        forgetToken(tab);
        forgetAccount(tab);
        signIn(tab, driveId, true);
      },
    });
  }

  /** Sends the page to Google from the File menu or the Settings screen, to do what was asked when it is back. */
  signInThen(then: Then): Promise<boolean> {
    // The lesson in the window, if it is Drive's, is Drive's still when the page is back: it says so itself.
    return this.leaveToSignIn(this.file?.id ?? '', then);
  }

  /**
   * Saves the lesson that was on its way to Drive when the page went to Google. The page is back from that trip
   * and no other: `Then`.
   */
  async saveAfterSigningIn(): Promise<void> {
    const { session, stopped } = this.#given;
    const open = this.#open();
    if (!open) return;
    try {
      const saving = session.toSaveAs(open.file.name);
      if (!saving) return;
      await this.#save(open, saving.bytes, false);
      // Nothing is said of a lesson that is no longer in the window, or no longer kept in the file.
      if (stopped() || !session.markSavedElsewhere(saving.written, open.elsewhere)) return;
      session.showNotice(`“${open.file.name}” is saved in Google Drive.`);
    } catch (error) {
      if (!(error instanceof ElsewhereError)) console.error(error);
      session.showNotice(error instanceof ElsewhereError ? error.message : `“${open.file.name}” could not be saved to Google Drive.`);
    }
  }

  /**
   * Saves a lesson over its Drive file.
   *
   * @param open the file, and the place the lesson was kept in when the saving was asked for
   * @param mayLeave whether the page may go to Google for a new token. It may not when it has just been.
   */
  async #save(open: Open, bytes: Uint8Array, mayLeave: boolean): Promise<void> {
    const { tab, drive } = this.#given;
    if (this.#open() !== open) throw new ElsewhereError(`This lesson is no longer kept in Google Drive. ${SAVE_AS}`);
    const { name } = open.file;
    const signedOut = (): Promise<never> => {
      if (mayLeave) return this.#signInToSave(open);
      // The token is of no use, so the next Save goes to Google for another.
      forgetToken(tab);
      throw new ElsewhereError(`Google signed you in, but Drive would not take it, so ${notSavedYet(name)}`);
    };

    const token = keptToken(tab);
    if (!token) return signedOut();
    const now = await about(open.file.id, token, drive);
    if (now.kind === 'signed-out') return signedOut();
    if (now.kind !== 'file') throw this.#notSaved(open, now);
    if (!now.file.canEdit) throw new ElsewhereError(`You may look at “${name}” in Google Drive, but not change it. ${SAVE_AS}`);
    // Drive would take the saving, and the lesson would be in a file the teacher threw away, where they would not look for it.
    if (now.file.trashed) {
      throw new ElsewhereError(`“${name}” is in the trash in Google Drive, so it was not saved. Restore it in Drive and save again, or ${OUT_OF_TRASH}`);
    }
    const changed = now.file.revision !== open.file.revision;
    if (changed && !tab.confirm(`“${name}” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?`)) {
      throw new ElsewhereError(`“${name}” was not saved. ${SAVE_AS}`);
    }

    const saved = await replace(open.file, bytes, token, drive);
    if (saved.kind === 'signed-out') return signedOut();
    if (saved.kind !== 'saved') throw this.#notSaved(open, saved);
    // The file as Drive has it now, which is what the lesson is next saved over, and what is stored of it says.
    open.file = saved.file;
    // Thrown away between Drive saying it was not and the saving reaching it: the lesson is not to be called saved.
    if (saved.file.trashed) {
      throw new ElsewhereError(`“${name}” was put in the trash in Google Drive as it was saved, so the lesson was saved into a file in the trash. Restore it in Drive, or ${OUT_OF_TRASH}`);
    }
  }

  /**
   * Sends the page to Google in the middle of saving, with the lesson stored in the browser, to be saved when it is back.
   * It never comes back from here: the page goes.
   */
  async #signInToSave(open: Open): Promise<never> {
    const { tab, keepLesson } = this.#given;
    if (!(await keepLesson())) {
      throw new ElsewhereError(`You need to sign in to Google again, and this browser cannot hold “${open.file.name}” while you do. ${SAVE_AS}`);
    }
    forgetToken(tab);
    signIn(tab, open.file.id, false, 'save-over');
    return new Promise<never>(() => {});
  }

  /**
   * What to tell the teacher when Drive would not save. Where Drive says it has no such file, the account
   * signed in may be one that cannot see it, so signing in again is offered, as it is when a lesson is opened.
   */
  #notSaved(open: Open, why: Exclude<Refusal, { kind: 'signed-out' }>): ElsewhereError {
    const { name } = open.file;
    if (why.kind !== 'not-found') return new ElsewhereError(`“${name}” could not be saved to Google Drive: ${why.message} ${SAVE_AS}`);
    this.offerSignInAgain(open.file.id);
    return new ElsewhereError(`“${name}” is no longer in Google Drive, or you may no longer open it. ${SIGN_IN_AGAIN} ${SAVE_AS}`);
  }
}
