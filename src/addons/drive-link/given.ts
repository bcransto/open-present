/**
 * What each piece of the add-on is given to work with: the app's, the tab's and Google's.
 *
 * Nothing in a piece reaches for the browser or for Google by name, so each can be read by itself, and
 * run by a unit test that gives it a lesson, a tab and a Drive of its own.
 */

import type { LessonFile } from '../../format';
import type { NOT_OF_KEEPING, OfKeeping } from '../../saving/rule';
import type { Elsewhere, KeepNew, KeptElsewhere } from '../../ui/elsewhere';
import type { MenuItem } from '../run';
import type { Choosing } from './choosing';
import type { Fetch } from './drive';
import type { Tab } from './tab';

/** The lesson in the window, as much as this add-on uses of the session. Each is said where the session has it. */
export interface WindowLesson {
  readonly name: string;
  readonly isDirty: boolean;
  /** The file on this Mac the lesson is kept in, if it is kept in one. */
  readonly file: object | null;
  readonly elsewhere: Elsewhere | null;
  /** What the lesson says of where it is kept elsewhere, whether or not anything keeps it there now. */
  readonly keptElsewhere: KeptElsewhere | null;
  /** True if the lesson is one another window, now gone, left behind, which this window took up as it opened. */
  readonly leftByAnotherWindow: boolean;
  readonly keepNew: KeepNew | null;
  showNotice(message: string, of: OfKeeping<object> | typeof NOT_OF_KEEPING, by?: object): void;
  noLongerThere(who: object): void;
  dismissNotice(): void;
  open(file: LessonFile, source: { elsewhere: Elsewhere; readOnly: boolean }): void;
  keepElsewhere(elsewhere: Elsewhere): void;
  leaveElsewhere(elsewhere: Elsewhere): void;
  offerToKeepNew(keep: KeepNew | null): void;
  finishEditing(): void;
  /** Save, as the teacher presses it: the rule of saving says what is then written, and when. */
  save(): void;
  /** Saves the lesson as new in a place this add-on makes: it is then asked where, by what it offered with `offerToKeepNew`. */
  saveNew(): void;
}

export interface Given {
  session: WindowLesson;
  /** Stores the window's lesson in the browser now: `Host.keepLesson`. */
  keepLesson(): Promise<boolean>;
  /** Begins the new lesson the page was opened to begin, in the place `where` gives: `Host.beginNewLesson`. */
  beginNewLesson(where: KeepNew): Promise<void>;
  /** Puts an item in the File menu, and gives back what takes it away again: `Host.addFileMenuItem`. */
  addFileMenuItem(item: MenuItem): () => void;
  tab: Tab;
  /** Asks Drive: the browser's `fetch`. */
  drive: Fetch;
  choosing: Choosing;
  /** True once the add-on has been turned off. Whatever was under way then does nothing more to the window. */
  stopped(): boolean;
}
