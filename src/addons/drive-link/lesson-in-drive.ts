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
import type { Elsewhere, KeptElsewhere, Saved } from '../../ui/elsewhere';
import { about, contentHash, replace } from './drive';
import type { DriveFile, Refusal } from './drive';
import type { Given } from './given';
import { forgetAccount, forgetToken, keptToken } from './kept';
import type { Then } from './kept';
import { fileSaid, saying, sentSaid } from './said';
import { OUT_OF_TRASH, SAVE_AS, SIGN_IN_AGAIN, TRY_AGAIN, WORDS, failedWhileOn, sayOfDrive, saySaved, tell } from './telling';
import { showInAddress, signIn } from './trip';

/** How long, in milliseconds, the browser is given to store the lesson, whatever is waiting for it to be stored: `#stored`. */
const STORED_WITHIN = 5000;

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
  /** The place made for each Drive file, by the file's ID: one file is one place, however often it is opened. */
  readonly #byId = new Map<string, Open>();
  /** The Drive file's link is in the address for a lesson of this file. */
  #inAddress: Open | null = null;
  /** True while the save that the page came back from Google for is being asked for: see `saveAfterSigningIn`. */
  #backFromGoogle = false;
  /** The file Sign In to Google Again comes back for, once the item has been offered. */
  #signInAgainFor: string | null = null;

  constructor(given: Given) {
    this.#given = given;
  }

  /**
   * Stores the window's lesson in the browser, and says whether it is stored. The browser is given a few
   * seconds and no more: storage that has not answered by then has not stored the lesson, as far as anything
   * here can count on. Every storing in this file is this one, so nothing that waits for the lesson to be
   * stored, a save least of all, waits for ever on a browser whose storage never answers.
   */
  #stored(): Promise<boolean> {
    return Promise.race([this.#given.keepLesson(), new Promise<boolean>((tooLate) => setTimeout(() => tooLate(false), STORED_WITHIN))]);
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
    // The same file again is the same place, so that the saves to it take turns whichever lesson they are of
    // (`src/saving/rule.ts`, P7). It is as Drive now says it is.
    const known = this.#byId.get(file.id);
    if (known) {
      known.file = file;
      known.sent = sent ?? known.sent;
      return known.elsewhere;
    }
    const open: Open = {
      file,
      sent,
      elsewhere: {
        get name(): string {
          return open.file.name;
        },
        // The file as Drive last said it is, which a saving brings up to date, and what was sent to it and not answered.
        get kept(): KeptElsewhere {
          return saying(open.file, open.sent);
        },
        save: (bytes) => this.#saveOver(open, bytes),
      },
    };
    this.#places.set(open.elsewhere, open);
    this.#byId.set(file.id, open);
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
    const place = this.keptIn(file, sentSaid(session.keptElsewhere));
    session.keepElsewhere(place);
    this.#show(this.#open());
    // Work that was left behind is not what the teacher was last doing, and Drive may have moved on since: they are told what it is.
    if (session.leftBehind) tell(session, WORDS.leftBehind(place));
  }

  /**
   * Has the address name a Drive file's lesson, or none, and notes whose link the address then holds. Nothing
   * else in this file writes the address, so what is noted is so of whatever this file last put there. A link
   * that the add-on's starting puts there for a lesson that waits is not this file's, and is left alone: `movedOn`.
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
   * For when the add-on is turned off: it keeps the window's lesson no longer, and the address names no Drive
   * file, whether the lesson's or one that was still to be opened: loaded again at such an address, the page
   * would turn the add-on on. The lesson still says which file it is, so the add-on takes it up when it is next on.
   */
  letGo(): void {
    const open = this.#open();
    this.#show(null);
    if (!open) return;
    const { session } = this.#given;
    const { name } = session;
    session.leaveElsewhere(open.elsewhere);
    // The lesson is marked Edited from here, though nothing in it changed. The teacher is told why, and that nothing is lost.
    tell(session, WORDS.keptNoLonger(name));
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
    const { session, tab, stopped } = this.#given;
    const held = !session.isDirty || (await this.#stored());
    // Turned off while the lesson was being stored, the add-on sends the page nowhere and says nothing.
    if (stopped()) return false;
    if (!held) {
      sayOfDrive(session, `You need to sign in to Google, and this browser cannot hold “${session.name}” while you do. ${SAVE_AS}`);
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
    const { session, tab, addFileMenuItem, stopped } = this.#given;
    const offered = this.#signInAgainFor !== null;
    this.#signInAgainFor = driveId;
    if (offered) return;
    addFileMenuItem({
      label: 'Sign In to Google Again',
      run: async () => {
        const held = !session.isDirty || (await this.#stored());
        // Turned off while the lesson was being stored, the add-on asks nothing and sends the page nowhere.
        if (stopped()) return;
        if (!held && !tab.confirm(`“${session.name}” has changes that are not saved, and will be lost.\n\nSign in again?`)) return;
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
   * and no other: `Then`. It is Save pressed again, for the lesson that came back with the page, and only if
   * that lesson is the file's that Save was pressed for: nothing else is ever saved unasked. This once the
   * teacher is told when it is saved, and the page does not go to Google a second time.
   *
   * @param driveId the file the page went to Google for
   * @returns false, with nothing done, if the lesson in the window is not that file's
   */
  saveAfterSigningIn(driveId: string): boolean {
    if (this.file?.id !== driveId) return false;
    this.#backFromGoogle = true;
    this.#given.session.save();
    this.#backFromGoogle = false;
    return true;
  }

  /** Saves a lesson over its Drive file, as the place the session keeps it in is asked to: `Elsewhere.save`. */
  async #saveOver(open: Open, bytes: Uint8Array): Promise<Saved | void> {
    // Read before anything is waited for: it is so only of the save that `saveAfterSigningIn` has just asked for.
    const back = this.#backFromGoogle;
    await this.#save(open, bytes, !back);
    // Nothing is said of a lesson that is no longer in the window, or no longer kept in the file, as when the add-on was turned off meanwhile.
    if (back) return (kept) => void (kept && saySaved(this.#given.session, open.elsewhere));
  }

  /**
   * Saves a lesson over its Drive file.
   *
   * @param open the file, and the place the lesson was kept in when the saving was asked for
   * @param mayLeave whether the page may go to Google for a new token. It may not when it has just been.
   */
  async #save(open: Open, bytes: Uint8Array, mayLeave: boolean): Promise<void> {
    const { tab, drive, stopped } = this.#given;
    // The session drops a save to a place the lesson has since been taken from. This is for anything else that asks the place to save.
    if (this.#open() !== open) throw new ElsewhereError('This lesson is no longer kept in Google Drive.', SAVE_AS);
    const { name } = open.file;
    const signedOut = (): Promise<never> => {
      if (stopped()) throw this.#turnedOff(open);
      if (mayLeave) return this.#signInToSave(open);
      // The token is of no use, so the next Save goes to Google for another.
      forgetToken(tab);
      throw failedWhileOn(this.#given, `Google signed you in, but Drive would not take it, so “${name}” was not saved.`, TRY_AGAIN);
    };

    const token = keptToken(tab);
    if (!token) return signedOut();
    const now = await about(open.file.id, token, drive);
    if (now.kind === 'signed-out') return signedOut();
    if (now.kind !== 'file') throw this.#notSaved(open, now);
    if (!now.file.canEdit) throw new ElsewhereError(`You may look at “${name}” in Google Drive, but not change it.`, SAVE_AS);
    // Drive would take the saving, and the lesson would be in a file the teacher threw away, where they would not look for it.
    if (now.file.trashed) {
      throw failedWhileOn(this.#given, `“${name}” is in the trash in Google Drive, so it was not saved.`, `Restore it in Drive and save again, or ${OUT_OF_TRASH}`);
    }
    // A save of this window's that was not answered may have reached Drive all the same. The file is then changed,
    // and holds exactly what this window sent: that is no one else's saving, and nothing is asked about it.
    if (open.sent !== null && now.file.sha256 === open.sent) open.file = now.file;
    const changed = now.file.revision !== open.file.revision;
    if (changed && !tab.confirm(`“${name}” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?`)) {
      throw new ElsewhereError(`“${name}” was not saved.`, SAVE_AS);
    }

    // What is about to be sent is stored with the lesson first. If the window goes while the file is on its way,
    // the lesson that comes back says what it sent. A browser that cannot store it, or has not in time, sends all the same.
    open.sent = await contentHash(bytes);
    await this.#stored();
    const saved = await replace(open.file, bytes, token, drive);
    if (saved.kind === 'signed-out') return signedOut();
    // Answered, the save is known for what it was. Not answered, or not reached, Drive may yet have the file as it was sent.
    if (saved.kind !== 'failed') open.sent = null;
    if (saved.kind !== 'saved') throw this.#notSaved(open, saved);
    // The file as Drive has it now, which is what the lesson is next saved over, and what is stored of it says.
    open.file = saved.file;
    // Thrown away between Drive saying it was not and the saving reaching it: the lesson is not to be called saved.
    if (saved.file.trashed) {
      throw failedWhileOn(this.#given, `“${name}” was put in the trash in Google Drive as it was saved, so the lesson was saved into a file in the trash.`, `Restore it in Drive, or ${OUT_OF_TRASH}`);
    }
  }

  /**
   * Sends the page to Google in the middle of saving, with the lesson stored in the browser, to be saved when it is back.
   * It never comes back from here: the page goes.
   */
  async #signInToSave(open: Open): Promise<never> {
    const { tab, stopped } = this.#given;
    const held = await this.#stored();
    if (stopped()) throw this.#turnedOff(open);
    // The save cannot be made when the page is back without the lesson there. So with the lesson not stored, the page does not go.
    if (!held) {
      throw new ElsewhereError(`You need to sign in to Google again, and this browser cannot hold “${open.file.name}” while you do.`, SAVE_AS);
    }
    forgetToken(tab);
    signIn(tab, open.file.id, false, 'save-over');
    return new Promise<never>(() => {});
  }

  /**
   * What to tell the teacher of a save that needs a new sign-in once the add-on has been turned off. The page is
   * not sent for one: it would come back with the add-on on again, and the lesson its file's.
   */
  #turnedOff(open: Open): ElsewhereError {
    return new ElsewhereError(`Google Drive was turned off before “${open.file.name}” was saved there.`, SAVE_AS);
  }

  /**
   * What to tell the teacher when Drive would not save. Where Drive says it has no such file, the account
   * signed in may be one that cannot see it, so signing in again is offered, as it is when a lesson is opened.
   */
  #notSaved(open: Open, why: Exclude<Refusal, { kind: 'signed-out' }>): ElsewhereError {
    const { name } = open.file;
    if (why.kind !== 'not-found') return new ElsewhereError(`“${name}” ${why.mayBeDone ? 'may not have been' : 'could not be'} saved to Google Drive: ${why.message}`, SAVE_AS);
    if (!this.#given.stopped()) this.offerSignInAgain(open.file.id);
    return failedWhileOn(this.#given, `“${name}” is no longer in Google Drive, or you may no longer open it.`, `${SIGN_IN_AGAIN} ${SAVE_AS}`);
  }
}
