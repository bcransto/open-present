import type { LessonDescription, Step, StepResult } from './steps';

/** What a run of steps did: what each step did, and the library files the steps wrote. */
interface RunResult {
  results: StepResult[];
  /**
   * The files that steps saved to the library, by their file names, for
   * whoever ran the steps to write to the library folder. Empty if none did.
   */
  saved: Record<string, Base64>;
}

/**
 * OpenPresent with no window: the editor and the page drawer on a bare page,
 * driven from outside. The command line tool in `cli/` loads this page in a
 * hidden copy of Chrome and calls the functions below.
 *
 * It is the app's own code throughout: the same lesson format, the same
 * editing functions, the same page drawer and the same way of measuring text.
 * There is no second copy of any of them to drift apart.
 */
/**
 * Where the app has its page area in its window, in CSS pixels from the
 * window's top-left corner: under the top bar, and while preparing, beside
 * the layers panel. The bare page puts its own page area in the same place
 * before a page is drawn for a picture.
 *
 * It matters to a picture. Chrome smooths a slanted edge by where it falls
 * on the screen's pixels, and works that out from the edge's place on the
 * whole screen, not on the sheet. With the sheet somewhere else, even a whole
 * number of pixels over, the same edge is smoothed a shade differently here
 * and there. Measured on a Mac on 8 December 2026, on the fixture of
 * polygons with its sheet 505 pixels wide: 31 pixels differed between the
 * tool's picture and the app's with the tool's sheet in the corner of its
 * page, 17 with it moved across only, 30 with it moved down only, and none
 * with it where the app has it.
 *
 * A page that fits whole is also put in the middle of the page area, so the
 * tool has to be told how big that is as well, to have such a page where the
 * app has it: see `area` on `show`. A landscape page of slanted edges is held
 * to the app's that way, in windows of several sizes.
 *
 * The app's own layout is in `src/App.svelte`. A test in
 * `tests/render/cli.spec.ts` holds these numbers to it.
 */
export const PAGE_AREA_IN_THE_APP = {
  prep: { left: 240, top: 44 },
  teach: { left: 0, top: 44 },
} as const;

export interface Headless {
  /** Starts a new lesson: one empty portrait page. */
  create(): void;
  /**
   * Starts a new lesson from the bytes of a PDF, as New from PDF does in the
   * app: one page for each page of the PDF, and named after the PDF until it
   * is saved.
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
   * @param library the library folder, for steps that use the library: the
   *   lesson files in it that the steps name, by their file names. `null` or
   *   left out, there is no library, and such a step is refused.
   */
  run(steps: Step[], pictures?: Record<string, Base64>, library?: Record<string, Base64> | null): Promise<RunResult>;
  /**
   * The file, among those in the library folder, that holds the item of a
   * name, or `null` if none does. It is how whoever runs the steps knows
   * which files of the folder to read for them: an item's file is found as
   * the app finds it, whatever its capitals.
   */
  libraryFile(name: string, fileNames: string[]): string | null;
  /** What is in the open lesson, with the box every object covers. */
  describe(): LessonDescription;
  /**
   * The open lesson as the bytes of a `.op` file, saved as the app's Save
   * saves one: its title becomes the name of the file it is saved as, by the
   * function the app asks. A lesson has no title of its own to keep, in the
   * app or here.
   *
   * @param fileName the name of the file it is being saved as, such as `Energy Transfer.op`
   */
  save(fileName: string): Base64;
  /**
   * Where a class has come to once objects have been tapped while teaching,
   * in order, from how the lesson starts: the number of the page the last
   * tap that went to a page landed on, or `null` if none went anywhere, and
   * the web addresses the taps would have opened in the app. Nothing is
   * opened or fetched: an address is only reported. A tap that would do
   * nothing is refused, as `show` refuses it.
   */
  afterTaps(tapped: string[]): { page: number | null; opens: string[] };
  /**
   * Draws a page, as the app shows it while preparing or while teaching, and
   * resolves once it is fully drawn. The sheet is then `.op-page` on this page.
   *
   * @param options.width how wide to draw the sheet, in CSS pixels. Give
   *   this or `area`.
   * @param options.area how big the app's page area is, in CSS pixels: the
   *   window less its top bar, and while preparing its panels. The page is
   *   then drawn as big as the app has it in a page area that size, and in
   *   the same place: a landscape page fits whole and is put in the middle,
   *   so where its sheet falls on the screen's pixels depends on how deep
   *   the area is, which a width alone does not say. A portrait page starts
   *   at the top whatever the depth, and is drawn whole.
   * @param options.tapped while teaching, the ids of objects that have been
   *   tapped since the lesson started, in order, wherever in the lesson they
   *   are. The page is drawn as those taps leave it. It is the page asked
   *   for that is drawn, wherever a tap went: `afterTaps` says where.
   * @param options.cover while teaching, where the edge of the revealer's
   *   cover is, in points down the page: everything below it is covered, and
   *   0 covers the whole page. Left out, the revealer is off. The cover is no
   *   part of a lesson, so it is said here and by no step. One pulled
   *   further than the app lets it go is refused.
   */
  show(options: { page: number; mode: 'prep' | 'teach'; width?: number; area?: [width: number, height: number]; tapped?: string[]; cover?: number }): Promise<{ width: number; height: number }>;
}

/** Bytes as text, which is how they cross between the page and whatever drives it. */
export type Base64 = string;
