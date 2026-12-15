/**
 * A place a lesson is kept that is not a file on this Mac.
 *
 * The app itself keeps lessons in files. An add-on may keep one somewhere of
 * its own, such as Google Drive, by opening it with one of these. Save then
 * gives the lesson to it, and Save As puts the lesson in a file on this Mac as
 * ever, which is from then on where it is kept.
 */
export interface Elsewhere {
  /** The lesson's file name there, such as `Cells.op`. The lesson is called by it. */
  readonly name: string;
  /**
   * Saves the lesson there.
   *
   * @param bytes the lesson, as it would be written to a file
   * @throws ElsewhereError if it could not be saved, for a reason worth telling the teacher
   */
  save(bytes: Uint8Array): Promise<void>;
}

/**
 * An add-on's way of keeping a lesson that is kept nowhere yet, which Save then uses in place of asking
 * for a file on this Mac. It asks the teacher whatever it must, and tells them itself if it could not.
 */
export type KeepNew = () => Promise<void>;

/** Saving elsewhere failed for a reason worth telling the teacher. `message` is fit to show. */
export class ElsewhereError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'ElsewhereError';
  }
}
