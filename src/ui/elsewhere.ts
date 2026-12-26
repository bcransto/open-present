import type { OfKeeping } from '../saving/rule';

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
   * Saves the lesson there. It must come to an end, one way or the other, unless the page itself goes: the
   * rule of saving holds everything else that is to be saved there until it has (`src/saving/rule.ts`, P8).
   *
   * @param bytes the lesson, as it would be written to a file
   * @returns nothing, or something to be done once the session has taken the save in: see `Saved`
   * @throws ElsewhereError if it could not be saved, for a reason worth telling the teacher
   */
  save(bytes: Uint8Array): Promise<Saved | void>;
}

/**
 * What whoever saved a lesson elsewhere wants done once the session has taken that save in, as telling the
 * teacher. It is told whether the lesson in the window is kept in that place, and marked as saved there, by
 * that save: it is not if another lesson is in the window by then, or the teacher has since chosen another
 * place.
 */
export type Saved = (kept: boolean) => void;

/**
 * A place of an add-on's that does not exist yet: where a lesson is to be kept as new, once the teacher has
 * said what to call it and where to put it.
 */
export interface NewPlace {
  /** The lesson's file name there. */
  readonly name: string;
  /**
   * Makes the place, with the lesson in it. Like `Elsewhere.save`, it must come to an end.
   *
   * @returns the place that was made, and what is to be done once the session has taken that in
   * @throws ElsewhereError if it could not be made, or was made and is not to be the lesson's
   */
  make(bytes: Uint8Array): Promise<{ place: Elsewhere; after?: Saved }>;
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
 * An add-on's way of choosing where a lesson is to be kept as new, which Save uses for a lesson kept nowhere
 * yet in place of asking for a file on this Mac. It asks the teacher whatever it must, and tells them itself
 * if it could not. It resolves to the place to make, or to `null` if there is to be none.
 */
export type KeepNew = () => Promise<NewPlace | null>;

/**
 * Saving elsewhere failed for a reason worth telling the teacher. `message` is fit to show: it says what
 * happened, which is so whatever is in the window by the time it is told. `advice` says what the teacher can
 * do about it with the lesson, and is told only while that lesson is still the one in the window:
 * the rule of saving sees to that (`src/saving/rule.ts`).
 */
export class ElsewhereError extends Error {
  readonly advice: string;
  /** What the words say of where the lesson is kept, if they say something of it: they are then shown while that is so, and are no notice that a save failed. */
  readonly of?: OfKeeping<object>;
  /**
   * For advice that is of use only while whoever gives it is there, as an add-on's that names its own menu: that
   * one, which says when it goes (`Session.noLongerThere`). `onceGone` is what the teacher can do then, and is
   * told in place of the advice. For words that say where the lesson is kept (`of`), the words go with it.
   */
  readonly by?: object;
  readonly onceGone: string;

  constructor(message: string, advice = '', { of, by, onceGone = '' }: { of?: OfKeeping<object>; by?: object; onceGone?: string } = {}) {
    super(message);
    this.name = 'ElsewhereError';
    this.advice = advice;
    this.of = of;
    this.by = by;
    this.onceGone = onceGone;
  }
}
