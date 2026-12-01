import type { Lesson, TapAction } from '../format';

/**
 * The links one object holds to others, by id. Today there is one kind of
 * link: a tap action lists the objects it shows or hides. Whatever has to keep
 * links whole when objects come and go does it through here, so that a new
 * kind of link is added in this one place.
 */

/**
 * Removes these ids from every link in the lesson, so nothing is left pointing
 * at an object that is gone. Returns a function that puts them back.
 */
export function dropReferences(lesson: Lesson, ids: ReadonlySet<string>): () => void {
  const changed: Array<{ action: TapAction; toggle: string[] }> = [];
  for (const page of lesson.pages) {
    for (const object of page.objects) {
      const action = object.onTap;
      if (!action || !action.toggle.some((id) => ids.has(id))) continue;
      changed.push({ action, toggle: action.toggle });
      action.toggle = action.toggle.filter((id) => !ids.has(id));
    }
  }
  return () => {
    for (const entry of changed) entry.action.toggle = entry.toggle;
  };
}
