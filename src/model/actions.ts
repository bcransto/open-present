import type { Jump, LessonObject, TapAction } from '../format';

/**
 * An object's tap action, as the lesson holds it: the one thing the object
 * does when it is tapped. It shows and hides other objects, or goes to a
 * page, or opens a web link. What a tap then does while teaching, and what
 * is showing, is no part of the lesson: see `in-class.ts`.
 */

/**
 * The one thing an object does when it is tapped, by its kind. A new kind of
 * action is added here first: the compiler then points at each place that
 * has to say what to do with it.
 */
export type TapDoes =
  /** Shows each of these objects that is hidden, and hides each that is showing. */
  | { kind: 'toggle'; targets: readonly string[] }
  /** Goes to a page. */
  | { kind: 'jump'; jump: Jump }
  /** Opens a web address. */
  | { kind: 'link'; address: string };

/** The kinds of thing a tap can do. */
export type TapKind = TapDoes['kind'];

/**
 * The one thing an object does when it is tapped, or `null` if it does
 * nothing. This is the only place that reads the three fields together.
 *
 * The app writes at most one of them on an object. A file can hold more: a
 * build from before jumps and links can make a button of an object that
 * jumps. It then does the first that does anything, in this order: show and
 * hide, jump, link. Showing and hiding comes first because it is all that
 * older build acts on, so the object does the same thing in both. A list
 * with nothing in it does nothing, and is passed over.
 */
export function tapActionOf(object: LessonObject): TapDoes | null {
  const targets = tapTargets(object);
  if (targets.length > 0) return { kind: 'toggle', targets };
  if (object.jump !== undefined) return { kind: 'jump', jump: object.jump };
  if (object.link !== undefined) return { kind: 'link', address: object.link };
  return null;
}

/** The ids an object shows or hides when it is tapped. Empty if it has no action. */
export function tapTargets(object: LessonObject): readonly string[] {
  return object.onTap?.toggle ?? [];
}

/** True if the object has something to do when it is tapped. */
export function hasAction(object: LessonObject): boolean {
  return tapActionOf(object) !== null;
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
