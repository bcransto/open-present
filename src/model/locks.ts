import type { LessonObject } from '../format';

/**
 * Whether locks hold. They always do, but for a moment while preparing when
 * they are ignored, so that locked objects can be nudged without the lesson
 * forgetting which ones were locked.
 */
export type Locks = 'kept' | 'ignored';

/**
 * True if the hand has to leave this object where it is: it is locked, and
 * locks are not being ignored. Everything that moves, sizes or deletes an
 * object asks here, so that the app and the command line tool keep one rule.
 * So does the page, of what a press lands on, which is why typing in a
 * locked text box cannot be started while locks hold: the tool's step for
 * typing asks for the same reason. Typing already under way is not asked
 * about, and need not be: the app finishes it before it changes a lock.
 */
export function isLocked(object: LessonObject, locks: Locks): boolean {
  return locks === 'kept' && object.locked === true;
}
