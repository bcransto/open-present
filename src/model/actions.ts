import type { Lesson, LessonObject, Page, TapAction } from '../format';

/**
 * Which objects are showing right now, while teaching, where that differs
 * from how they start: an object's id, and whether it is shown.
 *
 * This belongs to the teaching session, not to the lesson. The file only ever
 * holds each object's starting state.
 */
export type Shown = ReadonlyMap<string, boolean>;

/** The ids an object shows or hides when it is tapped. Empty if it has no action. */
export function tapTargets(object: LessonObject): readonly string[] {
  return object.onTap?.toggle ?? [];
}

/** True if tapping the object does something. */
export function hasAction(object: LessonObject): boolean {
  return tapTargets(object).length > 0;
}

/** True if the object is showing: as it starts, unless a tap has changed that. */
export function isShown(shown: Shown, object: LessonObject): boolean {
  return shown.get(object.id) ?? object.hidden !== true;
}

/** The ids of the objects on a page that are not showing right now. */
export function hiddenOn(page: Page, shown: Shown): Set<string> {
  return new Set(page.objects.filter((object) => !isShown(shown, object)).map((object) => object.id));
}

/**
 * What is showing after an object is tapped: each of its targets that was
 * hidden is shown, and each that was showing is hidden. Targets that no longer
 * exist are passed over.
 */
export function afterTap(shown: Shown, lesson: Lesson, tapped: LessonObject): Shown {
  const wanted = new Set(tapTargets(tapped));
  if (wanted.size === 0) return shown;
  const next = new Map(shown);
  for (const page of lesson.pages) {
    for (const object of page.objects) {
      if (wanted.has(object.id)) next.set(object.id, !isShown(shown, object));
    }
  }
  return next;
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
