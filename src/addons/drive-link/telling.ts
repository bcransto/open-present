/**
 * What the add-on tells the teacher in more than one of its pieces.
 */

import { ElsewhereError } from '../../ui/elsewhere';
import { PickerError } from './choosing';
import type { WindowLesson } from './given';

/** Where a lesson that could not be saved to Drive can always be kept. It ends each notice of a save that failed. */
export const SAVE_AS = 'File > Save As keeps the lesson in this window on this Mac.';

/**
 * The end of a notice of a save that did not happen because the sign-in did not work. The lesson is the Drive
 * file's still, with its changes, so Save can be pressed again.
 */
export function notSavedYet(name: string): string {
  return `“${name}” was not saved. Choose File > Save to try again. ${SAVE_AS}`;
}

/** Tells the teacher of something that went wrong with Google's window, or with what followed it. */
export function say(session: WindowLesson, error: unknown, otherwise: string): void {
  const known = error instanceof PickerError || error instanceof ElsewhereError;
  if (!known) console.error(error);
  session.showNotice(known ? (error as Error).message : otherwise);
}
