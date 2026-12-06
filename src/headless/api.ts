import type { LessonDescription, Step, StepResult } from './steps';

/**
 * OpenPresent with no window: the editor and the page drawer on a bare page,
 * driven from outside. The command line tool in `cli/` loads this page in a
 * hidden copy of Chrome and calls the functions below.
 *
 * It is the app's own code throughout: the same lesson format, the same
 * editing functions, the same page drawer and the same way of measuring text.
 * There is no second copy of any of them to drift apart.
 */
export interface Headless {
  /** Starts a new lesson: one empty portrait page. */
  create(title?: string): void;
  /**
   * Starts a new lesson from the bytes of a PDF, as New from PDF does in the
   * app: one page for each page of the PDF, and named after the file.
   *
   * @param fileName the PDF's file name, such as `Energy Transfer.pdf`
   */
  createFromPdf(pdf: Base64, fileName: string): Promise<void>;
  /** Opens a lesson from the bytes of a `.op` file. Says anything that was wrong but not fatal. */
  open(file: Base64): { warnings: string[]; readOnly: boolean };
  /**
   * Runs steps on the open lesson, in order, and says what each did.
   *
   * @param pictures the picture files the steps add, by the names the steps
   *   call them. Each is taken into the lesson's files first, as the app takes
   *   one in: refused if it is not a picture, and made smaller if it is too big.
   */
  run(steps: Step[], pictures?: Record<string, Base64>): Promise<StepResult[]>;
  /** What is in the open lesson, with the box every object covers. */
  describe(): LessonDescription;
  /** The open lesson as the bytes of a `.op` file. */
  save(): Base64;
  /**
   * Draws a page, as the app shows it while preparing or while teaching, and
   * resolves once it is fully drawn. The sheet is then `.op-page` on this page.
   *
   * @param options.width how wide to draw the sheet, in CSS pixels
   * @param options.tapped while teaching, the ids of buttons that have been
   *   tapped since the lesson started, in order, wherever in the lesson they
   *   are. The page is drawn as those taps leave it.
   * @param options.cover while teaching, where the edge of the revealer's
   *   cover is, in points down the page: everything below it is covered, and
   *   0 covers the whole page. Left out, the revealer is off. The cover is no
   *   part of a lesson, so it is said here and by no step. One pulled
   *   further than the app lets it go is refused.
   */
  show(options: { page: number; mode: 'prep' | 'teach'; width: number; tapped?: string[]; cover?: number }): Promise<{ width: number; height: number }>;
}

/** Bytes as text, which is how they cross between the page and whatever drives it. */
export type Base64 = string;
