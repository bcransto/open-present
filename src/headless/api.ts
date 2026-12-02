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
  /** Opens a lesson from the bytes of a `.op` file. Says anything that was wrong but not fatal. */
  open(file: Base64): { warnings: string[]; readOnly: boolean };
  /** Runs steps on the open lesson, in order, and says what each did. */
  run(steps: Step[]): StepResult[];
  /** What is in the open lesson, with the box every object covers. */
  describe(): LessonDescription;
  /** The open lesson as the bytes of a `.op` file. */
  save(): Base64;
  /**
   * Draws a page, as the app shows it while preparing or while teaching, and
   * resolves once it is fully drawn. The sheet is then `.op-page` on this page.
   *
   * @param width how wide to draw the sheet, in CSS pixels
   */
  show(options: { page: number; mode: 'prep' | 'teach'; width: number }): Promise<{ width: number; height: number }>;
}

/** Bytes as text, which is how they cross between the page and whatever drives it. */
export type Base64 = string;
