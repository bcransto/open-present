import type { LessonObject, Page } from '../format';

/**
 * The links one object holds to others, by id. Today there is one kind of
 * link: a tap action lists the objects it shows or hides. Whatever has to keep
 * links whole when objects come, go or are copied does it through here, so
 * that a new kind of link is added in this one place.
 */

/**
 * Copies of these objects, in the same order, each with a fresh id and
 * otherwise as its original is, with every field in its place.
 *
 * A link from one of them to another is pointed at the other's copy, so a
 * copied button shows the copied answer and not the original. A link to
 * anything that was not copied is left out, so that a copy never reaches
 * outside the set it was made with. An action left with nothing to show or
 * hide is not kept.
 *
 * The originals are not altered. This is what duplicating a page is made of.
 *
 * @param newId gives an id no object in the lesson has. It is asked once for each object, in order.
 */
export function copiesOf(objects: readonly LessonObject[], newId: () => string): LessonObject[] {
  const copyOf = new Map(objects.map((object) => [object.id, newId()]));
  return objects.map((object) => {
    const copy: LessonObject = { ...object, id: copyOf.get(object.id)! };
    const action = object.onTap;
    if (!action) return copy;

    const toggle = action.toggle.flatMap((id) => copyOf.get(id) ?? []);
    if (toggle.length > 0) copy.onTap = { ...action, toggle };
    else delete copy.onTap;
    return copy;
  });
}

/**
 * These pages with the given ids taken out of every link, so nothing is left
 * pointing at an object that is gone. An object that held such a link is a
 * fresh copy, and so is its page. Everything else is the same as it was.
 */
export function withoutReferences(pages: readonly Page[], ids: ReadonlySet<string>): Page[] {
  return pages.map((page) => {
    let touched = false;
    const objects = page.objects.map((object) => {
      const action = object.onTap;
      if (!action || !action.toggle.some((id) => ids.has(id))) return object;
      touched = true;
      return { ...object, onTap: { ...action, toggle: action.toggle.filter((id) => !ids.has(id)) } };
    });
    return touched ? { ...page, objects } : page;
  });
}
