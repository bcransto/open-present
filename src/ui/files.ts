import { LessonFormatError, readLessonFile } from '../format';
import { blankLesson, fileNameFor } from '../model';
import { DiskError, readFile, writeFile } from '../storage/disk';
import type { FileOnThisMac, FilesOnThisMac } from '../storage/disk';
import { PdfError, lessonFileFromPdf } from '../view/pdf';
import type { Session } from './session.svelte';
import { NOT_OF_KEEPING } from '../saving/rule';

/**
 * The File menu's actions: new, open, save. Each one tells the teacher, in a
 * notice, when it could not do what was asked, and leaves the open lesson as
 * it was.
 */
export class Files {
  readonly #session: Session;
  readonly #disk: FilesOnThisMac;

  /** @param disk this window's files on this Mac, which every file a lesson is opened from or saved to is come by through */
  constructor(session: Session, disk: FilesOnThisMac) {
    this.#session = session;
    this.#disk = disk;
    session.saveFilesWith({ where: () => this.#where(), write: writeFile });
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
      const handle = await this.#disk.chooseToOpen();
      if (!handle) return;
      const opened = readLessonFile(await readFile(handle));
      session.open(opened, { handle, readOnly: opened.readOnly });
      if (opened.warnings.length > 0) session.showNotice(opened.warnings.join(' '), NOT_OF_KEEPING);
    } catch (error) {
      this.#report(error, LessonFormatError, 'This lesson could not be opened.');
    }
  }

  /**
   * Save. What it does is the rule of saving's to say (`Session.save`): to the lesson's own file, or to where
   * an add-on keeps it, and for a lesson with neither yet, to an add-on that keeps new ones, or else to a file
   * that is asked for.
   */
  save(): void {
    this.#session.save();
  }

  /** Save As: asks where to save, then saves there. From then on that is the lesson's file. */
  saveAs(): void {
    this.#session.saveAs();
  }

  /**
   * Shows the Save window, and gives the file chosen. If the window could not be shown, it fails with words
   * for the teacher, which the rule of saving tells as a save that failed: so they go once a save has worked.
   */
  async #where(): Promise<FileOnThisMac | null> {
    const session = this.#session;
    try {
      return await this.#disk.chooseWhereToSave(fileNameFor(session.name), session.file);
    } catch (error) {
      if (error instanceof DiskError) throw error;
      console.error(error);
      throw new DiskError('The Save window could not be shown, so that save was not made.', { cause: error });
    }
  }

  /** Shows an error's own message if it is one written for the teacher, else a plain one. */
  #report(error: unknown, expected: new (...args: never[]) => Error, fallback: string, prefix = ''): void {
    const known = error instanceof expected || error instanceof DiskError || error instanceof LessonFormatError;
    if (!known) console.error(error);
    this.#session.showNotice(known ? `${prefix}${(error as Error).message}` : fallback, NOT_OF_KEEPING);
  }
}
