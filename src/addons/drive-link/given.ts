/**
 * What each piece of the add-on is given to work with: the app's, the tab's and Google's.
 *
 * Nothing in a piece reaches for the browser or for Google by name, so each can be read by itself, and
 * run by a unit test that gives it a lesson, a tab and a Drive of its own.
 */

import type { AssetMap, Lesson, LessonFile } from '../../format';
import { ElsewhereError } from '../../ui/elsewhere';
import type { Elsewhere, KeepNew } from '../../ui/elsewhere';
import type { MenuItem } from '../run';
import { PickerError } from './choosing';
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
  readonly keepNew: KeepNew | null;
  showNotice(message: string): void;
  dismissNotice(): void;
  open(file: LessonFile, source: { elsewhere: Elsewhere; readOnly: boolean }): void;
  keepElsewhere(elsewhere: Elsewhere): void;
  offerToKeepNew(keep: KeepNew | null): void;
  finishEditing(): void;
  refusesSaving(): boolean;
  toSaveAs(fileName: string): Uint8Array | null;
  retitle(title: string): void;
  readonly lesson: Lesson;
  readonly assets: AssetMap;
  markSavedElsewhere(): void;
}

export interface Given {
  session: WindowLesson;
  /** Stores the window's lesson in the browser now: `Host.keepLesson`. */
  keepLesson(): Promise<boolean>;
  /** Puts an item in the File menu: `Host.addFileMenuItem`. */
  addFileMenuItem(item: MenuItem): void;
  tab: Tab;
  /** Asks Drive: the browser's `fetch`. */
  drive: Fetch;
  choosing: Choosing;
  /** True once the add-on has been turned off. Whatever was under way then does nothing more to the window. */
  stopped(): boolean;
}

export const SAVE_AS = 'File > Save As keeps the lesson in this window on this Mac.';

/** Tells the teacher of something that went wrong with Google's window, or with what followed it. */
export function say(session: WindowLesson, error: unknown, otherwise: string): void {
  const known = error instanceof PickerError || error instanceof ElsewhereError;
  if (!known) console.error(error);
  session.showNotice(known ? (error as Error).message : otherwise);
}
