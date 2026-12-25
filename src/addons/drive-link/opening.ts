/**
 * Opening a lesson from Google Drive: by the file a link asks for, or one the teacher chooses in Google's
 * window, with the items the File menu is given when a lesson could not be opened at once.
 */

import { LessonFormatError, readLessonFile } from '../../format';
import { isLessonFileName } from '../../model';
import { about, contents } from './drive';
import type { Given } from './given';
import { forgetAccount, forgetToken, keptOpen, keptToken } from './kept';
import type { LessonInDrive } from './lesson-in-drive';
import { say } from './telling';
import { showInAddress, signIn } from './trip';

const NOT_FOUND =
  'Google Drive has no file for this link that you can open. It may not be shared with you. If you signed in with an account other than your school one, choose File > Sign In to Google Again.';

export class Opening {
  readonly #given: Given;
  readonly #lesson: LessonInDrive;
  /** What takes Open Linked Lesson out of the File menu, while a lesson a link asked for waits to be opened: see `#leaveWaiting`. */
  #waiting: (() => void) | null = null;
  #offeredSignIn = false;

  constructor(given: Given, lesson: LessonInDrive) {
    this.#given = given;
    this.#lesson = lesson;
  }

  /** Opens the file a link asks for, signing in first if need be. */
  start(driveId: string): void {
    const { tab } = this.#given;
    const token = keptToken(tab);
    if (token) void this.fromDrive(driveId, token, false);
    else signIn(tab, driveId);
  }

  /**
   * Takes the lesson in the window back as its Drive file's, as a page starts: reloaded, or back from Google, the
   * window has the lesson again, with changes Drive has not, and the tab kept which file it is. The page must be
   * one started for that lesson, which `started` has seen to.
   *
   * Drive is not asked. The lesson is the file's from the moment the add-on is on, so there is no time in which
   * Save would take it for a lesson kept nowhere and offer to make a new file, however slow Drive is, and nothing
   * Drive then says can leave it kept nowhere. It is the file as it was opened, so a save asks Drive whether the
   * file has changed since, and whether the teacher may still save it, as any save does.
   *
   * @returns whether the lesson was taken back
   */
  takeBack(): boolean {
    const { session, tab } = this.#given;
    const was = keptOpen(tab);
    if (!was || !this.#hasWithChanges()) return false;
    session.keepElsewhere(this.#lesson.keptIn(was.file));
    showInAddress(tab, was.file.id);
    return true;
  }

  /** True when the window has a lesson with changes that is kept in no file on this Mac: the only lesson that can be a Drive file's with changes Drive has not. */
  #hasWithChanges(): boolean {
    const { session } = this.#given;
    return session.isDirty && !session.file;
  }

  /** File > Open from Google Drive: opens a lesson the teacher chooses in Drive. */
  async chosen(): Promise<void> {
    const { session, tab, choosing, stopped } = this.#given;
    const token = keptToken(tab);
    if (!token) return void (await this.#lesson.signInThen('open'));
    try {
      const chosen = await choosing.chooseLesson(token);
      if (chosen && !stopped()) await this.fromDrive(chosen.id, token, false);
    } catch (error) {
      say(session, error, 'The lesson could not be opened from Google Drive.');
    }
  }

  /** Offers to sign in again, choosing the account, for a teacher whose account cannot see the file. */
  offerSignIn(driveId: string): void {
    const { session, tab, keepLesson, addFileMenuItem } = this.#given;
    if (this.#offeredSignIn) return;
    this.#offeredSignIn = true;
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

  /**
   * Leaves the lesson for the teacher to open from the File menu, when they are ready: Open Linked Lesson. The
   * item is in the menu only while the lesson waits, which is until `stopWaiting`.
   */
  #leaveWaiting(driveId: string): void {
    this.stopWaiting();
    this.#waiting = this.#given.addFileMenuItem({ label: 'Open Linked Lesson', run: () => this.start(driveId) });
  }

  /**
   * The lesson a link asked for waits no longer, and Open Linked Lesson goes from the File menu. The add-on
   * calls it whenever the lesson in the window comes to be a Drive file's (`index.ts`): the one that waited is
   * opened, or another is, or the window's own lesson is saved to Drive. The address then names that file, and
   * no longer the one that waited.
   *
   * Saving the window's lesson on this Mac does not end the waiting. That is how a teacher gets ready to open
   * the one that waits.
   */
  stopWaiting(): void {
    this.#waiting?.();
    this.#waiting = null;
  }

  /**
   * Fetches a lesson from Drive and opens it in the window, or tells the teacher why not.
   *
   * @param justSignedIn whether the token has just come from Google, which the page is then not sent to again
   * @param chosen whether the teacher has just chosen the file in Google's window, which is not then shown for it again
   */
  async fromDrive(driveId: string, token: string, justSignedIn: boolean, chosen = false): Promise<void> {
    const { session, tab, drive, choosing, stopped } = this.#given;
    session.showNotice('Opening the lesson from Google Drive…');
    const found = await about(driveId, token, drive);
    if (stopped()) return;
    if (found.kind === 'signed-out') {
      forgetToken(tab);
      // A token just had from Google that does not work will not work the next time either.
      if (justSignedIn) session.showNotice('Google signed you in, but Drive would not take it. Try opening the lesson again.');
      else signIn(tab, driveId);
      return;
    }
    if (found.kind === 'not-found') {
      // The app may open only what the teacher has opened with it. Choosing the lesson in Google's window is such an opening.
      if (!chosen) {
        session.showNotice('To open this lesson, choose it in the window from Google Drive.');
        const picked = await choosing.chooseLesson(token, driveId).catch((error: unknown) => {
          console.warn('Google’s window for choosing in Drive could not be shown.', error);
          return null;
        });
        if (stopped()) return;
        if (picked) return this.fromDrive(picked.id, token, justSignedIn, true);
      }
      this.offerSignIn(driveId);
      session.showNotice(NOT_FOUND);
      return;
    }
    if (found.kind === 'failed') {
      session.showNotice(`The lesson could not be opened from Google Drive: ${found.message}`);
      return;
    }
    const { file } = found;
    if (!isLessonFileName(file.name)) {
      session.showNotice(`“${file.name}” is not an OpenPresent lesson.`);
      return;
    }

    // The window already has this lesson, with changes that Drive has not: it is not fetched over them.
    const was = keptOpen(tab);
    if (was && was.file.id === driveId && this.#hasWithChanges()) {
      // It is still the file as it was opened, so that someone else's saving since is asked about.
      session.keepElsewhere(this.#lesson.keptIn({ ...file, revision: was.file.revision }));
      showInAddress(tab, driveId);
      session.dismissNotice();
      return;
    }

    const got = await contents(driveId, token, drive);
    if (stopped()) return;
    if (got.kind !== 'bytes') {
      session.showNotice(got.kind === 'failed' ? `“${file.name}” could not be opened from Google Drive: ${got.message}` : NOT_FOUND);
      return;
    }
    try {
      const opened = readLessonFile(got.bytes);
      session.finishEditing();
      if (session.isDirty && !tab.confirm(`“${session.name}” has changes that are not saved.\n\nDiscard them, and open “${file.name}”?`)) {
        this.#leaveWaiting(driveId);
        session.showNotice(`“${file.name}” was not opened. Choose File > Open Linked Lesson when you are ready.`);
        return;
      }
      session.open(opened, { elsewhere: this.#lesson.keptIn(file), readOnly: opened.readOnly });
      showInAddress(tab, driveId);
      if (opened.warnings.length > 0) session.showNotice(opened.warnings.join(' '));
    } catch (error) {
      if (!(error instanceof LessonFormatError)) console.error(error);
      session.showNotice(error instanceof LessonFormatError ? `${file.name}: ${error.message}` : `“${file.name}” could not be opened.`);
    }
  }
}
