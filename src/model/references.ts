import type { LessonObject, Page } from '../format';

/**
 * The links an object holds to other things in its lesson, by id. There are
 * three kinds: a tap action lists the objects it shows or hides, a group is
 * an id that its members share, and a jump to a chosen page names the page.
 * Whatever has to keep links whole when objects are copied or pages deleted
 * does it through here, so that a new kind of link is added in this one place.
 */

/**
 * Gives an id nothing in the lesson has yet: for an object (`o`), or for a
 * group (`g`), which is one no group in the lesson has.
 */
export type NewCopyId = (kind: 'o' | 'g') => string;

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
 * A group is a link of the same sort. The copies of objects that were grouped
 * together are a group of their own, with a fresh id, so that they are no
 * part of the group they were copied from. A member copied without any other
 * of its group is in no group: a group of one is no group.
 *
 * A jump to a chosen page is a link out of the set, to a page of the lesson,
 * and a copy keeps it: a copy made in the lesson jumps where its original
 * does. Whatever takes copies to another lesson takes it off them, with
 * `withoutJumpsToPages`.
 *
 * The originals are not altered. This is what duplicating a page is made of.
 *
 * @param newId is asked once for each object, in order, and then once for
 *   each group that two or more of them share, in the order the groups are
 *   first met.
 */
export function copiesOf(objects: readonly LessonObject[], newId: NewCopyId): LessonObject[] {
  const copyOf = new Map(objects.map((object) => [object.id, newId('o')]));

  const members = new Map<string, number>();
  for (const { group } of objects) if (group !== undefined) members.set(group, (members.get(group) ?? 0) + 1);
  const groupOfCopies = new Map<string, string>();
  for (const [group, count] of members) if (count > 1) groupOfCopies.set(group, newId('g'));

  return objects.map((object) => {
    const copy: LessonObject = { ...object, id: copyOf.get(object.id)! };
    if (object.group !== undefined) {
      const group = groupOfCopies.get(object.group);
      if (group !== undefined) copy.group = group;
      else delete copy.group;
    }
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

/**
 * These objects without any jump to a chosen page: for copies that land in
 * another lesson, where that page is not. Every other jump is found from
 * where the teacher is, and a web link is the same anywhere, so both are
 * kept. An object that held such a jump is a fresh copy, and the rest are
 * the very same objects.
 */
export function withoutJumpsToPages(objects: readonly LessonObject[]): LessonObject[] {
  return objects.map((object) => {
    if (object.jump?.to !== 'page') return object;
    const { jump: _jump, ...rest } = object;
    return rest;
  });
}

/**
 * These pages with every jump to one page taken off, so nothing is left
 * jumping to a page that is gone: a lesson opened later could give that id
 * to a new page, and the jump would then land somewhere it was never meant
 * to. An object that held such a jump is a fresh copy, and so is its page.
 * Everything else is the same as it was.
 */
export function withoutJumpsTo(pages: readonly Page[], pageId: string): Page[] {
  return pages.map((page) => {
    let touched = false;
    const objects = page.objects.map((object) => {
      if (object.jump?.to !== 'page' || object.jump.page !== pageId) return object;
      touched = true;
      const { jump: _jump, ...rest } = object;
      return rest;
    });
    return touched ? { ...page, objects } : page;
  });
}

/**
 * These pages with every link to certain objects made links to several each,
 * in the object's place among whatever else is linked: for when an object
 * becomes several, as a stroke of ink does when the middle of it is rubbed
 * out. So a button that showed the object shows all of what it became. An
 * object that held such a link is a fresh copy, and so is its page.
 * Everything else is the same as it was.
 *
 * A group needs nothing done here: it is an id its members carry, and what
 * an object becomes carries what the object did.
 *
 * @param spread the ids each object became, its own among them, by the object's id
 */
export function withReferencesSpread(pages: readonly Page[], spread: ReadonlyMap<string, readonly string[]>): Page[] {
  return pages.map((page) => {
    let touched = false;
    const objects = page.objects.map((object) => {
      const action = object.onTap;
      if (!action || !action.toggle.some((id) => spread.has(id))) return object;
      touched = true;
      return { ...object, onTap: { ...action, toggle: action.toggle.flatMap((each) => spread.get(each) ?? [each]) } };
    });
    return touched ? { ...page, objects } : page;
  });
}
