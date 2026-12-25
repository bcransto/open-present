import { LessonFormatError, readLessonFile } from '../format';
import { blankLesson, fileNameFor } from '../model';
import { DiskError, chooseFileToOpen, chooseWhereToSave, readFile, writeFile } from '../storage/disk';
import { PdfError, lessonFileFromPdf } from '../view/pdf';
import { ElsewhereError } from './elsewhere';
import type { Elsewhere } from './elsewhere';
import type { Session } from './session.svelte';
import type { Pressed } from './written';

/**
 * The File menu's actions: new, open, save. Each one tells the teacher, in a
 * notice, when it could not do what was asked, and leaves the open lesson as
 * it was.
 */
export class Files {
  readonly #session: Session;
  /** Every file on this Mac this window has opened a lesson from or saved one to, each by one handle: see `#known`. */
  readonly #files: FileSystemFileHandle[] = [];

  constructor(session: Session) {
    this.#session = session;
  }

  /**
   * The one handle this window knows a file by. The browser gives a new handle each time a file is chosen, and
   * the session tells places apart by which handle they are: where a lesson is kept, whose turn it is to save
   * (`Session.saveInTurn`), and which save a notice is of. So every handle the browser gives is first changed
   * here for the one the file is already known by, if it is. So is the handle of a lesson that came back with
   * its file as the window was reloaded, before it is saved to. A file is then one place, however it was
   * reached and whichever lesson is saved to it, and no two writes to it are ever under way at once.
   *
   * One file chosen twice in the same moment is still known by one handle. The list is looked through as it
   * is when each of its handles is come to, not as it was when the looking began, and a handle is added in
   * the same moment that the looking for it ends. So of two lookings under way at once, the one that ends
   * later comes to the handle the other added.
   */
  async #known(handle: FileSystemFileHandle): Promise<FileSystemFileHandle> {
    for (const one of this.#files) if (one === handle || (await handle.isSameEntry(one))) return one;
    this.#files.push(handle);
    return handle;
  }

  /**
   * Asks before replacing a lesson that has unsaved changes. Call it before
   * showing a file picker, so the question comes first.
   */
  mayReplaceLesson(): boolean {
    const session = this.#session;
    session.finishEditing();
    if (!session.isDirty) return true;
    return window.confirm(`“${session.name}” has changes that are not saved.\n\nDiscard them?`);
  }

  /** Starts a new lesson with one blank page. */
  newLesson(): void {
    if (!this.mayReplaceLesson()) return;
    this.#session.open(blankLesson());
  }

  /**
   * Starts a new lesson from a PDF the teacher picked: one lesson page for
   * each PDF page. The PDF itself goes into the lesson's assets, unchanged.
   */
  async newFromPdf(file: File): Promise<void> {
    const session = this.#session;
    try {
      const lesson = await lessonFileFromPdf(file.name, new Uint8Array(await file.arrayBuffer()));
      // It exists nowhere but in this window, so it counts as unsaved.
      session.open(lesson, { unsaved: true });
    } catch (error) {
      this.#report(error, PdfError, `${file.name}: This PDF could not be opened.`, `${file.name}: `);
    }
  }

  /** Opens a lesson file the teacher picks. */
  async open(): Promise<void> {
    const session = this.#session;
    if (!this.mayReplaceLesson()) return;
    try {
      const chosen = await chooseFileToOpen();
      if (!chosen) return;
      const handle = await this.#known(chosen);
      const opened = readLessonFile(await readFile(handle));
      session.open(opened, { handle, readOnly: opened.readOnly });
      if (opened.warnings.length > 0) session.showNotice(opened.warnings.join(' '));
    } catch (error) {
      this.#report(error, LessonFormatError, 'This lesson could not be opened.');
    }
  }

  /** Saves to the lesson's own file, or to where an add-on keeps it. A lesson with neither yet is given to an add-on that keeps new ones, or else is asked a file for. */
  async save(): Promise<void> {
    const session = this.#session;
    const { file, elsewhere } = session;
    if (file) {
      // The press is taken first: the save is of the lesson in the window now.
      const pressed = session.pressSave();
      await this.#saveTo(await this.#known(file), pressed);
    } else if (elsewhere) await this.#saveElsewhere(elsewhere, session.pressSave());
    else if (session.keepNew) await session.keepNew();
    else await this.saveAs();
  }

  /** Asks where to save, then saves there. From then on that is the lesson's file. */
  async saveAs(): Promise<void> {
    const session = this.#session;
    // The save is of the lesson that is in the window now, though choosing where to put it takes a while.
    const pressed = session.pressSave();
    if (session.refusesSaving()) return;
    try {
      const chosen = await chooseWhereToSave(fileNameFor(session.name), session.file);
      if (!chosen) return;
      // A file that a save is under way to, chosen again, is that same file: this save takes its turn after that one.
      await this.#saveTo(await this.#known(chosen), pressed);
    } catch (error) {
      this.#report(error, DiskError, 'This lesson could not be saved.');
    }
  }

  /** Writes the lesson to a file, in its turn among the saves to that file: `Session.saveInTurn`. */
  #saveTo(handle: FileSystemFileHandle, pressed: Pressed): Promise<void> {
    const session = this.#session;
    return session.saveInTurn(handle, pressed, async () => {
      try {
        const saving = session.toSaveAs(handle.name, pressed);
        if (!saving) return;
        await writeFile(handle, saving.bytes);
        // Marked as saved as it was written. Another lesson that is in the window by now is left alone.
        session.markSaved(handle, saving.written);
      } catch (error) {
        this.#saveFailed(error, pressed, handle);
      }
    });
  }

  /** Saves the lesson where an add-on keeps it, in its turn among the saves there. */
  #saveElsewhere(elsewhere: Elsewhere, pressed: Pressed): Promise<void> {
    const session = this.#session;
    return session.saveInTurn(elsewhere, pressed, async () => {
      try {
        const saving = session.toSaveAs(elsewhere.name, pressed);
        if (!saving) return;
        await elsewhere.save(saving.bytes);
        // Marked as saved as it was written. Saved as a file on this Mac in the meantime, the lesson is kept there now, and another lesson is left alone.
        session.markSavedElsewhere(saving.written, elsewhere);
      } catch (error) {
        this.#saveFailed(error, pressed, elsewhere);
      }
    });
  }

  /** Tells the teacher that a save to a place failed, in the error's own words if it is one written for the teacher. */
  #saveFailed(error: unknown, pressed: Pressed, place: object): void {
    const known = error instanceof DiskError || error instanceof ElsewhereError;
    if (!known) console.error(error);
    this.#session.tellSaveFailed(pressed, known ? error : { message: 'This lesson could not be saved.' }, place);
  }

  /** Shows an error's own message if it is one written for the teacher, else a plain one. */
  #report(error: unknown, expected: new (...args: never[]) => Error, fallback: string, prefix = ''): void {
    const known = error instanceof expected || error instanceof DiskError || error instanceof LessonFormatError;
    if (!known) console.error(error);
    this.#session.showNotice(known ? `${prefix}${(error as Error).message}` : fallback);
  }
}
