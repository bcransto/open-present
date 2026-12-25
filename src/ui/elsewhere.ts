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
  /** What is stored with the lesson to say where it is kept, as it stands now: see `KeptElsewhere`. */
  readonly kept: KeptElsewhere;
  /**
   * Saves the lesson there.
   *
   * @param bytes the lesson, as it would be written to a file
   * @throws ElsewhereError if it could not be saved, for a reason worth telling the teacher
   */
  save(bytes: Uint8Array): Promise<void>;
}

/**
 * What a lesson says of where it is kept, when that is not a file on this Mac. It is stored in the browser with
 * the lesson itself, in the one record, so that a lesson brought back after a reload, or taken up by another
 * window, says for itself where it is kept. Nothing else is taken as saying so: not the page's address, and
 * not anything a tab remembers beside the lesson. So no other lesson can be taken for the one kept there.
 *
 * The app does not read it. The add-on that wrote it does, when it finds the lesson in a window:
 * `Session.keptElsewhere`.
 */
export interface KeptElsewhere {
  /** The add-on that keeps the lesson, by the name it is listed under. Another add-on leaves it alone. */
  readonly by: string;
  /** Where, in that add-on's own terms: plain values that can be stored. It is read as carefully as anything stored. */
  readonly where: unknown;
}

/**
 * An add-on's way of keeping a lesson that is kept nowhere yet, which Save then uses in place of asking
 * for a file on this Mac. It asks the teacher whatever it must, and tells them itself if it could not.
 */
export type KeepNew = () => Promise<void>;

/**
 * Saving elsewhere failed for a reason worth telling the teacher. `message` is fit to show: it says what
 * happened, which is so whatever is in the window by the time it is told. `advice` says what the teacher can
 * do about it with the lesson, and is told only while that lesson is still the one in the window:
 * `Session.tellSaveFailed`.
 */
export class ElsewhereError extends Error {
  readonly advice: string;

  constructor(message: string, advice = '') {
    super(message);
    this.name = 'ElsewhereError';
    this.advice = advice;
  }
}
