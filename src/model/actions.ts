import type { LessonObject, TapAction } from '../format';

/**
 * An object's tap action, as the lesson holds it: what the object shows or
 * hides when it is tapped. What a tap then does while teaching, and what is
 * showing, is no part of the lesson: see `in-class.ts`.
 */

/** The ids an object shows or hides when it is tapped. Empty if it has no action. */
export function tapTargets(object: LessonObject): readonly string[] {
  return object.onTap?.toggle ?? [];
}

/** True if tapping the object does something. */
export function hasAction(object: LessonObject): boolean {
  return tapTargets(object).length > 0;
}

/**
 * An object's tap action with one target added or taken out, or `undefined`
 * when that leaves it with no targets, since an action that does nothing is
 * not kept. Anything else in the action is carried over.
 */
export function withTapTarget(object: LessonObject, targetId: string, included: boolean): TapAction | undefined {
  const others = tapTargets(object).filter((id) => id !== targetId);
  const toggle = included ? [...others, targetId] : others;
  return toggle.length > 0 ? { ...object.onTap, toggle } : undefined;
}
