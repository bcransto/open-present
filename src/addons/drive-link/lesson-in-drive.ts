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
import { about, contentHash, replace } from './drive';
import type { DriveFile, Refusal } from './drive';
import type { Pressed } from '../../ui/written';
import type { Given } from './given';
import { forgetAccount, forgetToken, keptToken } from './kept';
import type { Then } from './kept';
import { fileSaid, saying, sentSaid } from './said';
import { OUT_OF_TRASH, SAVE_AS, SIGN_IN_AGAIN, TRY_AGAIN, saySaved } from './telling';
import { showInAddress, signIn } from './trip';

/** A Drive file, as Drive last said it is, and the place the session keeps the file's lesson in. */
interface Open {
  file: DriveFile;
  elsewhere: Elsewhere;
  /**
   * What tells the bytes last sent to the file in a save that has not been answered: one on its way, one Drive
   * did not answer, or one that failed on the way. Drive may have taken it all the same. If the file is next
   * found changed, and holds just this, the change is this window's own. It is stored with the lesson
   * (`sentSaid`), so that it is still known after a reload.
   */
  sent: string | null;
}

export class LessonInDrive {
  readonly #given: Given;
  /** Each place made for a Drive file. The window's lesson is a Drive file's while the session keeps it in one of them. */
  readonly #places = new WeakMap<Elsewhere, Open>();
  /** The Drive file's link is in the address for a lesson of this file. */
  #inAddress: Open | null = null;
  /** The file Sign In to Google Again comes back for, once the item has been offered. */
  #signInAgainFor: string | null = null;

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
   *
   * @param sent what the lesson says was last sent to the file and not answered, for a lesson that came back saying so
   */
  keptIn(file: DriveFile, sent: string | null = null): Elsewhere {
    const open: Open = {
      file,
      sent,
      elsewhere: {
        name: file.name,
        // The file as Drive last said it is, which a saving brings up to date, and what was sent to it and not answered.
        get kept(): KeptElsewhere {
          return saying(open.file, open.sent);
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
    session.keepElsewhere(this.keptIn(file, sentSaid(session.keptElsewhere)));
    this.#show(this.#open());
    // Work that another window left is not what the teacher did here, and Drive may have moved on since: they are told what it is.
    if (session.leftByAnotherWindow) {
      session.showNotice(`This is “${file.name}” with changes that were not saved, as another window left it. The file in Google Drive may be newer: Save will ask before replacing it.`);
    }
  }

  /**
   * Has the address name a Drive file's lesson, or none, and notes whose link the address then holds. Nothing
   * else here writes the address, so what is noted is always so.
   */
  #show(open: Open | null): void {
    showInAddress(this.#given.tab, open?.file.id ?? null);
    this.#inAddress = open;
  }

  /**
   * Has the address say what the lesson in the window is: its Drive file's link, or none if it is no Drive
   * file's. For when a link asked for another lesson and that lesson was not opened: the address is then the
   * window's own lesson's again, and a reload asks for nothing else.
   */
  showOwnInAddress(): void {
    this.#show(this.#open());
  }

  /**
   * Called whenever the window's lesson is kept somewhere else. The address names a lesson's Drive file while
   * the lesson is in the window, and no longer once a new lesson, or one opened or saved some other way, is.
   */
  movedOn(): void {
    if (this.#given.stopped()) return;
    const open = this.#open();
    // A link in the address that was never this window's lesson's, as one that waits to be opened, is left there.
    if (open || this.#inAddress) this.#show(open);
  }

  /**
   * For when the add-on is turned off: it keeps the window's lesson no longer, and the address does not name
   * the file. The lesson still says which file it is, so the add-on takes it up when it is next on.
   */
  letGo(): void {
    const open = this.#open();
    if (!open) return;
    this.#given.session.leaveElsewhere(open.elsewhere);
    this.#show(null);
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
   * has no such file, as a lesson is opened or as one is saved. The item is put in the File menu once. It signs
   * in again for the lesson the teacher has in hand when they choose it: the Drive file of the lesson in the
   * window, or, where the window has no Drive file's lesson, the file the item was last offered for, which is
   * one that could not be opened. A lesson with changes is stored before the page goes, and says for itself
   * whose it is, so it is in the window, the file's still, when the page is back.
   */
  offerSignInAgain(driveId: string): void {
    const { session, tab, keepLesson, addFileMenuItem } = this.#given;
    const offered = this.#signInAgainFor !== null;
    this.#signInAgainFor = driveId;
    if (offered) return;
    addFileMenuItem({
      label: 'Sign In to Google Again',
      run: async () => {
        if (session.isDirty && !(await keepLesson()) && !tab.confirm(`“${session.name}” has changes that are not saved, and will be lost.\n\nSign in again?`)) return;
        forgetToken(tab);
        forgetAccount(tab);
        signIn(tab, this.file?.id ?? this.#signInAgainFor!, true);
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
  saveAfterSigningIn(): Promise<void> {
    // The page is back from the trip that Save sent it on: the save is of the lesson that came back with it.
    return this.#saveFor(this.#given.session.pressSave(), { mayLeave: false, says: true });
  }

  /**
   * Saves the lesson into its Drive file for a press of Save that came while that file was still being made,
   * when the lesson was kept nowhere: `SavingNew`. It says nothing when it has saved, as Save on a lesson kept
   * in Drive says nothing. A lesson that is no Drive file's after all is left alone.
   */
  saveOnceMade(pressed: Pressed): Promise<void> {
    return this.#saveFor(pressed, { mayLeave: true, says: false });
  }

  /**
   * Saves the window's lesson over its Drive file for a press of Save, where the app's own Save does not make
   * the save itself.
   *
   * @param how whether the page may go to Google for a new token, and whether the teacher is told when it is saved
   */
  #saveFor(pressed: Pressed, how: { mayLeave: boolean; says: boolean }): Promise<void> {
    const { session, stopped } = this.#given;
    // The file is that of the lesson in the window, so the press must be for that lesson: a press for one that has left has no file here.
    const open = session.holds(pressed) ? this.#open() : null;
    if (!open) return Promise.resolve();
    // In its turn among the saves to the file, as a save the teacher presses for is.
    return session.saveInTurn(open.elsewhere, pressed, async () => {
      try {
        const saving = session.toSaveAs(open.file.name, pressed);
        if (!saving) return;
        await this.#save(open, saving.bytes, how.mayLeave);
        // Nothing is said of a lesson that is no longer in the window, or no longer kept in the file.
        if (stopped() || !session.markSavedElsewhere(saving.written, open.elsewhere) || !how.says) return;
        saySaved(session, open.elsewhere);
      } catch (error) {
        if (!(error instanceof ElsewhereError)) console.error(error);
        session.tellSaveFailed(pressed, error instanceof ElsewhereError ? error : { message: `“${open.file.name}” could not be saved to Google Drive.` }, open.elsewhere);
      }
    });
  }

  /**
   * Saves a lesson over its Drive file.
   *
   * @param open the file, and the place the lesson was kept in when the saving was asked for
   * @param mayLeave whether the page may go to Google for a new token. It may not when it has just been.
   */
  async #save(open: Open, bytes: Uint8Array, mayLeave: boolean): Promise<void> {
    const { tab, drive, keepLesson } = this.#given;
    // The session drops a save to a place the lesson has since been taken from. This is for anything else that asks the place to save.
    if (this.#open() !== open) throw new ElsewhereError('This lesson is no longer kept in Google Drive.', SAVE_AS);
    const { name } = open.file;
    const signedOut = (): Promise<never> => {
      if (mayLeave) return this.#signInToSave(open);
      // The token is of no use, so the next Save goes to Google for another.
      forgetToken(tab);
      throw new ElsewhereError(`Google signed you in, but Drive would not take it, so “${name}” was not saved.`, TRY_AGAIN);
    };

    const token = keptToken(tab);
    if (!token) return signedOut();
    const now = await about(open.file.id, token, drive);
    if (now.kind === 'signed-out') return signedOut();
    if (now.kind !== 'file') throw this.#notSaved(open, now);
    if (!now.file.canEdit) throw new ElsewhereError(`You may look at “${name}” in Google Drive, but not change it.`, SAVE_AS);
    // Drive would take the saving, and the lesson would be in a file the teacher threw away, where they would not look for it.
    if (now.file.trashed) {
      throw new ElsewhereError(`“${name}” is in the trash in Google Drive, so it was not saved.`, `Restore it in Drive and save again, or ${OUT_OF_TRASH}`);
    }
    // A save of this window's that was not answered may have reached Drive all the same. The file is then changed,
    // and holds exactly what this window sent: that is no one else's saving, and nothing is asked about it.
    if (open.sent !== null && now.file.sha256 === open.sent) open.file = now.file;
    const changed = now.file.revision !== open.file.revision;
    if (changed && !tab.confirm(`“${name}” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?`)) {
      throw new ElsewhereError(`“${name}” was not saved.`, SAVE_AS);
    }

    // What is about to be sent is stored with the lesson first. If the window goes while the file is on its way,
    // the lesson that comes back says what it sent. A browser that cannot store it sends all the same.
    open.sent = await contentHash(bytes);
    await keepLesson();
    const saved = await replace(open.file, bytes, token, drive);
    if (saved.kind === 'signed-out') return signedOut();
    // Answered, the save is known for what it was. Not answered, or not reached, Drive may yet have the file as it was sent.
    if (saved.kind !== 'failed') open.sent = null;
    if (saved.kind !== 'saved') throw this.#notSaved(open, saved);
    // The file as Drive has it now, which is what the lesson is next saved over, and what is stored of it says.
    open.file = saved.file;
    // Thrown away between Drive saying it was not and the saving reaching it: the lesson is not to be called saved.
    if (saved.file.trashed) {
      throw new ElsewhereError(`“${name}” was put in the trash in Google Drive as it was saved, so the lesson was saved into a file in the trash.`, `Restore it in Drive, or ${OUT_OF_TRASH}`);
    }
  }

  /**
   * Sends the page to Google in the middle of saving, with the lesson stored in the browser, to be saved when it is back.
   * It never comes back from here: the page goes.
   */
  async #signInToSave(open: Open): Promise<never> {
    const { tab, keepLesson } = this.#given;
    if (!(await keepLesson())) {
      throw new ElsewhereError(`You need to sign in to Google again, and this browser cannot hold “${open.file.name}” while you do.`, SAVE_AS);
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
    if (why.kind !== 'not-found') return new ElsewhereError(`“${name}” could not be saved to Google Drive: ${why.message}`, SAVE_AS);
    this.offerSignInAgain(open.file.id);
    return new ElsewhereError(`“${name}” is no longer in Google Drive, or you may no longer open it.`, `${SIGN_IN_AGAIN} ${SAVE_AS}`);
  }
}
