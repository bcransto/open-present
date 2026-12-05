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
 */
export function isLocked(object: LessonObject, locks: Locks): boolean {
  return locks === 'kept' && object.locked === true;
}
