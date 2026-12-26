import { LessonFormatError, readLessonFile } from '../format';
import { blankLesson, fileNameFor } from '../model';
import { DiskError, readFile, writeFile } from '../storage/disk';
import type { FileOnThisMac, FilesOnThisMac } from '../storage/disk';
import { PdfError, lessonFileFromPdf } from '../view/pdf';
import type { KeepNew } from './elsewhere';
import type { Session } from './session.svelte';
import { NOT_OF_KEEPING } from '../saving/rule';

/** What a page does that was opened to begin a new lesson, and that a File menu's action never needs. */
export interface OpenedForNew {
  /** Leaves the lesson in the window, as it stands, where a page opened plainly finds it: `Autosaver.leave`. */
  leave(): Promise<void>;
  /** Loads the page again at its address, which asks for nothing by now. */
  openPlainly(): void;
}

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
   * Begins the new lesson that this page was opened to begin: by the app's own address with `?new`, or by an
   * add-on. It is what `newLesson` does, with the same question, and two things more, since the teacher pressed
   * nothing in this window: the lesson that was here is left where a page opened plainly brings it back, and
   * with nothing begun and nothing here, the page is opened plainly, so that the teacher has their last lesson.
   *
   * @param where for a lesson that is kept in a place of an add-on's from the first: asks for that place, once
   *   the lesson here may go. `null` begins nothing. The making of the place is then a save of the new lesson
   *   to a new place, as the rule of saving has it.
   */
  async beginNewLesson(page: OpenedForNew, where?: KeepNew): Promise<void> {
    const session = this.#session;
    if (!this.mayReplaceLesson()) return;
    let agreed = session.revision;
    /** Asks again if the lesson here was changed after the teacher said it may go. */
    const stillMay = (): boolean => {
      session.finishEditing();
      if (session.revision === agreed) return true;
      const may = this.mayReplaceLesson();
      agreed = session.revision;
      return may;
    };
    const place = (await where?.()) ?? null;
    if (where && !place) {
      session.finishEditing();
      if (session.isDirty || session.file || session.elsewhere) return;
      page.openPlainly();
      // The page goes, and nothing that waits on this is to be done in it.
      return new Promise<never>(() => {});
    }
    if (!stillMay()) return;
    await page.leave();
    if (!stillMay()) return;
    session.open(blankLesson(), { mode: 'prep' });
    if (place) session.saveNew(place);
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
