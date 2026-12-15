import { LessonFormatError, readLessonFile, writeLessonFile } from '../format';
import { blankLesson, fileNameFor, titleFromFileName } from '../model';
import { DiskError, chooseFileToOpen, chooseWhereToSave, readFile, writeFile } from '../storage/disk';
import { PdfError, lessonFileFromPdf } from '../view/pdf';
import { ElsewhereError } from './elsewhere';
import type { Elsewhere } from './elsewhere';
import type { Session } from './session.svelte';

/**
 * The File menu's actions: new, open, save. Each one tells the teacher, in a
 * notice, when it could not do what was asked, and leaves the open lesson as
 * it was.
 */
export class Files {
  readonly #session: Session;

  constructor(session: Session) {
    this.#session = session;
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
      const handle = await chooseFileToOpen();
      if (!handle) return;
      const opened = readLessonFile(await readFile(handle));
      session.open(opened, { handle, readOnly: opened.readOnly });
      if (opened.warnings.length > 0) session.showNotice(opened.warnings.join(' '));
    } catch (error) {
      this.#report(error, LessonFormatError, 'This lesson could not be opened.');
    }
  }

  /** Saves to the lesson's own file, or to where an add-on keeps it. A lesson with neither yet is given to an add-on that keeps new ones, or else is asked a file for. */
  async save(): Promise<void> {
    const { file, elsewhere } = this.#session;
    if (file) await this.#saveTo(file);
    else if (elsewhere) await this.#saveElsewhere(elsewhere);
    else if (this.#session.keepNew) await this.#session.keepNew();
    else await this.saveAs();
  }

  /** Asks where to save, then saves there. From then on that is the lesson's file. */
  async saveAs(): Promise<void> {
    const session = this.#session;
    session.finishEditing();
    if (this.#refuseReadOnly()) return;
    try {
      const handle = await chooseWhereToSave(fileNameFor(session.name), session.file);
      if (handle) await this.#saveTo(handle);
    } catch (error) {
      this.#report(error, DiskError, 'This lesson could not be saved.');
    }
  }

  async #saveTo(handle: FileSystemFileHandle): Promise<void> {
    const session = this.#session;
    session.finishEditing();
    if (this.#refuseReadOnly()) return;
    try {
      // The lesson's title follows the name of its file.
      session.retitle(titleFromFileName(handle.name));
      await writeFile(handle, writeLessonFile({ lesson: session.lesson, assets: session.assets }));
      session.markSaved(handle);
    } catch (error) {
      this.#report(error, DiskError, 'This lesson could not be saved.');
    }
  }

  async #saveElsewhere(elsewhere: Elsewhere): Promise<void> {
    const session = this.#session;
    session.finishEditing();
    if (this.#refuseReadOnly()) return;
    try {
      session.retitle(titleFromFileName(elsewhere.name));
      await elsewhere.save(writeLessonFile({ lesson: session.lesson, assets: session.assets }));
      // Saved as a file on this Mac in the meantime, the lesson is kept there now.
      if (session.elsewhere === elsewhere) session.markSavedElsewhere();
    } catch (error) {
      this.#report(error, ElsewhereError, 'This lesson could not be saved.');
    }
  }

  #refuseReadOnly(): boolean {
    if (!this.#session.readOnly) return false;
    this.#session.showNotice(
      'This lesson was saved by a newer version of OpenPresent, and this version cannot save it.',
    );
    return true;
  }

  /** Shows an error's own message if it is one written for the teacher, else a plain one. */
  #report(error: unknown, expected: new (...args: never[]) => Error, fallback: string, prefix = ''): void {
    const known = error instanceof expected || error instanceof DiskError || error instanceof LessonFormatError;
    if (!known) console.error(error);
    this.#session.showNotice(known ? `${prefix}${(error as Error).message}` : fallback);
  }
}
