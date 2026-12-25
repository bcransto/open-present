/**
 * What a save wrote, for the save to hand back when it is done.
 *
 * A save takes a while: the lesson is written out, and then sent to a file or to wherever an add-on keeps it.
 * Meanwhile the teacher can go on typing, or put another lesson in the window. So a save that has finished
 * says what it was that it saved, and only that is marked as saved: `Session.toSaveAs` gives one of these,
 * and whatever records the save gives it back.
 */
import type { SavePoint } from '../model';

/**
 * Which lesson a save wrote, where that lesson stood among its changes, and where the save came among the saves
 * of this window: a later number is a later choice of the teacher's. It says nothing to whoever carries it.
 */
export interface Written {
  readonly lesson: object;
  readonly at: SavePoint;
  readonly order: number;
}

/** A lesson made ready to be saved: the bytes to write, and what they are a writing of. */
export interface ToSave {
  readonly bytes: Uint8Array;
  readonly written: Written;
}
