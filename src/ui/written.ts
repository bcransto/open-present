/**
 * What a save is of, from the press that asked for it to the recording of it when it is done.
 *
 * A save takes a while. It may wait its turn, the lesson is written out, and then it is sent to a file or to
 * wherever an add-on keeps it. Meanwhile the teacher can go on typing, save the lesson somewhere else, or put
 * another lesson in the window. So a save is of the lesson that Save was pressed for, and of no other
 * (`Session.pressSave`), and when it has finished it says what it was that it saved, and only that is marked
 * as saved (`Session.toSaveAs`).
 */
import type { SavePoint } from '../model';

/**
 * Which lesson a save wrote, where that lesson stood among its changes, and the number of the press that asked
 * for the save: a later number is a later choice of the teacher's. It says nothing to whoever carries it.
 */
export interface Written {
  readonly lesson: object;
  readonly at: SavePoint;
  readonly order: number;
}

/**
 * A press of Save, or of anything else that saves: which lesson was in the window then, where that lesson was
 * kept, and where the press came among the presses in this window, a later number for a later one. It says
 * nothing to whoever carries it.
 */
export interface Pressed {
  readonly lesson: object;
  /** The file, or the place of an add-on's, that the lesson was kept in, or `null` if it was kept nowhere. */
  readonly kept: object | null;
  readonly order: number;
}

/** A lesson made ready to be saved: the bytes to write, and what they are a writing of. */
export interface ToSave {
  readonly bytes: Uint8Array;
  readonly written: Written;
}
